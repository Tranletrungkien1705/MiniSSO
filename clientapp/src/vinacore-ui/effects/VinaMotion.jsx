// VinaMotion: hand-written motion layer, no dependency.
// One shared frame loop drives everything that follows the mouse; it only writes transform/opacity
// and sleeps when nothing moves. html[data-vm]: on | soft (OS asks for less motion: no 3D tilt) | off (user switch).
import React, { useEffect, useRef, useState } from 'react';
import { useVinaI18n } from '../i18n/VinaI18nProvider.jsx';
import { getEffectsConfig, setEffectsConfig, subscribeEffectsConfig } from './vinaEffectsStore.js';
import './vinaMotion.css';

const level = () => document.documentElement.getAttribute('data-vm');
const enabled = () => level() !== 'off';
const isFlat = () => level() !== 'on' || document.documentElement.hasAttribute('data-vm-lite');
const mouse = { x: 0, y: 0, at: 0, target: null };
const parts = new Set();
let raf = 0;
let last = 0;
let pace = 0;
let best = 50;
let seen = 0;

function frame(now) {
  const gap = now - last;
  const dt = Math.min(3, Math.max(0.2, gap / 16.7));
  // a machine that keeps missing frames loses the decoration, not the needle, ring or text
  seen += 1;
  pace += (Math.min(gap, 50) - pace) / Math.min(seen, 50); // average frame time; capped so one hiccup (page load, hidden tab) does not count as a slow machine
  if (seen > 60) best = Math.min(best * 1.0002, pace); // what this screen can do: a 30Hz remote desktop is steady, not weak
  if (seen > 90 && (pace > 36 || (pace > 20.5 && pace > best * 1.4))) document.documentElement.setAttribute('data-vm-lite', 'on');
  last = now;
  let busy = false;
  for (const part of parts) busy = part(now, dt) || busy;
  raf = busy && enabled() ? requestAnimationFrame(frame) : 0;
}

function wake() {
  if (raf || !enabled()) return;
  last = performance.now();
  raf = requestAnimationFrame(frame);
}

/** Position on screen, measured again only after a scroll or resize, or twice a second: asking every frame forces a layout. */
let moved = 0;
function boxOf(el, cache, now) {
  if (!cache.box || cache.moved !== moved || now - cache.boxAt > 500) {
    cache.box = el.getBoundingClientRect(); cache.boxAt = now; cache.moved = moved;
  }
  return cache.box;
}

if (typeof window !== 'undefined') {
  const onMoved = () => { moved += 1; };
  window.addEventListener('scroll', onMoved, { passive: true, capture: true });
  window.addEventListener('resize', onMoved, { passive: true });
  window.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    mouse.x = e.clientX; mouse.y = e.clientY; mouse.at = performance.now(); mouse.target = e.target;
    wake();
  }, { passive: true });
}

/** Same feel at 60Hz and 144Hz. */
const ease = (rate, dt) => 1 - Math.pow(1 - rate, dt);

/** Shortest signed turn from a to b, in degrees. */
export const turn = (a, b) => ((((b - a) % 360) + 540) % 360) - 180;

/** Runs `part` in the shared loop while `ref` is on screen. */
function usePart(ref, part) {
  const latest = useRef(part);
  latest.current = part;
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const run = (now, dt) => latest.current(now, dt);
    const seen = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) { parts.add(run); wake(); } else parts.delete(run);
    });
    seen.observe(el);
    const attr = new MutationObserver(wake);
    attr.observe(document.documentElement, { attributes: true, attributeFilter: ['data-vm'] });
    return () => { seen.disconnect(); attr.disconnect(); parts.delete(run); };
  }, [ref]);
}

/** Soft ring that trails the mouse, opens up over links and pulls [data-magnet] buttons slightly. */
export function VinaCursor() {
  const ref = useRef(null);
  const s = useRef({ x: 0, y: 0, k: 1, magnet: null });
  usePart(ref, (now, dt) => {
    const c = s.current;
    const el = ref.current;
    if (!el || !mouse.at) return false;
    if (!c.on) { c.on = true; c.x = mouse.x; c.y = mouse.y; el.style.opacity = '1'; }
    const hot = mouse.target?.closest?.('a, button, [role="button"], summary');
    const e = ease(0.2, dt);
    const k = hot ? 1.7 : 1;
    c.x += (mouse.x - c.x) * e; c.y += (mouse.y - c.y) * e; c.k += (k - c.k) * e;
    el.style.transform = `translate3d(${c.x}px, ${c.y}px, 0) scale(${c.k})`;

    const magnet = hot?.closest('[data-magnet]') || null;
    if (c.magnet && c.magnet !== magnet) c.magnet.style.translate = '';
    c.magnet = magnet;
    if (magnet) {
      const r = magnet.getBoundingClientRect();
      magnet.style.translate = `${(mouse.x - r.left - r.width / 2) * 0.14}px ${(mouse.y - r.top - r.height / 2) * 0.2}px`;
    }
    return Math.abs(mouse.x - c.x) + Math.abs(mouse.y - c.y) > 0.2 || Math.abs(k - c.k) > 0.01;
  });
  return <><div ref={ref} className="vm-cursor" aria-hidden="true" /><AskFullMotion /></>;
}

const ASKED = 'vc_motion_asked';
/** Remote Desktop reports "less motion" for everybody, so offer the full effects instead of silently dropping them. */
function AskFullMotion() {
  const { t } = useVinaI18n();
  const [cfg, setCfg] = useState(getEffectsConfig);
  const [asked, setAsked] = useState(() => { try { return localStorage.getItem(ASKED) === '1'; } catch { return false; } });
  useEffect(() => subscribeEffectsConfig(setCfg), []);
  if (asked || !cfg.microEnabled || !cfg.reducedMotion) return null;
  const done = () => { setAsked(true); try { localStorage.setItem(ASKED, '1'); } catch { /* private mode: ask again next time */ } };
  return (
    <div className="vm-ask" role="group" aria-label={t('effects.ask', 'Windows đang giảm chuyển động')}>
      <span>{t('effects.ask', 'Windows đang giảm chuyển động')}</span>
      <button type="button" className="vm-ask-yes" onClick={() => { done(); setEffectsConfig({ microEnabled: true }); }}>{t('effects.ask_yes', 'Bật đủ hiệu ứng')}</button>
      <button type="button" onClick={done}>{t('effects.ask_no', 'Để vậy')}</button>
    </div>
  );
}

/** Drifting colour behind the content plus a dot grid that lights up around the mouse. Parent needs position: relative. */
export function VinaFlowBackground({ className = '' }) {
  const ref = useRef(null);
  const s = useRef({ x: 0, y: 0, w: 0, h: 0 });
  useEffect(() => {
    const c = ref.current;
    const fit = new ResizeObserver(() => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      s.current.w = c.clientWidth; s.current.h = c.clientHeight;
      c.width = c.clientWidth * dpr; c.height = c.clientHeight * dpr;
      c.getContext('2d').setTransform(dpr, 0, 0, dpr, 0, 0);
      wake();
    });
    fit.observe(c);
    return () => fit.disconnect();
  }, []);
  usePart(ref, (now, dt) => {
    const c = s.current;
    if (!c.w || document.documentElement.hasAttribute('data-vm-lite')) return false;
    const box = boxOf(ref.current, c, now);
    const mx = mouse.x - box.left;
    const my = mouse.y - box.top;
    const near = now - mouse.at < 2500 && mouse.at && mx > 0 && my > 0 && mx < c.w && my < c.h;
    // nobody moving the mouse: the light wanders on its own
    const tx = near ? mx : c.w * (0.5 + 0.38 * Math.sin(now / 5200));
    const ty = near ? my : c.h * (0.5 + 0.3 * Math.cos(now / 3900));
    const e = ease(near ? 0.14 : 0.02, dt);
    c.x += (tx - c.x) * e; c.y += (ty - c.y) * e;
    const g = ref.current.getContext('2d');
    const R = 210;
    const step = 26;
    g.clearRect(0, 0, c.w, c.h);
    g.fillStyle = '#00804a';
    for (let x = Math.ceil((c.x - R) / step) * step; x < c.x + R; x += step) {
      for (let y = Math.ceil((c.y - R) / step) * step; y < c.y + R; y += step) {
        const p = 1 - Math.hypot(x - c.x, y - c.y) / R;
        if (p <= 0) continue;
        g.globalAlpha = p * 0.5;
        g.beginPath(); g.arc(x, y, 1 + p * 1.6, 0, 6.3); g.fill();
      }
    }
    return true;
  });
  return (
    <div className={`vm-flow ${className}`} aria-hidden="true">
      <i /><i /><i />
      <canvas ref={ref} />
    </div>
  );
}

const TICKS = Array.from({ length: 72 }, (_, i) => i * 5);

// built once: React skips it when the active stop changes
const DIAL = (
  <>
    <svg className="vm-dial" viewBox="0 0 520 520" aria-hidden="true">
      <circle cx="260" cy="260" r="252" className="vm-face" />
      <circle cx="260" cy="260" r="188" className="vm-road" />
    </svg>
    {/* whole svg elements turn, so the GPU rotates a finished picture instead of repainting it */}
    <svg className="vm-dial vm-spin" viewBox="0 0 520 520" aria-hidden="true">
      {TICKS.map((d) => <path key={d} d={`M260 ${d % 30 ? 16 : 12}V${d % 30 ? 24 : 32}`} transform={`rotate(${d} 260 260)`} className={d % 30 ? '' : 'vm-long'} />)}
    </svg>
    <svg className="vm-dial vm-run" viewBox="0 0 520 520" aria-hidden="true">
      <circle cx="260" cy="260" r="188" pathLength="100" />
    </svg>
  </>
);

/** Write a transform only when it really changed. */
function put(el, value) {
  if (el.vmLast !== value) { el.vmLast = value; el.style.transform = value; }
}

/**
 * Compass whose needle follows the mouse and tilts in 3D. Each item is a stop on the dial.
 * With no mouse around (idle, phone) the needle walks through the stops by itself.
 * items: [{ label, note, icon, onClick }]
 */
export function VinaCompass({ items, label }) {
  const root = useRef(null);
  const plate = useRef(null);
  const needle = useRef(null);
  const s = useRef({ a: 0, rx: 0, ry: 0, hold: null });
  const [active, setActive] = useState(0);
  const slice = 360 / items.length;

  usePart(root, (now, dt) => {
    const c = s.current;
    const r = boxOf(root.current, c, now);
    const dx = mouse.x - r.left - r.width / 2;
    const dy = mouse.y - r.top - r.height / 2;
    const live = mouse.at && now - mouse.at < 3500;
    const flat = isFlat();
    let goal = Math.floor(now / 2600) % items.length * slice;
    if (c.hold !== null) goal = c.hold * slice;
    else if (live && Math.hypot(dx, dy) > 12) goal = Math.atan2(dy, dx) * 57.2958 + 90;
    c.a += turn(c.a, goal) * ease(0.11, dt);
    const lim = (v) => Math.max(-1, Math.min(1, v));
    c.rx += ((live && !flat ? lim(-dy / 500) * 13 : 0) - c.rx) * ease(0.08, dt);
    c.ry += ((live && !flat ? lim(dx / 700) * 16 : 0) - c.ry) * ease(0.08, dt);
    put(needle.current, `translateZ(34px) rotate(${c.a.toFixed(1)}deg)`);
    put(plate.current, `rotateX(${c.rx.toFixed(1)}deg) rotateY(${c.ry.toFixed(1)}deg)`);
    const next = ((Math.round(c.a / slice) % items.length) + items.length) % items.length;
    if (next !== active) setActive(next);
    return true;
  });

  const now = items[active];
  return (
    <div ref={root} className="vm-compass" role="group" aria-label={label}>
      <div ref={plate} className="vm-plate">
        {DIAL}
        <svg ref={needle} className="vm-needle" viewBox="0 0 520 520" aria-hidden="true">
          <path d="M260 104l13 40h-26z" />
          <path d="M260 412l6-22h-12z" className="vm-tail" />
        </svg>
        {items.map((it, i) => {
          const rad = ((i * slice - 90) * Math.PI) / 180;
          return (
            <button
              key={it.label}
              type="button"
              className={`vm-stop${i === active ? ' is-on' : ''}`}
              style={{ left: `${50 + 36.15 * Math.cos(rad)}%`, top: `${50 + 36.15 * Math.sin(rad)}%` }}
              onClick={it.onClick}
              onPointerEnter={(e) => { if (e.pointerType === 'mouse') s.current.hold = i; }}
              onPointerLeave={() => { s.current.hold = null; }}
              onFocus={() => { s.current.hold = i; setActive(i); wake(); }}
              onBlur={() => { s.current.hold = null; }}
              aria-label={`Bước ${i + 1}: ${it.label}`}
            >
              {it.icon}
            </button>
          );
        })}
        <div className="vm-hub" aria-hidden="true">
          <div key={active} className="vm-hub-text">
            <small>Bước {active + 1}</small>
            <strong>{now.label}</strong>
            <span>{now.note}</span>
          </div>
          <svg viewBox="0 0 400 90" preserveAspectRatio="none" className="vm-sea">
            <path d="M0 30q50-24 100 0t100 0 100 0 100 0V90H0z" />
            <path d="M0 44q50-20 100 0t100 0 100 0 100 0V90H0z" />
          </svg>
          <svg viewBox="0 0 64 40" className="vm-ship">
            <path d="M4 24h56l-8 12H12z" fill="#0b3b25" />
            <path d="M14 14h10v9H14zM36 14h10v9H36z" fill="#00804a" />
            <path d="M25 14h10v9H25zM25 4h10v9H25z" fill="#e8833a" />
            <path d="M49 8h6v15h-6z" fill="#5fb58a" />
          </svg>
        </div>
      </div>
    </div>
  );
}

/**
 * 3D scene that leans towards the mouse (sways gently on its own when there is none).
 * Children get depth from their own translateZ; an element with [data-glare] slides the other way like a reflection.
 */
export function VinaTilt({ className = '', children }) {
  const root = useRef(null);
  const plate = useRef(null);
  const s = useRef({ rx: 0, ry: 0, glare: null });
  usePart(root, (now, dt) => {
    const c = s.current;
    const r = boxOf(root.current, c, now);
    const live = mouse.at && now - mouse.at < 3500;
    const lim = (v) => Math.max(-1, Math.min(1, v));
    const tx = live ? lim((mouse.x - r.left - r.width / 2) / 620) : 0.5 * Math.sin(now / 2300);
    const ty = live ? lim((mouse.y - r.top - r.height / 2) / 420) : 0.4 * Math.cos(now / 2900);
    c.rx += (-ty * 14 - c.rx) * ease(live ? 0.09 : 0.03, dt);
    c.ry += (tx * 20 - c.ry) * ease(live ? 0.09 : 0.03, dt);
    put(plate.current, isFlat() ? 'none' : `rotateX(${c.rx.toFixed(1)}deg) rotateY(${c.ry.toFixed(1)}deg)`);
    c.glare ||= root.current.querySelector('[data-glare]');
    if (c.glare) put(c.glare, `translate3d(${(-c.ry * 3).toFixed(1)}%, ${(c.rx * 3).toFixed(1)}%, 0)`);
    return true;
  });
  return <div ref={root} className={`vm-tilt ${className}`}><div ref={plate} className="vm-plate">{children}</div></div>;
}

/** Text that runs on its own; pauses on hover and keyboard focus. */
export function VinaMarquee({ items, label }) {
  if (!items.length) return null;
  const chars = items.reduce((n, t) => n + String(t).length + 6, 0);
  const row = (hidden) => (
    <ul aria-hidden={hidden || undefined}>{items.map((t, i) => <li key={i}>{t}</li>)}</ul>
  );
  return (
    <div className="vm-marquee" role="group" aria-label={label} tabIndex={0}>
      <div style={{ '--vm-lap': `${Math.max(24, chars * 0.16)}s` }}>{row(false)}{row(true)}</div>
    </div>
  );
}
