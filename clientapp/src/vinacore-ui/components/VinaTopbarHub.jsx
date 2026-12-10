import React, { useEffect, useRef, useState } from 'react';
import { useVinaI18n } from '../i18n/VinaI18nProvider.jsx';

function resolveSsoOrigin() {
  if (typeof window === 'undefined') return '';
  if (window.__VINACORE_CONFIG__?.ssoBaseUrl) return String(window.__VINACORE_CONFIG__.ssoBaseUrl).replace(/\/+$/, '');
  const h = window.location.hostname;
  const isLocalSso = (h === '127.0.0.1' || h === 'localhost') && window.location.port === '5099';
  if (h.includes('minisso') || isLocalSso) return '';
  return (typeof import.meta !== 'undefined' && import.meta.env?.VITE_SSO_ORIGIN) || 'https://minisso-pw2f.onrender.com';
}

/**
 * Nút chuyển ứng dụng dạng lưới (⊞ Ứng dụng) đặt trên Topbar — thay thế thanh dọc thứ 2 bên trái.
 * Đọc động danh sách ứng dụng từ DB MiniSSO (/api/v1/portal/apps).
 */
export function VinaAppSwitcherButton() {
  const { t } = useVinaI18n();
  const [open, setOpen] = useState(false);
  const [apps, setApps] = useState([]);
  const [q, setQ] = useState('');
  const wrapRef = useRef(null);

  useEffect(() => {
    const onDown = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, []);

  useEffect(() => {
    if (!open || apps.length > 0) return;
    const base = resolveSsoOrigin();
    fetch(`${base}/api/v1/portal/apps`, { credentials: 'omit' })
      .then((r) => (r.ok ? r.json() : []))
      .then((list) => { if (Array.isArray(list)) setApps(list); })
      .catch(() => {});
  }, [open, apps.length]);

  const filtered = q.trim()
    ? apps.filter((a) => `${a.name} ${a.catLabel} ${a.slug}`.toLowerCase().includes(q.trim().toLowerCase()))
    : apps;

  return (
    <div ref={wrapRef} style={{ position: 'relative', display: 'inline-flex' }}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        title={t('portal.title', 'Cổng Ứng dụng VinaCore')}
        style={{
          display: 'inline-flex', alignItems: 'center', gap: 6, height: 36, padding: '0 11px',
          borderRadius: 8, border: '1px solid #cbd5e1', background: open ? '#ecfdf5' : '#ffffff',
          color: open ? '#00703c' : '#0f172a', fontSize: 13, fontWeight: 700, cursor: 'pointer',
        }}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M4 4h4v4H4V4zm6 0h4v4h-4V4zm6 0h4v4h-4V4zM4 10h4v4H4v-4zm6 0h4v4h-4v-4zm6 0h4v4h-4v-4zM4 16h4v4H4v-4zm6 0h4v4h-4v-4zm6 0h4v4h-4v-4z" />
        </svg>
        <span>{t('common.apps', 'Ứng dụng')}</span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Chuyển ứng dụng"
          style={{
            position: 'absolute', top: 44, left: 0, width: 360, maxWidth: 'calc(100vw - 24px)',
            background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 12,
            boxShadow: '0 16px 40px rgba(15, 23, 42, 0.16)', zIndex: 1300, padding: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
            <strong style={{ fontSize: 13.5, color: '#0f172a' }}>Hệ sinh thái VinaCore ({apps.length})</strong>
            <a href={`${resolveSsoOrigin()}/portal`} style={{ fontSize: 12, fontWeight: 700, color: '#00703c' }} onClick={() => setOpen(false)}>
              Xem tất cả →
            </a>
          </div>
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Tìm nhanh ứng dụng..."
            style={{ width: '100%', padding: '7px 10px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 12.5, marginBottom: 8 }}
          />
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 6, maxHeight: 320, overflowY: 'auto' }}>
            {filtered.map((a) => (
              <a
                key={a.id || a.slug}
                href={a.url && /^https?:\/\//i.test(a.url) ? a.url : '#'}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setOpen(false)}
                style={{
                  display: 'flex', flexDirection: 'column', gap: 2, padding: '8px 10px',
                  borderRadius: 8, border: '1px solid #e2e8f0', background: '#f8fafc',
                  color: '#0f172a', textDecoration: 'none',
                }}
              >
                <span style={{ fontSize: 12.5, fontWeight: 700, color: '#00703c', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {a.name}
                </span>
                <span style={{ fontSize: 11, color: '#64748b', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {a.catLabel}
                </span>
              </a>
            ))}
            {filtered.length === 0 && (
              <div style={{ gridColumn: '1 / -1', textAlign: 'center', color: '#64748b', fontSize: 12, padding: 14 }}>
                Không tìm thấy ứng dụng phù hợp.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Chuông thông báo gọn trên Topbar, chỉ đọc dữ liệu thật từ /api/v1/notifications/feed.
 */
export function VinaNotifBell() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [readIds, setReadIds] = useState(() => {
    try {
      const raw = window.localStorage.getItem('vc_rail_read_notifs');
      return new Set(raw ? JSON.parse(raw) : []);
    } catch { return new Set(); }
  });
  const wrapRef = useRef(null);

  useEffect(() => {
    const onDown = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, []);

  useEffect(() => {
    let alive = true;
    const base = resolveSsoOrigin();
    fetch(`${base}/api/v1/notifications/feed`, { credentials: 'omit' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!alive || !d) return;
        const list = Array.isArray(d) ? d : (Array.isArray(d.items) ? d.items : []);
        setItems(list);
      })
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  const unread = items.filter((n) => !readIds.has(n.id)).length;
  const markAllRead = () => {
    const next = new Set(readIds);
    items.forEach((n) => next.add(n.id));
    setReadIds(next);
    try { window.localStorage.setItem('vc_rail_read_notifs', JSON.stringify(Array.from(next).slice(-100))); } catch {}
  };

  return (
    <div ref={wrapRef} style={{ position: 'relative', display: 'inline-flex' }}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Thông báo"
        style={{
          position: 'relative', width: 36, height: 36, borderRadius: 8,
          border: '1px solid #cbd5e1', background: open ? '#ecfdf5' : '#ffffff',
          color: open ? '#00703c' : '#334155', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer',
        }}
      >
        <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M12 22a2 2 0 002-2h-4a2 2 0 002 2zm6-6v-5c0-3.07-1.63-5.64-4.5-6.32V4a1.5 1.5 0 00-3 0v.68C7.64 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2z" />
        </svg>
        {unread > 0 && (
          <span style={{
            position: 'absolute', top: -4, right: -4, minWidth: 17, height: 17, padding: '0 4px',
            borderRadius: 999, background: '#dc2626', color: '#fff', fontSize: 10, fontWeight: 800,
            display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
          }}>
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Thông báo hệ thống"
          style={{
            position: 'absolute', top: 44, right: 0, width: 340, maxWidth: 'calc(100vw - 24px)',
            background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 12,
            boxShadow: '0 16px 40px rgba(15, 23, 42, 0.16)', zIndex: 1300, padding: 12,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <strong style={{ fontSize: 13.5, color: '#0f172a' }}>Thông báo ({items.length})</strong>
            {unread > 0 && (
              <button type="button" onClick={markAllRead} style={{ border: 'none', background: 'none', color: '#00703c', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
                Đánh dấu đã đọc
              </button>
            )}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 320, overflowY: 'auto' }}>
            {items.length === 0 ? (
              <div style={{ textAlign: 'center', color: '#64748b', fontSize: 12.5, padding: 16 }}>
                Chưa có thông báo mới.
              </div>
            ) : items.map((n) => (
              <a
                key={n.id}
                href={n.href || '#'}
                onClick={() => setOpen(false)}
                style={{
                  display: 'block', padding: '8px 10px', borderRadius: 8,
                  border: '1px solid #e2e8f0', background: readIds.has(n.id) ? '#ffffff' : '#ecfdf5',
                  color: '#0f172a', textDecoration: 'none',
                }}
              >
                <div style={{ fontSize: 12.5, fontWeight: 700, color: '#0f172a' }}>{n.title}</div>
                {n.desc && <div style={{ fontSize: 11.5, color: '#475569', marginTop: 2 }}>{n.desc}</div>}
              </a>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Fallback double-click chi tiết dòng bảng toàn cục (không phụ thuộc AppRail).
 */
export function VinaRowDetailHost() {
  const [rowDetail, setRowDetail] = useState(null);

  useEffect(() => {
    const countDialogs = () =>
      document.querySelectorAll('[role="dialog"], .modal, .modal-backdrop, .drawer, .vc-drawer, .vc-modal').length;
    const onDblClick = (e) => {
      const target = e.target;
      if (!target || typeof target.closest !== 'function') return;
      if (target.closest('button, a, input, select, textarea, [role="dialog"], .modal, .drawer')) return;
      const tr = target.closest('tbody tr');
      if (!tr) return;
      const tds = Array.from(tr.querySelectorAll('td'));
      if (tds.length === 0 || (tds.length === 1 && tds[0].hasAttribute('colspan'))) return;
      const beforeDialogs = countDialogs();
      const beforeUrl = window.location.href;
      const table = tr.closest('table');
      const headers = table ? Array.from(table.querySelectorAll('thead th')).map((th, i) => (th.innerText || '').trim() || `Cột ${i + 1}`) : [];
      const fields = tds.map((td, idx) => {
        const label = headers[idx] || `Thông tin ${idx + 1}`;
        if (/^(#|stt|thao tác|hành động|actions?)$/i.test(label)) return null;
        const val = (td.innerText || '').trim();
        return (!val || val === '—' || val === '-') ? null : { label, value: val };
      }).filter(Boolean);
      if (fields.length === 0) return;
      window.setTimeout(() => {
        if (window.location.href !== beforeUrl || countDialogs() > beforeDialogs) return;
        setRowDetail({ title: fields[0]?.value || 'Chi tiết bản ghi', fields });
      }, 120);
    };
    document.addEventListener('dblclick', onDblClick);
    return () => document.removeEventListener('dblclick', onDblClick);
  }, []);

  if (!rowDetail) return null;
  return (
    <div
      role="dialog"
      aria-modal="true"
      onClick={() => setRowDetail(null)}
      style={{ position: 'fixed', inset: 0, zIndex: 1400, background: 'rgba(15,23,42,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}
    >
      <div onClick={(e) => e.stopPropagation()} style={{ width: 'min(540px, 100%)', background: '#fff', borderRadius: 12, padding: 18, boxShadow: '0 20px 50px rgba(15,23,42,0.22)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <strong style={{ fontSize: 15, color: '#0f172a' }}>{rowDetail.title}</strong>
          <button type="button" onClick={() => setRowDetail(null)} style={{ border: '1px solid #cbd5e1', background: '#f8fafc', borderRadius: 8, padding: '4px 10px', cursor: 'pointer' }}>Đóng</button>
        </div>
        <div style={{ display: 'grid', gap: 8, maxHeight: '60vh', overflowY: 'auto' }}>
          {rowDetail.fields.map((f, i) => (
            <div key={i} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, paddingBottom: 6, borderBottom: '1px solid #f1f5f9', fontSize: 13 }}>
              <span style={{ color: '#64748b', fontWeight: 600 }}>{f.label}</span>
              <span style={{ color: '#0f172a', textAlign: 'right', wordBreak: 'break-word' }}>{f.value}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
