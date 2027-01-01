/**
 * VinaCore MiniSSO — 100% Vercel Serverless Hot Auth + OIDC/JWKS + Neon Postgres
 *
 * Chạy hoàn toàn trên Vercel Functions (Node.js) kết nối trực tiếp Neon PostgreSQL
 * (schema `minisso`) và dùng chung RSA Private Key trong `minisso."SigningKeys"`.
 * Khi chưa cấu hình DATABASE_URL/CONNECTION_STRING trên Vercel Env, tự động fallback
 * an toàn sang Render (`https://minisso-pw2f.onrender.com`) để không bao giờ lỗi 500.
 */

import crypto from 'node:crypto';
import { createUpstashClient } from './upstashRedis.mjs';
import fleetHosts from './fleet-hosts.json' with { type: 'json' };

const SCHEMA = 'minisso';
const DEFAULT_RENDER_SSO = 'https://minisso-pw2f.onrender.com';
const DEFAULT_VERCEL_SSO = 'https://vinacore-minisso.vercel.app';
const DEFAULT_EDGE_BROKER = 'https://vinacore-edge-gateway.kientlt59.workers.dev';
// Exact native Vercel rewrite keys. The two session-status rewrites share the
// actual Render AuthController session-status endpoint. Direct request paths
// are never selected from user-provided route values.
const HOT_REWRITE_PATHS = Object.freeze({
  discovery: '/.well-known/openid-configuration',
  jwks: '/.well-known/jwks.json',
  'oauth-token': '/oauth/token',
  'sso-signin': '/sso-signin',
  'sso-handoff': '/sso-handoff',
  'auth-login': '/api/auth/login',
  'auth-mfa': '/api/auth/mfa-verify',
  'auth-me': '/api/auth/me',
  'auth-logout': '/api/auth/logout',
  'handoff-mint': '/api/auth/handoff/mint',
  'handoff-exchange': '/api/auth/handoff/exchange',
  'handoff-revoke': '/api/auth/handoff/revoke',
  'handoff-edge-sync': '/api/auth/handoff/edge-sync',
  'session-status': '/api/auth/session-status',
  'portal-apps': '/api/v1/portal/apps',
  'notifications-feed': '/api/v1/notifications/feed',
  health: '/healthz',
});
// Path-derived routing: aliases are native handler paths, not arbitrary
// route overrides. Native C# HttpGet/HttpPost and SPA callers use these methods.
const HOT_DIRECT_ROUTES = Object.freeze({
  ...Object.fromEntries(Object.entries(HOT_REWRITE_PATHS).map(([route, pathname]) => [pathname, route])),
  '/api/auth/session': 'auth-me',
  '/api/auth/handoff/session-status': 'session-status',
  '/api/v1/health': 'health',
});
const HOT_POST_ROUTES = new Set(['oauth-token', 'auth-login', 'auth-mfa', 'auth-logout', 'handoff-mint', 'handoff-exchange', 'handoff-revoke', 'handoff-edge-sync']);
function nativeHotRoute(url) {
  const values = url.searchParams.getAll('route');
  if (url.pathname === '/api/sso-hot') return values.length === 1 && Object.hasOwn(HOT_REWRITE_PATHS, values[0]) ? values[0] : null;
  if (!Object.hasOwn(HOT_DIRECT_ROUTES, url.pathname)) return null;
  const expected = HOT_DIRECT_ROUTES[url.pathname];
  return values.length === 0 || (values.length === 1 && values[0] === expected) ? expected : null;
}
function nativeHotMethod(route) { return HOT_POST_ROUTES.has(route) ? 'POST' : 'GET'; }
const SSO_SESSION_COOKIE = 'vc_sso_session';
const MAX_LOGIN_FAILED = 5;
const LOCKOUT_MINUTES = 15;
const ACCESS_MINUTES = 4320; // 72h (khớp TokenService.AccessMinutes)
const DEFAULT_CLIENT_ACCESS_MINUTES = 480;
const REFRESH_DAYS = 30;
const MFA_RATE_LIMITED = { error: 'Nhập sai mã MFA quá 5 lần trong 5 phút. Vui lòng thử lại sau.', errorCode: 'MFA_RATE_LIMITED' };

// Cùng danh sách với Services/FleetHosts.cs; khớp đúng tên vì ai cũng đăng ký được tên bắt đầu bằng mini hay vinacore-.
const LIVE_HOSTS = new Set(fleetHosts.live);
const RETIRED_HOSTS = new Set(fleetHosts.retired);
function isFleetUrl(u, env) {
  if (String(env.CORS_ORIGINS || '').split(',').some((o) => o.trim().replace(/\/$/, '').toLowerCase() === u.origin)) return true;
  return u.protocol === 'https:' && u.port === '' && LIVE_HOSTS.has(u.hostname);
}

let cachedPool = null;
let cachedPoolKey = '';
let handoffTableReady = false;
let cachedSigningKey = null;
let cachedSigningKeyAt = 0;

export function base64Url(buf) {
  return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function fromBase64Url(str) {
  const clean = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
  const pad = clean.length % 4 === 2 ? '==' : clean.length % 4 === 3 ? '=' : '';
  return Buffer.from(clean + pad, 'base64');
}

export function sha256HexLower(raw) {
  return crypto.createHash('sha256').update(String(raw ?? ''), 'utf8').digest('hex').toLowerCase();
}

export function newOpaque() {
  return base64Url(crypto.randomBytes(32));
}

export function normalizePassword(password) {
  return String(password ?? '').trim().normalize('NFC');
}

// Mật khẩu mẫu của Data/Seeder.cs nằm công khai trong mã nguồn; cùng danh sách với Services/PasswordHasher.cs.
const SAMPLE_PASSWORDS = new Set(['Admin@123', 'Sales@123', 'Dealer@123', 'Staff@123']);
const SAMPLE_CLIENT_SECRET = 'service-secret-demo';
// Bản xem thử của Vercel có thể dùng chung DB thật nên cũng chặn.
const blocksSamples = (env) => isProductionEnv(env) || env.VERCEL_ENV === 'preview';

export function verifyPassword(password, storedHash) {
  const parts = String(storedHash ?? '').split('.');
  if (parts.length !== 3) return false;
  const iters = Number.parseInt(parts[0], 10);
  if (!Number.isFinite(iters) || iters <= 0) return false;
  try {
    const salt = Buffer.from(parts[1], 'base64');
    const expected = Buffer.from(parts[2], 'base64');
    const actual = crypto.pbkdf2Sync(Buffer.from(normalizePassword(password), 'utf8'), salt, iters, expected.length, 'sha256');
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

export function decodeBase32(base32) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const clean = String(base32 || '').toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const out = [];
  for (const ch of clean) {
    const idx = alphabet.indexOf(ch);
    if (idx < 0) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export function computeTotpCode(secretBase32, nowMs = Date.now(), stepOffset = 0) {
  const key = decodeBase32(secretBase32);
  const counter = BigInt(Math.floor(nowMs / 1000 / 30) + stepOffset);
  const buf = Buffer.alloc(8);
  buf.writeBigInt64BE(counter, 0);
  const hash = crypto.createHmac('sha1', key).update(buf).digest();
  const offset = hash[hash.length - 1] & 0x0f;
  const binary =
    ((hash[offset] & 0x7f) << 24) |
    ((hash[offset + 1] & 0xff) << 16) |
    ((hash[offset + 2] & 0xff) << 8) |
    (hash[offset + 3] & 0xff);
  return String(binary % 1_000_000).padStart(6, '0');
}

export function verifyTotp(secretBase32, code, nowMs = Date.now()) {
  const cleaned = String(code || '').replace(/\D+/g, '');
  if (!secretBase32 || cleaned.length !== 6) return false;
  for (let offset = -1; offset <= 1; offset++) {
    const expected = computeTotpCode(secretBase32, nowMs, offset);
    if (crypto.timingSafeEqual(Buffer.from(expected, 'ascii'), Buffer.from(cleaned, 'ascii'))) {
      return true;
    }
  }
  return false;
}

export function parsePgConnectionString(raw) {
  const s = String(raw || '').trim();
  if (!s) return null;
  if (/^postgres(ql)?:\/\//i.test(s)) {
    const u = new URL(s);
    const sslMode = (u.searchParams.get('sslmode') || '').toLowerCase();
    const useSsl = sslMode !== 'disable' && !['localhost', '127.0.0.1'].includes(u.hostname);
    return {
      host: u.hostname,
      port: Number(u.port || 5432),
      database: decodeURIComponent((u.pathname || '/postgres').replace(/^\//, '')) || 'postgres',
      user: decodeURIComponent(u.username || ''),
      password: decodeURIComponent(u.password || ''),
      ssl: useSsl ? { rejectUnauthorized: false } : false,
      max: 5,
      idleTimeoutMillis: 10000,
      connectionTimeoutMillis: 6000,
    };
  }
  // Npgsql key=value format: Host=...;Port=5432;Database=...;Username=...;Password=...;SSL Mode=Require
  const kv = {};
  for (const part of s.split(';')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    kv[part.slice(0, eq).trim().toLowerCase()] = part.slice(eq + 1).trim();
  }
  const host = kv.host || kv.server || '';
  if (!host) return null;
  const sslMode = (kv['ssl mode'] || kv.sslmode || '').toLowerCase();
  const useSsl = sslMode !== 'disable' && !['localhost', '127.0.0.1'].includes(host);
  return {
    host,
    port: Number(kv.port || 5432),
    database: kv.database || 'postgres',
    user: kv.username || kv['user id'] || kv.uid || kv.user || '',
    password: kv.password || kv.pwd || '',
    ssl: useSsl ? { rejectUnauthorized: false } : false,
    max: 5,
    idleTimeoutMillis: 10000,
    connectionTimeoutMillis: 6000,
  };
}

export function buildVercelAppUrl(slug, fallbackUrl = '') {
  const clean = String(slug || '').trim().toLowerCase().replace(/[^a-z0-9-]/g, '');
  return clean ? `https://vinacore-${clean}.vercel.app` : fallbackUrl;
}

export function signRs256Jwt(payload, kid, privateKey) {
  const headerB64 = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid }));
  const payloadB64 = base64Url(JSON.stringify(payload));
  const input = `${headerB64}.${payloadB64}`;
  const sig = crypto.sign('RSA-SHA256', Buffer.from(input, 'utf8'), privateKey);
  return `${input}.${base64Url(sig)}`;
}

export function verifyRs256Jwt(token, publicKey) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) return null;
  try {
    const input = `${parts[0]}.${parts[1]}`;
    const sig = fromBase64Url(parts[2]);
    const ok = crypto.verify('RSA-SHA256', Buffer.from(input, 'utf8'), publicKey, sig);
    if (!ok) return null;
    const payload = JSON.parse(fromBase64Url(parts[1]).toString('utf8'));
    const nowSec = Math.floor(Date.now() / 1000);
    if (typeof payload.exp === 'number' && payload.exp < nowSec - 15) return null;
    return payload;
  } catch {
    return null;
  }
}

/** Mã "chưa gán tổ chức" (khớp AppUser.UnassignedTenant): không được cấp vé, token hay phiên sang app khác. */
export const UNASSIGNED_TENANT = 'CHUA-GAN';
const isPending = (user) => user?.Tenant === UNASSIGNED_TENANT;
const ACCOUNT_PENDING = { error: 'Tài khoản đang chờ quản trị gán tổ chức nên chưa mở được ứng dụng khác.', errorCode: 'ACCOUNT_PENDING' };

// Phiên của tài khoản chưa gán ký bằng khóa riêng của MiniSSO (khớp SigningKeyStore.SelfKey): app khác chỉ có JWKS nên không nhận.
function signSelfJwt(payload, selfKey) {
  const input = `${base64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))}.${base64Url(JSON.stringify(payload))}`;
  return `${input}.${base64Url(crypto.createHmac('sha256', selfKey).update(input).digest())}`;
}

function verifySessionJwt(token, keyStore) {
  const claims = verifyRs256Jwt(token, keyStore.publicKey);
  if (claims) return claims;
  const parts = String(token || '').split('.');
  if (parts.length !== 3) return null;
  const sig = fromBase64Url(parts[2]);
  const expected = crypto.createHmac('sha256', keyStore.selfKey).update(`${parts[0]}.${parts[1]}`).digest();
  if (sig.length !== expected.length || !crypto.timingSafeEqual(sig, expected)) return null;
  const payload = JSON.parse(fromBase64Url(parts[1]).toString('utf8'));
  return payload.exp > Date.now() / 1000 ? payload : null;
}

export function parseCookies(cookieHeader) {
  const map = {};
  for (const part of String(cookieHeader || '').split(';')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const k = part.slice(0, eq).trim();
    try {
      map[k] = decodeURIComponent(part.slice(eq + 1).trim());
    } catch {
      map[k] = part.slice(eq + 1).trim();
    }
  }
  return map;
}

// Structural carrier check only. Signature/expiry/authorization remain
// native verification. A native PAT bearer has its own Render-only shape.
function nativeJwtShape(token) {
  if (typeof token !== 'string' || !token) return false;
  const parts = token.split('.');
  if (parts.length !== 3 || parts.some((p) => !/^[A-Za-z0-9_-]+$/.test(p))) return false;
  try {
    const head = JSON.parse(fromBase64Url(parts[0]).toString('utf8'));
    const payload = JSON.parse(fromBase64Url(parts[1]).toString('utf8'));
    return head && typeof head === 'object' && !Array.isArray(head) && ['RS256', 'HS256'].includes(head.alg) &&
      payload && typeof payload === 'object' && !Array.isArray(payload) && typeof payload.sub === 'string' && Boolean(payload.sub) &&
      Number.isFinite(payload.exp) && fromBase64Url(parts[2]).length > 0;
  } catch { return false; }
}
function selectAuthMeCredential(req) {
  const cookies = parseCookies(req.headers.cookie);
  const authPresent = Object.hasOwn(req.headers, 'authorization');
  const authHdr = typeof req.headers.authorization === 'string' ? req.headers.authorization : '';
  const bearer = authPresent && authHdr.toLowerCase().startsWith('bearer ');
  const hotParts = typeof req.headers.cookie === 'string' ? req.headers.cookie.split(';').filter((part) => {
    const i = part.indexOf('=');
    return (i < 0 ? part : part.slice(0, i)).trim() === SSO_SESSION_COOKIE;
  }) : [];
  const hotPresent = hotParts.length > 0 || Object.hasOwn(cookies, SSO_SESSION_COOKIE);
  if (authPresent) {
    const token = bearer ? authHdr.slice(7).trim() : '';
    const valid = bearer && (nativeJwtShape(token) || /^pat_[0-9a-f]{32}$/i.test(token));
    return { cookies, bearer, token, selected: true, valid };
  }
  if (hotPresent) {
    const token = cookies[SSO_SESSION_COOKIE];
    const valid = hotParts.length === 1 && hotParts[0].indexOf('=') > 0 && nativeJwtShape(token);
    return { cookies, bearer: false, token, selected: true, valid };
  }
  return { cookies, bearer: false, token: null, selected: false, valid: true };
}

// Render SmartAuth/JWT may prefer vc_sso_session over Authorization
// (Program.cs); the legacy ASP.NET cookie and shared access/refresh
// cookies can also affect actor/refresh selection in its startup middleware.
// Strip only these native auth carriers on a selected auth-me bearer.
// Reject ambiguous Cookie syntax instead of allowing an alternate identity.
function cookieWithoutNativeAuth(raw) {
  if (typeof raw !== 'string') return null;
  if (raw === '') return '';
  const kept = [];
  let removed = false;
  for (const part of raw.split(';')) {
    const field = part.replace(/^[ \t]+|[ \t]+$/g, '');
    const match = /^([-!#$&'*+.^_|~0-9A-Za-z]+)=([\x21\x23-\x2B\x2D-\x3A\x3C-\x5B\x5D-\x7E]*|"[\x21\x23-\x2B\x2D-\x3A\x3C-\x5B\x5D-\x7E]*")$/.exec(field);
    if (!match || match[0] !== field) return null;
    const name = match[1].toLowerCase();
    if (name === SSO_SESSION_COOKIE || name === 'minisso.sid' || /^minisso\.sidc[0-9]+$/.test(name) ||
        name === 'vc_access_token' || name === 'vc_refresh_token') {
      removed = true;
    } else {
      kept.push(field);
    }
  }
  return removed ? kept.join('; ') : raw;
}

function splitCsv(raw) {
  return String(raw || '')
    .split(/[\s,\n\r]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function splitRoles(raw) {
  return String(raw || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function describeDevice(uaRaw) {
  const ua = String(uaRaw || '');
  if (!ua) return 'Unknown Client';
  const browser = /Edg\//i.test(ua)
    ? 'Edge'
    : /Chrome\//i.test(ua)
      ? 'Chrome'
      : /Firefox\//i.test(ua)
        ? 'Firefox'
        : /Safari\//i.test(ua)
          ? 'Safari'
          : /HttpClient|curl/i.test(ua)
            ? 'API Client'
            : 'Browser';
  const os = /iPhone|iPad/i.test(ua)
    ? 'iOS'
    : /Android/i.test(ua)
      ? 'Android'
      : /Windows/i.test(ua)
        ? 'Windows'
        : /Mac OS/i.test(ua)
          ? 'macOS'
          : /Linux/i.test(ua)
            ? 'Linux'
            : 'Server/CLI';
  return `${browser} · ${os}`;
}

function inferGeo(ip, cfCountry) {
  if (cfCountry && /^[a-z]{2}$/i.test(cfCountry.trim()) && cfCountry.trim().toUpperCase() !== 'XX') {
    return `${cfCountry.trim().toUpperCase()} (Cloudflare Edge)`;
  }
  if (!ip) return 'Vietnam / Unknown';
  if (ip === '127.0.0.1' || ip === '::1' || ip.startsWith('10.') || ip.startsWith('192.168.')) return 'Mạng nội bộ (LAN)';
  return 'Vietnam / Cloud Edge';
}

function resolvePictureUrl(avatarUrl, issuer) {
  if (!avatarUrl || !String(avatarUrl).trim()) return null;
  const trimmed = String(avatarUrl).trim();
  if (trimmed.startsWith('/')) {
    const base = String(issuer || '').replace(/\/+$/, '');
    return base ? `${base}${trimmed}` : trimmed;
  }
  return trimmed;
}

function isProductionEnv(env) {
  return String(env.VERCEL_ENV || env.NODE_ENV || env.ASPNETCORE_ENVIRONMENT || '').toLowerCase() === 'production';
}

function extractClientIp(req) {
  const fwd = req.headers['x-forwarded-for'] || '';
  if (fwd) {
    const first = String(fwd).split(',')[0].trim();
    if (first) return first;
  }
  return req.socket?.remoteAddress || '';
}

function resolveRequestOrigin(req, query) {
  const vcOrigin = String(query?.vcOrigin || '').trim();
  if (vcOrigin) {
    try {
      const u = new URL(vcOrigin);
      if (isFleetUrl(u, process.env)) return u.origin;
    } catch {}
  }
  const proto = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim().toLowerCase() === 'http' ? 'http' : 'https';
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'vinacore-minisso.vercel.app').split(',')[0].trim();
  return `${proto}://${host}`;
}

function resolveEdgeBrokerUrl(env) {
  const explicit = env.SSO_EDGE_BROKER_URL;
  if (explicit !== undefined && explicit !== null && String(explicit).trim() !== '') {
    const t = String(explicit).trim().replace(/\/+$/, '');
    if (['off', 'none', 'false'].includes(t.toLowerCase())) return '';
    return t;
  }
  return DEFAULT_EDGE_BROKER;
}

function resolveRenderOrigin(env) {
  return String(env.SSO_RENDER_ORIGIN || DEFAULT_RENDER_SSO).trim().replace(/\/+$/, '') || DEFAULT_RENDER_SSO;
}

function sendJson(res, status, data, extraHeaders = {}) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  for (const [k, v] of Object.entries(extraHeaders)) res.setHeader(k, v);
  res.end(JSON.stringify(data));
}

function sendRedirect(res, location, cookies = []) {
  res.statusCode = 302;
  res.setHeader('Location', location);
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  if (cookies.length > 0) res.setHeader('Set-Cookie', cookies);
  res.end();
}

async function readRawBody(req) {
  if (typeof req.body === 'string') return req.body;
  if (Buffer.isBuffer(req.body)) return req.body.toString('utf8');
  if (req.body && typeof req.body === 'object') return JSON.stringify(req.body);
  const chunks = [];
  for await (const chunk of req) chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  return Buffer.concat(chunks).toString('utf8');
}

async function readJsonBody(req) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body;
  const raw = await readRawBody(req);
  if (!raw.trim()) return {};
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

async function readFormOrJsonBody(req) {
  const ct = String(req.headers['content-type'] || '').toLowerCase();
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body) && !ct.includes('x-www-form-urlencoded')) {
    return req.body;
  }
  if (req.body && typeof req.body === 'object' && ct.includes('x-www-form-urlencoded')) {
    return req.body;
  }
  const raw = await readRawBody(req);
  if (!raw.trim()) return {};
  if (ct.includes('application/json') || raw.trim().startsWith('{')) {
    try {
      return JSON.parse(raw);
    } catch {
      return {};
    }
  }
  const params = new URLSearchParams(raw);
  const out = {};
  for (const [k, v] of params.entries()) out[k] = v;
  return out;
}

export function createHandler(deps = {}) {
  const env = deps.env || process.env;
  const redis = deps.redis || createUpstashClient(env, deps.fetchImpl);

  async function getPool() {
    if (deps.pool) return deps.pool;
    const rawConn = env.SSO_DATABASE_URL || env.DATABASE_URL || env.POSTGRES_URL || env.CONNECTION_STRING || '';
    if (!rawConn) return null;
    if (cachedPool && cachedPoolKey === rawConn) return cachedPool;
    const pgCfg = parsePgConnectionString(rawConn);
    if (!pgCfg) return null;
    const { Pool } = await import('pg');
    cachedPool = new Pool(pgCfg);
    cachedPoolKey = rawConn;
    return cachedPool;
  }

  async function ensureHandoffTable(pool) {
    if (handoffTableReady) return;
    await pool.query(`
      CREATE TABLE IF NOT EXISTS ${SCHEMA}."EdgeHandoffTickets" (
        ticket_id text PRIMARY KEY,
        ticket_kind text NOT NULL,
        user_id uuid NOT NULL,
        session_id uuid NULL,
        target_origin text NOT NULL,
        expires_at_utc timestamptz NOT NULL,
        created_at_utc timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS ix_edge_handoff_exp ON ${SCHEMA}."EdgeHandoffTickets" (expires_at_utc);
    `);
    handoffTableReady = true;
  }

  async function getActiveSigningKey(pool) {
    const now = Date.now();
    if (cachedSigningKey && now - cachedSigningKeyAt < 5 * 60 * 1000) return cachedSigningKey;
    const { rows } = await pool.query(
      `SELECT "Kid", "PrivateKeyPkcs8" FROM ${SCHEMA}."SigningKeys" WHERE "IsActive" = true ORDER BY "Id" ASC LIMIT 1`
    );
    let rec = rows[0];
    if (!rec) {
      const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
      const pk8 = privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64');
      const kid = crypto.randomUUID().replace(/-/g, '').slice(0, 12);
      await pool.query(
        `INSERT INTO ${SCHEMA}."SigningKeys" ("Kid", "PrivateKeyPkcs8", "CreatedAt", "IsActive") VALUES ($1, $2, now(), true)`,
        [kid, pk8]
      );
      rec = { Kid: kid, PrivateKeyPkcs8: pk8 };
    }
    const privateKey = crypto.createPrivateKey({
      key: Buffer.from(rec.PrivateKeyPkcs8, 'base64'),
      format: 'der',
      type: 'pkcs8',
    });
    const publicKey = crypto.createPublicKey(privateKey);
    const jwkRaw = publicKey.export({ format: 'jwk' });
    cachedSigningKey = {
      kid: rec.Kid,
      privateKey,
      publicKey,
      selfKey: crypto.createHash('sha256').update(`${rec.PrivateKeyPkcs8}|minisso-self`).digest(),
      jwk: { kty: 'RSA', use: 'sig', alg: 'RS256', kid: rec.Kid, n: jwkRaw.n, e: jwkRaw.e },
    };
    cachedSigningKeyAt = now;
    return cachedSigningKey;
  }

  async function resolveAppAccess(pool, user) {
    const roles = splitRoles(user.Roles);
    if (roles.some((r) => r.toLowerCase() === 'admin' || r.toLowerCase() === 'superadmin')) {
      return ['ALL'];
    }
    const { rows } = await pool.query(
      `SELECT DISTINCT "AppCode" FROM ${SCHEMA}."UserAppGrants" WHERE "UserId" = $1 AND "IsActive" = true`,
      [user.Id]
    );
    return rows.map((r) => r.AppCode).filter(Boolean);
  }

  async function issueJwtPair(pool, keyStore, user, issuer, audience, scope, sessionId, ttlMinutes, includeId, nonce) {
    if (isPending(user)) throw new Error('Tài khoản chưa được gán tổ chức.');
    const roles = splitRoles(user.Roles);
    const appAccess = await resolveAppAccess(pool, user);
    const nowSec = Math.floor(Date.now() / 1000);
    const effMinutes = ttlMinutes && ttlMinutes > 0 ? ttlMinutes : ACCESS_MINUTES;
    const expSec = nowSec + effMinutes * 60;
    const picture = resolvePictureUrl(user.AvatarUrl, issuer);

    const common = {
      iss: issuer,
      aud: audience,
      sub: String(user.Id),
      email: user.Email,
      name: user.FullName,
      iat: nowSec,
      nbf: nowSec,
      exp: expSec,
      jti: crypto.randomUUID().replace(/-/g, ''),
      ...(picture ? { picture } : {}),
      ...(sessionId ? { sid: String(sessionId) } : {}),
      ...(user.Tenant ? { tenant: user.Tenant } : {}),
      role: roles.length === 1 ? roles[0] : roles,
      app_access: appAccess.length === 1 ? appAccess[0] : appAccess,
    };

    const accessToken = signRs256Jwt(
      { ...common, scope, client_id: audience },
      keyStore.kid,
      keyStore.privateKey
    );

    let idToken = null;
    if (includeId) {
      idToken = signRs256Jwt(
        {
          ...common,
          email_verified: user.EmailVerified === true ? 'true' : 'false',
          auth_time: nowSec,
          ...(nonce ? { nonce } : {}),
        },
        keyStore.kid,
        keyStore.privateKey
      );
    }

    return { accessToken, idToken, expiresIn: effMinutes * 60 };
  }

  async function writeAudit(pool, { userId = null, email = '', action, targetType, targetId = '', ip = '', severity = 'INFO', detail = '' }) {
    try {
      await pool.query(
        `INSERT INTO ${SCHEMA}."SecurityAuditLogs" ("CorrelationId", "ActorUserId", "ActorEmail", "Action", "TargetType", "TargetId", "IpAddress", "Severity", "Detail", "CreatedAt")
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, now())`,
        [crypto.randomUUID().slice(0, 12), userId, email || '', action, targetType, targetId, ip || '', severity, detail]
      );
    } catch {}
  }

  async function validateUser(pool, email, password, ip, { trackLockout = true } = {}) {
    const normEmail = String(email || '').trim().toLowerCase();
    if (!normEmail || !password) {
      return { ok: false, errorCode: 'invalid_credentials', status: 401, message: 'Vui lòng nhập đầy đủ email và mật khẩu.' };
    }
    const { rows } = await pool.query(
      `SELECT * FROM ${SCHEMA}."Users" WHERE LOWER("Email") = $1 LIMIT 1`,
      [normEmail]
    );
    const user = rows[0];
    if (!user) {
      if (trackLockout) {
        await writeAudit(pool, { action: 'LOGIN_FAILED', targetType: 'User', targetId: normEmail, ip, severity: 'WARN', detail: 'Tài khoản không tồn tại.' });
      }
      return { ok: false, errorCode: 'invalid_credentials', status: 401, message: 'Email hoặc mật khẩu không đúng.' };
    }
    if (!user.IsActive) {
      await writeAudit(pool, { userId: user.Id, email: user.Email, action: 'LOGIN_BLOCKED_INACTIVE', targetType: 'User', targetId: String(user.Id), ip, severity: 'WARN', detail: 'Tài khoản đã bị vô hiệu hóa.' });
      return { ok: false, errorCode: 'account_disabled', status: 403, message: 'Tài khoản đã bị khóa hoặc ngừng hoạt động.' };
    }
    if (user.LockoutEndUtc && new Date(user.LockoutEndUtc).getTime() > Date.now()) {
      await writeAudit(pool, { userId: user.Id, email: user.Email, action: 'LOGIN_BLOCKED_LOCKED', targetType: 'User', targetId: String(user.Id), ip, severity: 'WARN', detail: 'Đang bị tạm khóa do nhập sai nhiều lần.' });
      return { ok: false, errorCode: 'account_locked', status: 423, message: 'Tài khoản đang bị tạm khóa do nhập sai mật khẩu quá số lần quy định. Vui lòng thử lại sau.' };
    }
    if (!verifyPassword(password, user.PasswordHash)) {
      if (trackLockout) {
        const nextFailed = (user.LockoutEndUtc ? 0 : Number(user.FailedLoginCount) || 0) + 1; // hết hạn khóa thì đếm lại từ đầu
        const lockUntil = nextFailed >= MAX_LOGIN_FAILED ? new Date(Date.now() + LOCKOUT_MINUTES * 60_000) : null;
        await pool.query(
          `UPDATE ${SCHEMA}."Users" SET "FailedLoginCount" = $1, "LockoutEndUtc" = $2 WHERE "Id" = $3`,
          [nextFailed, lockUntil, user.Id]
        );
        await writeAudit(pool, {
          userId: user.Id,
          email: user.Email,
          action: lockUntil ? 'ACCOUNT_LOCKED_BRUTEFORCE' : 'LOGIN_FAILED',
          targetType: 'User',
          targetId: String(user.Id),
          ip,
          severity: lockUntil ? 'CRITICAL' : 'WARN',
          detail: lockUntil ? `Tạm khóa ${LOCKOUT_MINUTES} phút sau ${nextFailed} lần sai mật khẩu.` : `Sai mật khẩu (lần ${nextFailed}/${MAX_LOGIN_FAILED}).`,
        });
      }
      return { ok: false, errorCode: 'invalid_credentials', status: 401, message: 'Email hoặc mật khẩu không đúng.' };
    }
    if (blocksSamples(env) && SAMPLE_PASSWORDS.has(normalizePassword(password))) {
      await writeAudit(pool, { userId: user.Id, email: user.Email, action: 'LOGIN_BLOCKED_SAMPLE_PASSWORD', targetType: 'User', targetId: String(user.Id), ip, severity: 'CRITICAL', detail: 'Mật khẩu đúng nhưng là mật khẩu mẫu công khai. Cần đặt lại mật khẩu.' });
      return { ok: false, errorCode: 'sample_password', status: 403, message: 'Tài khoản còn dùng mật khẩu mẫu nên đã bị chặn. Nhờ quản trị đặt lại mật khẩu.' };
    }
    await pool.query(
      `UPDATE ${SCHEMA}."Users" SET "FailedLoginCount" = 0, "LockoutEndUtc" = NULL, "LastLoginAt" = now(), "LastLoginIp" = COALESCE(NULLIF($1, ''), "LastLoginIp") WHERE "Id" = $2`,
      [ip || '', user.Id]
    );
    return { ok: true, errorCode: 'ok', status: 200, user };
  }

  async function isMfaRateLimited(pool, userId) {
    const { rows } = await pool.query(
      `SELECT COUNT(*)::int AS n FROM ${SCHEMA}."SecurityAuditLogs" WHERE "ActorUserId" = $1 AND "Action" = 'MFA_VERIFY_FAILED' AND "CreatedAt" > now() - interval '5 minutes'`,
      [userId]
    );
    return Number(rows[0]?.n || 0) >= MAX_LOGIN_FAILED;
  }

  async function verifyMfaOrRecovery(pool, userId, mfa, code) {
    if (!code || !String(code).trim()) return false;
    if (verifyTotp(mfa.TotpSecretBase32, code)) return true;
    const hash = sha256HexLower(String(code).trim().toUpperCase());
    const { rows } = await pool.query(
      `UPDATE ${SCHEMA}."UserRecoveryCodes" SET "IsUsed" = true, "UsedAtUtc" = now()
       WHERE "Id" = (SELECT "Id" FROM ${SCHEMA}."UserRecoveryCodes" WHERE "UserId" = $1 AND "IsUsed" = false AND "CodeHash" = $2 LIMIT 1)
       RETURNING "CodePrefix"`,
      [userId, hash]
    );
    if (rows[0]) {
      await writeAudit(pool, { userId, action: 'MFA_RECOVERY_CODE_USED', targetType: 'UserMfa', targetId: String(userId), severity: 'WARN', detail: `Sử dụng mã khôi phục ${rows[0].CodePrefix}****.` });
      return true;
    }
    return false;
  }

  async function isAllowedHandoffOrigin(pool, rawOrigin) {
    if (!rawOrigin || typeof rawOrigin !== 'string') return false;
    let parsed;
    try {
      parsed = new URL(rawOrigin.trim());
    } catch {
      return false;
    }
    if (isFleetUrl(parsed, env)) return true;
    const host = parsed.hostname.toLowerCase();
    if (!isProductionEnv(env) && (host === '127.0.0.1' || host === 'localhost') && (parsed.protocol === 'http:' || parsed.protocol === 'https:')) {
      return true;
    }
    if (parsed.protocol !== 'https:') return false;
    if (RETIRED_HOSTS.has(host)) return false;
    const { rows } = await pool.query(`SELECT "Url" FROM ${SCHEMA}."EcosystemApps" WHERE "IsActive" = true AND "Url" IS NOT NULL AND "Url" <> ''`);
    for (const r of rows) {
      try {
        if (new URL(r.Url).hostname.toLowerCase() === host) return true;
      } catch {}
    }
    return false;
  }

  async function resolveConsentState(pool, user) {
    const { rows: setRows } = await pool.query(
      `SELECT "SettingValue" FROM ${SCHEMA}."SystemSettings" WHERE "SettingKey" = 'consent.policy_version' LIMIT 1`
    );
    const currentPolicyVersion = (setRows[0]?.SettingValue || '2026.1').trim() || '2026.1';
    const { rows: cRows } = await pool.query(
      `SELECT * FROM ${SCHEMA}."UserConsents" WHERE ("UserId" = $1 OR "Email" = $2) AND "RevokedAtUtc" IS NULL ORDER BY "AcceptedAtUtc" DESC LIMIT 1`,
      [user.Id, user.Email]
    );
    const latest = cRows[0] || null;
    const needsConsent = !latest || !latest.ConsentProfileAndLogin || latest.PolicyVersion !== currentPolicyVersion;
    return { latest, currentPolicyVersion, needsConsent };
  }

  async function mintTicket(pool, kind, userId, sessionId, targetOrigin, ttlSec = 60) {
    const ticket = `${kind === 'mfa' ? 'vcmfa_' : 'vcht_'}${newOpaque()}`;
    const normalized = new URL(targetOrigin).origin.replace(/\/+$/, '');
    if (redis.enabled) {
      const saved = await redis.setJson(
        `sso:ticket:${kind}:${ticket}`,
        { ticket_id: ticket, ticket_kind: kind, user_id: userId, session_id: sessionId || null, target_origin: normalized },
        ttlSec
      );
      if (saved) return { ticket, normalizedOrigin: normalized };
    }
    await ensureHandoffTable(pool);
    const exp = new Date(Date.now() + ttlSec * 1000);
    await pool.query(`DELETE FROM ${SCHEMA}."EdgeHandoffTickets" WHERE expires_at_utc < now() - interval '5 minutes'`);
    await pool.query(
      `INSERT INTO ${SCHEMA}."EdgeHandoffTickets" (ticket_id, ticket_kind, user_id, session_id, target_origin, expires_at_utc)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [ticket, kind, userId, sessionId || null, normalized, exp]
    );
    return { ticket, normalizedOrigin: normalized };
  }

  async function consumeTicket(pool, kind, ticket) {
    if (!ticket) return null;
    const clean = ticket.trim();
    if (redis.enabled) {
      const fromRedis = await redis.getDelJson(`sso:ticket:${kind}:${clean}`);
      if (fromRedis && fromRedis.ticket_kind === kind) return fromRedis;
    }
    await ensureHandoffTable(pool);
    const { rows } = await pool.query(
      `DELETE FROM ${SCHEMA}."EdgeHandoffTickets" WHERE ticket_id = $1 AND ticket_kind = $2 RETURNING *`,
      [clean, kind]
    );
    const row = rows[0];
    if (!row) return null;
    if (new Date(row.expires_at_utc).getTime() < Date.now()) return null;
    return row;
  }

  function buildSsoSessionCookie(token, maxAgeSec, isHttps = true) {
    const parts = [
      `${SSO_SESSION_COOKIE}=${encodeURIComponent(token)}`,
      'Path=/',
      'HttpOnly',
      'SameSite=Lax',
      `Max-Age=${maxAgeSec}`,
    ];
    if (isHttps) parts.push('Secure');
    return parts.join('; ');
  }

  function buildClearSessionCookies(isHttps = true) {
    const base = 'Path=/; HttpOnly; SameSite=Lax; Max-Age=0' + (isHttps ? '; Secure' : '');
    return [`${SSO_SESSION_COOKIE}=; ${base}`, `minisso.sid=; ${base}`];
  }

  async function issueSessionAndResponse(req, res, pool, user, ip, rememberMe, mfaVerified, query) {
    const keyStore = await getActiveSigningKey(pool);
    const cookies = parseCookies(req.headers.cookie);
    const prevTok = cookies[SSO_SESSION_COOKIE];
    if (prevTok) {
      const prevClaims = verifySessionJwt(prevTok, keyStore);
      if (prevClaims?.sid) {
        await revokeSessionAndTokens(pool, prevClaims.sid, 'AccountSwitchedOrRelogin');
      }
    }

    const ua = String(req.headers['user-agent'] || '').slice(0, 240);
    const ttlHours = rememberMe ? 24 * REFRESH_DAYS : 12;
    const sessionId = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + ttlHours * 3600_000);
    const roles = splitRoles(user.Roles);

    await pool.query(
      `INSERT INTO ${SCHEMA}."UserSessions"
       ("Id", "UserId", "UserEmail", "IpAddress", "UserAgent", "DeviceOsBrowser", "GeoLocation", "MfaVerified", "CreatedAt", "LastActivityAt", "ExpiresAt", "IsActive")
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, now(), now(), $9, true)`,
      [
        sessionId,
        user.Id,
        user.Email,
        ip || '',
        ua,
        describeDevice(ua),
        inferGeo(ip, req.headers['cf-ipcountry']),
        Boolean(mfaVerified),
        expiresAt,
      ]
    );
    await writeAudit(pool, {
      userId: user.Id,
      email: user.Email,
      action: 'LOGIN_SUCCESS',
      targetType: 'UserSession',
      targetId: sessionId,
      ip,
      detail: `Đăng nhập thành công qua Vercel Edge (${roles.join(',')})${mfaVerified ? ' + MFA' : ''}.`,
    });

    const jwtIssuer = String(env.SSO_JWT_ISSUER || DEFAULT_RENDER_SSO).trim().replace(/\/+$/, '');
    const publicOrigin = resolveRequestOrigin(req, query);
    const pending = isPending(user);
    const nowSec = Math.floor(Date.now() / 1000);
    const sessionToken = pending
      ? signSelfJwt({ iss: jwtIssuer, sub: String(user.Id), email: user.Email, name: user.FullName, role: roles, sid: sessionId, iat: nowSec, nbf: nowSec, exp: nowSec + ACCESS_MINUTES * 60 }, keyStore.selfKey)
      : (await issueJwtPair(pool, keyStore, user, jwtIssuer, 'vinacore-fleet-sso', 'openid profile email roles tenant api', sessionId, ACCESS_MINUTES, false, null)).accessToken;

    const rawRt = pending ? null : newOpaque();
    const rtExpires = expiresAt;
    if (rawRt) await pool.query(
      `INSERT INTO ${SCHEMA}."RefreshTokens"
       ("Id", "Token", "TokenPrefix", "UserId", "ClientId", "Scope", "FamilyId", "SessionId", "CreatedAt", "ExpiresAt", "Revoked")
       VALUES ($1, $2, $3, $4, 'vinacore-fleet-sso', 'openid profile email roles tenant api', $5, $6, now(), $7, false)`,
      [crypto.randomUUID(), sha256HexLower(rawRt), rawRt.slice(0, 8), user.Id, crypto.randomUUID(), sessionId, rtExpires]
    );

    const { latest, needsConsent } = await resolveConsentState(pool, user);
    const edgeBrokerUrl = resolveEdgeBrokerUrl(env);
    let edgeTicket = null;
    if (edgeBrokerUrl && !pending) {
      edgeTicket = (await mintTicket(pool, 'handoff', user.Id, sessionId, edgeBrokerUrl, 60)).ticket;
    }

    const picture = resolvePictureUrl(user.AvatarUrl, publicOrigin);
    const isHttps = publicOrigin.startsWith('https://');
    res.setHeader('Set-Cookie', buildSsoSessionCookie(sessionToken, ttlHours * 3600, isHttps));

    return sendJson(res, 200, {
      ok: true,
      mfaRequired: false,
      hotAuthMode: 'vercel-neon',
      accessToken: pending ? null : sessionToken,
      refreshToken: rawRt,
      expiresIn: 7200,
      edgeBrokerUrl,
      edgeTicket,
      needsConsentConfirmation: needsConsent,
      user: {
        id: user.Id,
        email: user.Email,
        fullName: user.FullName,
        picture,
        avatarUrl: picture,
        phone: user.Phone,
        roles,
        tenant: pending ? null : user.Tenant,
        pendingAccess: pending,
        isActive: user.IsActive,
        sessionId,
        mfaEnabled: Boolean(mfaVerified),
        needsConsentConfirmation: needsConsent,
        consentTier1: Boolean(latest?.ConsentProfileAndLogin),
        consentTier2: Boolean(latest?.ConsentPreferencesAndAiHistory),
      },
    });
  }

  async function revokeSessionAndTokens(pool, sessionId, reason) {
    if (!sessionId) return;
    if (redis.enabled) {
      await redis.setJson(`sso:sess:${sessionId}`, { active: false, reason }, 300);
    }
    await pool.query(
      `UPDATE ${SCHEMA}."UserSessions" SET "IsActive" = false, "RevokedAt" = now(), "RevokedReason" = $2 WHERE "Id" = $1 AND "IsActive" = true`,
      [sessionId, reason]
    );
    await pool.query(
      `UPDATE ${SCHEMA}."RefreshTokens" SET "Revoked" = true, "RevokedAt" = now(), "RevokedReason" = $2 WHERE "SessionId" = $1 AND "Revoked" = false`,
      [sessionId, reason]
    );
  }

  async function revokeAllUserSessions(pool, userId, reason) {
    if (!userId) return;
    await pool.query(
      `UPDATE ${SCHEMA}."UserSessions" SET "IsActive" = false, "RevokedAt" = now(), "RevokedReason" = $2 WHERE "UserId" = $1 AND "IsActive" = true`,
      [userId, reason]
    );
    await pool.query(
      `UPDATE ${SCHEMA}."RefreshTokens" SET "Revoked" = true, "RevokedAt" = now(), "RevokedReason" = $2 WHERE "UserId" = $1 AND "Revoked" = false`,
      [userId, reason]
    );
  }

  async function proxyFallbackToRender(req, res) {
    const renderBase = resolveRenderOrigin(env);
    const reqUrl = new URL(req.url || '/', 'https://vinacore-minisso.vercel.app');
    const route = nativeHotRoute(reqUrl);
    if (route === null) return sendJson(res, 400, { error: 'invalid_route' });
    const allowedMethod = nativeHotMethod(route);
    if (req.method !== allowedMethod) return sendJson(res, 405, { error: 'Method Not Allowed' }, { Allow: allowedMethod });
    const upstreamPath = reqUrl.pathname === '/api/sso-hot' ? HOT_REWRITE_PATHS[route] : reqUrl.pathname;
    reqUrl.searchParams.delete('route');
    const targetUrl = renderBase + upstreamPath + reqUrl.search;
    const headers = {};
    for (const h of ['authorization', 'cookie', 'content-type', 'accept', 'user-agent', 'origin', 'referer']) {
      if (req.headers[h]) headers[h] = req.headers[h];
    }
    if (route === 'auth-me' && Object.hasOwn(headers, 'authorization') && Object.hasOwn(req.headers, 'cookie')) {
      const remaining = cookieWithoutNativeAuth(req.headers.cookie);
      if (remaining === null) return sendJson(res, 200, { authenticated: false, user: null, edgeBrokerUrl: resolveEdgeBrokerUrl(env) });
      if (remaining) headers.cookie = remaining;
      else delete headers.cookie;
    }
    const rawBody = req.method === 'GET' || req.method === 'HEAD' ? undefined : await readRawBody(req);
    const upstream = await fetch(targetUrl, {
      method: req.method,
      headers,
      body: rawBody,
      redirect: 'manual',
    });
    res.statusCode = upstream.status;
    upstream.headers.forEach((v, k) => {
      const lower = k.toLowerCase();
      if (lower === 'transfer-encoding' || lower === 'content-encoding' || lower === 'content-length') return;
      res.setHeader(k, v);
    });
    const getSetCookie = upstream.headers.getSetCookie?.bind(upstream.headers);
    if (getSetCookie) {
      const sc = getSetCookie();
      if (sc?.length) res.setHeader('Set-Cookie', sc);
    }
    const buf = Buffer.from(await upstream.arrayBuffer());
    res.end(buf);
  }

  return async function handleRequest(req, res) {
    const reqUrl = new URL(req.url || '/', 'https://vinacore-minisso.vercel.app');
    const pathname = reqUrl.pathname;
    const route = nativeHotRoute(reqUrl);
    if (route === null) return sendJson(res, 400, { error: 'invalid_route' });
    const allowedMethod = nativeHotMethod(route);
    if (req.method !== allowedMethod) return sendJson(res, 405, { error: 'Method Not Allowed' }, { Allow: allowedMethod });
    const query = Object.fromEntries(reqUrl.searchParams.entries());
    const authMeCredential = route === 'auth-me' ? selectAuthMeCredential(req) : null;
    // Reject explicit malformed/empty selected credentials before a DB lookup
    // or no-DB Render fallback. Only the legacy-only path may fall back by absence.
    if (authMeCredential && !authMeCredential.valid) return sendJson(res, 200, { authenticated: false, user: null, edgeBrokerUrl: resolveEdgeBrokerUrl(env) });

    const pool = await getPool();
    if (!pool) {
      if (route === 'health' || pathname === '/healthz' || pathname === '/api/v1/health') {
        return sendJson(res, 200, { ok: true, mode: 'render-proxy-fallback', renderOrigin: resolveRenderOrigin(env) });
      }
      return proxyFallbackToRender(req, res);
    }

    try {
      // 1. Health & OIDC Discovery & JWKS
      if (route === 'health' || pathname === '/healthz' || pathname === '/api/v1/health') {
        await pool.query('SELECT 1');
        return sendJson(res, 200, { ok: true, service: 'vinacore-minisso-vercel-hot', db: 'neon-pg' });
      }

      if (route === 'discovery' || pathname === '/.well-known/openid-configuration') {
        const publicOrigin = resolveRequestOrigin(req, query);
        const { rows } = await pool.query(`SELECT "ScopeName" FROM ${SCHEMA}."OAuthScopes" WHERE "IsActive" = true ORDER BY "ScopeName" ASC`);
        const scopes = rows.length > 0 ? rows.map((r) => r.ScopeName) : ['openid', 'profile', 'email', 'roles', 'tenant', 'api', 'consent:read'];
        const issuer = String(env.SSO_JWT_ISSUER || DEFAULT_RENDER_SSO).trim().replace(/\/+$/, '');
        return sendJson(res, 200, {
          issuer,
          authorization_endpoint: `${publicOrigin}/oauth/authorize`,
          token_endpoint: `${publicOrigin}/oauth/token`,
          userinfo_endpoint: `${publicOrigin}/oauth/userinfo`,
          revocation_endpoint: `${publicOrigin}/oauth/revoke`,
          end_session_endpoint: `${publicOrigin}/oauth/logout`,
          jwks_uri: `${publicOrigin}/.well-known/jwks.json`,
          response_types_supported: ['code'],
          grant_types_supported: ['authorization_code', 'refresh_token', 'password', 'client_credentials'],
          scopes_supported: scopes,
          token_endpoint_auth_methods_supported: ['client_secret_post', 'none'],
          code_challenge_methods_supported: ['S256'],
          subject_types_supported: ['public'],
          id_token_signing_alg_values_supported: ['RS256'],
        });
      }

      if (route === 'jwks' || pathname === '/.well-known/jwks.json') {
        if (redis.enabled) {
          const cachedJwk = await redis.getJson('sso:jwks:active');
          if (cachedJwk?.keys) return sendJson(res, 200, cachedJwk, { 'Cache-Control': 'public, max-age=300', 'X-VinaCore-Cache': 'UPSTASH-HIT' });
        }
        const ks = await getActiveSigningKey(pool);
        const body = { keys: [ks.jwk] };
        if (redis.enabled) await redis.setJson('sso:jwks:active', body, 300);
        return sendJson(res, 200, body, { 'Cache-Control': 'public, max-age=300', 'X-VinaCore-Cache': 'MISS' });
      }

      // 2. Login + MFA
      if (route === 'auth-login' || pathname === '/api/auth/login') {
        if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method Not Allowed' });
        const body = await readJsonBody(req);
        const ip = extractClientIp(req);
        const check = await validateUser(pool, body.email, body.password, ip, { trackLockout: true });
        if (!check.ok) {
          return sendJson(res, check.status, { error: check.message, errorCode: check.errorCode });
        }
        const user = check.user;
        const { rows: mfaRows } = await pool.query(
          `SELECT * FROM ${SCHEMA}."UserMfaSettings" WHERE "UserId" = $1 AND "IsEnabled" = true LIMIT 1`,
          [user.Id]
        );
        const mfa = mfaRows[0];
        if (mfa) {
          if (body.mfaCode && String(body.mfaCode).trim()) {
            if (await isMfaRateLimited(pool, user.Id)) return sendJson(res, 429, MFA_RATE_LIMITED);
            const validMfa = await verifyMfaOrRecovery(pool, user.Id, mfa, body.mfaCode);
            if (!validMfa) {
              await writeAudit(pool, { userId: user.Id, email: user.Email, action: 'MFA_VERIFY_FAILED', targetType: 'UserMfa', targetId: String(user.Id), ip, severity: 'WARN', detail: 'Nhập sai mã MFA.' });
              return sendJson(res, 401, { error: 'Mã xác thực MFA / mã khôi phục không đúng.', errorCode: 'INVALID_MFA' });
            }
            return issueSessionAndResponse(req, res, pool, user, ip, body.rememberMe ?? true, true, query);
          }
          const keyStore = await getActiveSigningKey(pool);
          const jti = newOpaque();
          const challengeExp = Math.floor(Date.now() / 1000) + 300;
          await ensureHandoffTable(pool);
          await pool.query(
            `INSERT INTO ${SCHEMA}."EdgeHandoffTickets" (ticket_id, ticket_kind, user_id, session_id, target_origin, expires_at_utc)
             VALUES ($1, 'mfa_chal', $2, NULL, 'vercel-mfa', $3)`,
            [jti, user.Id, new Date(challengeExp * 1000)]
          );
          const challengeToken = signRs256Jwt(
            { typ: 'mfa_challenge', jti, uid: String(user.Id), rm: body.rememberMe ?? true, exp: challengeExp },
            keyStore.kid,
            keyStore.privateKey
          );
          return sendJson(res, 200, {
            ok: false,
            mfaRequired: true,
            challengeToken,
            email: user.Email,
            friendlyName: mfa.FriendlyName || 'Authenticator App',
          });
        }
        return issueSessionAndResponse(req, res, pool, user, ip, body.rememberMe ?? true, false, query);
      }

      if (route === 'auth-mfa' || pathname === '/api/auth/mfa-verify') {
        if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method Not Allowed' });
        const body = await readJsonBody(req);
        const keyStore = await getActiveSigningKey(pool);
        const payload = verifyRs256Jwt(body.challengeToken, keyStore.publicKey);
        if (!payload || payload.typ !== 'mfa_challenge' || !payload.jti || !payload.uid) {
          return sendJson(res, 401, { error: 'Phiên thử thách MFA không hợp lệ hoặc đã hết hạn.', errorCode: 'INVALID_CHALLENGE' });
        }
        const { rows: uRows } = await pool.query(`SELECT * FROM ${SCHEMA}."Users" WHERE "Id" = $1 AND "IsActive" = true LIMIT 1`, [payload.uid]);
        const user = uRows[0];
        if (!user) return sendJson(res, 401, { error: 'Tài khoản không khả dụng.' });
        const { rows: mRows } = await pool.query(`SELECT * FROM ${SCHEMA}."UserMfaSettings" WHERE "UserId" = $1 AND "IsEnabled" = true LIMIT 1`, [user.Id]);
        const mfa = mRows[0];
        if (!mfa) return sendJson(res, 400, { error: 'MFA chưa được kích hoạt trên tài khoản.' });
        if (await isMfaRateLimited(pool, user.Id)) return sendJson(res, 429, MFA_RATE_LIMITED);
        const ok = await verifyMfaOrRecovery(pool, user.Id, mfa, body.code);
        if (!ok) {
          await writeAudit(pool, { userId: user.Id, email: user.Email, action: 'MFA_VERIFY_FAILED', targetType: 'UserMfa', targetId: String(user.Id), ip: extractClientIp(req), severity: 'WARN', detail: 'Nhập sai mã MFA.' });
          return sendJson(res, 401, { error: 'Mã TOTP hoặc mã khôi phục không hợp lệ.', errorCode: 'INVALID_MFA' });
        }
        // Chỉ tiêu thụ thử thách khi mã đúng: gõ nhầm một lần không phải đăng nhập lại từ đầu.
        const used = await consumeTicket(pool, 'mfa_chal', payload.jti);
        if (!used) {
          return sendJson(res, 401, { error: 'Phiên thử thách MFA đã được sử dụng hoặc đã hết hạn.', errorCode: 'INVALID_CHALLENGE' });
        }
        await pool.query(`UPDATE ${SCHEMA}."UserMfaSettings" SET "LastVerifiedAtUtc" = now() WHERE "UserId" = $1`, [user.Id]);
        return issueSessionAndResponse(req, res, pool, user, extractClientIp(req), Boolean(payload.rm), true, query);
      }

      // 3. /api/auth/me, /api/auth/session & /api/auth/logout
      if (route === 'auth-me' || pathname === '/api/auth/me' || pathname === '/api/auth/session') {
        const edgeBrokerUrl = resolveEdgeBrokerUrl(env);
        const { cookies, bearer, token, selected } = authMeCredential;
        if (!selected) {
          if (cookies['minisso.sid']) return proxyFallbackToRender(req, res);
          return sendJson(res, 200, { authenticated: false, user: null, edgeBrokerUrl });
        }
        const keyStore = await getActiveSigningKey(pool);
        const claims = verifySessionJwt(token, keyStore);
        if (!claims?.sub) return sendJson(res, 200, { authenticated: false, user: null, edgeBrokerUrl });
        if (String(claims.sub).toLowerCase() === '00000000-0000-0000-0000-000000000000') return sendJson(res, 200, { authenticated: false, user: null, edgeBrokerUrl });
        // Native login/MFA/pending cookies always carry a SID. OAuth password
        // and nullable refresh/code grants can issue sid-less RS256 access
        // bearers: preserve their legacy identity-only profile (sessionId:null),
        // never treat them as a current session or fall back to another token.
        const hasSid = Object.hasOwn(claims, 'sid');
        const legacyOAuthBearer = !hasSid && bearer &&
          typeof claims.client_id === 'string' && claims.client_id.trim().length > 0 &&
          typeof claims.scope === 'string' &&
          (claims.aud === claims.client_id || (Array.isArray(claims.aud) && claims.aud.includes(claims.client_id))) &&
          Boolean(verifyRs256Jwt(token, keyStore.publicKey));
        const denySession = (clearCookie) => {
          if (clearCookie) res.setHeader('Set-Cookie', buildClearSessionCookies(resolveRequestOrigin(req, query).startsWith('https://')));
          return sendJson(res, 200, { authenticated: false, user: null, edgeBrokerUrl });
        };
        if (!hasSid && !legacyOAuthBearer) return denySession(!bearer);
        const sessionId = hasSid && typeof claims.sid === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(claims.sid) &&
          claims.sid.toLowerCase() !== '00000000-0000-0000-0000-000000000000' ? claims.sid.toLowerCase() : null;
        if (hasSid && sessionId === null) return denySession(true);
        const { rows: uRows } = await pool.query(`SELECT * FROM ${SCHEMA}."Users" WHERE "Id" = $1 AND "IsActive" = true LIMIT 1`, [claims.sub]);
        const user = uRows[0];
        if (!user) return sendJson(res, 200, { authenticated: false, user: null, edgeBrokerUrl });
        if (sessionId) {
          const { rows: sRows } = await pool.query(`SELECT "Id", "UserId", "IsActive", "RevokedAt", "ExpiresAt" FROM ${SCHEMA}."UserSessions" WHERE "Id" = $1 AND "UserId" = $2 LIMIT 1`, [sessionId, user.Id]);
          const s = Array.isArray(sRows) && sRows.length === 1 ? sRows[0] : null;
          const expiresAt = s?.ExpiresAt instanceof Date || typeof s?.ExpiresAt === 'string' ? new Date(s.ExpiresAt).getTime() : NaN;
          if (!s || typeof s.Id !== 'string' || s.Id.toLowerCase() !== sessionId ||
              typeof s.UserId !== 'string' || typeof user.Id !== 'string' || s.UserId.toLowerCase() !== user.Id.toLowerCase() ||
              s.IsActive !== true || s.RevokedAt !== null || !Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
            return denySession(true);
          }
        }
        const { latest, currentPolicyVersion, needsConsent } = await resolveConsentState(pool, user);
        const { rows: mRows } = await pool.query(`SELECT 1 FROM ${SCHEMA}."UserMfaSettings" WHERE "UserId" = $1 AND "IsEnabled" = true LIMIT 1`, [user.Id]);
        const appAccess = Array.isArray(claims.app_access) ? claims.app_access : (claims.app_access ? [claims.app_access] : []);
        const publicOrigin = resolveRequestOrigin(req, query);
        const picture = resolvePictureUrl(user.AvatarUrl, publicOrigin);
        return sendJson(res, 200, {
          authenticated: true,
          edgeBrokerUrl,
          hotAuthMode: 'vercel-neon',
          appAccess,
          user: {
            id: user.Id,
            email: user.Email,
            fullName: user.FullName,
            picture,
            avatarUrl: picture,
            phone: user.Phone,
            roles: splitRoles(user.Roles),
            tenant: isPending(user) ? null : user.Tenant,
            pendingAccess: isPending(user),
            isActive: user.IsActive,
            sessionId,
            mfaEnabled: mRows.length > 0,
            needsConsentConfirmation: needsConsent,
            consentTier1: Boolean(latest?.ConsentProfileAndLogin),
            consentTier2: Boolean(latest?.ConsentPreferencesAndAiHistory),
            consentVersion: latest?.PolicyVersion || currentPolicyVersion,
          },
        });
      }

      if (route === 'auth-logout' || pathname === '/api/auth/logout') {
        const cookies = parseCookies(req.headers.cookie);
        const tok = cookies[SSO_SESSION_COOKIE];
        if (tok) {
          const ks = await getActiveSigningKey(pool);
          const claims = verifySessionJwt(tok, ks);
          if (claims?.sid) {
            await revokeSessionAndTokens(pool, claims.sid, 'UserLogout');
            await writeAudit(pool, { userId: claims.sub, action: 'LOGOUT', targetType: 'UserSession', targetId: String(claims.sid), detail: 'Người dùng đăng xuất (Vercel Hot Auth).' });
          }
        }
        const publicOrigin = resolveRequestOrigin(req, query);
        const edgeBrokerUrl = resolveEdgeBrokerUrl(env);
        const loginReturn = `${publicOrigin}/login?checked=1`;
        const edgeLogoutUrl = edgeBrokerUrl ? `${edgeBrokerUrl}/edge/sso/logout?returnTo=${encodeURIComponent(loginReturn)}` : null;
        res.setHeader('Set-Cookie', buildClearSessionCookies(publicOrigin.startsWith('https://')));
        return sendJson(res, 200, { ok: true, edgeLogoutUrl });
      }

      // 4. Global Session Liveness & Handoff Broker endpoints
      if (route === 'session-status' || pathname === '/api/auth/handoff/session-status' || pathname === '/api/auth/session-status') {
        const { uid, sid, rth } = query;
        const now = Date.now();
        let resolvedSid = sid || null;
        if (uid) {
          const { rows: uRows } = await pool.query(`SELECT "IsActive", "LockoutEndUtc" FROM ${SCHEMA}."Users" WHERE "Id" = $1 LIMIT 1`, [uid]);
          const u = uRows[0];
          if (!u || !u.IsActive) return sendJson(res, 200, { active: false, reason: 'user_disabled' });
          if (u.LockoutEndUtc && new Date(u.LockoutEndUtc).getTime() > now) return sendJson(res, 200, { active: false, reason: 'user_locked' });
        }
        if (rth) {
          const normHash = String(rth).trim().toLowerCase();
          const { rows: rtRows } = await pool.query(`SELECT "Revoked", "ExpiresAt", "SessionId" FROM ${SCHEMA}."RefreshTokens" WHERE "Token" = $1 LIMIT 1`, [normHash]);
          const rt = rtRows[0];
          if (rt) {
            if (rt.Revoked) return sendJson(res, 200, { active: false, reason: 'refresh_token_revoked' });
            if (new Date(rt.ExpiresAt).getTime() <= now) return sendJson(res, 200, { active: false, reason: 'refresh_token_expired' });
            if (!resolvedSid) resolvedSid = rt.SessionId;
          }
        }
        if (resolvedSid) {
          if (redis.enabled && !rth) {
            const cachedSess = await redis.getJson(`sso:sess:${resolvedSid}`);
            if (cachedSess && typeof cachedSess.active === 'boolean') {
              return sendJson(res, 200, cachedSess, { 'X-VinaCore-Cache': 'UPSTASH-HIT' });
            }
          }
          const { rows: sRows } = await pool.query(`SELECT "IsActive", "RevokedAt", "ExpiresAt" FROM ${SCHEMA}."UserSessions" WHERE "Id" = $1 LIMIT 1`, [resolvedSid]);
          const s = sRows[0];
          if (!s || !s.IsActive || s.RevokedAt != null || new Date(s.ExpiresAt).getTime() <= now) {
            const dead = { active: false, reason: 'session_revoked' };
            if (redis.enabled) await redis.setJson(`sso:sess:${resolvedSid}`, dead, 300);
            return sendJson(res, 200, dead);
          }
          const { rows: sessTokens } = await pool.query(`SELECT "Revoked", "ExpiresAt" FROM ${SCHEMA}."RefreshTokens" WHERE "SessionId" = $1`, [resolvedSid]);
          if (sessTokens.length > 0 && !sessTokens.some((t) => !t.Revoked && new Date(t.ExpiresAt).getTime() > now)) {
            const deadRt = { active: false, reason: 'refresh_token_revoked_or_expired' };
            if (redis.enabled) await redis.setJson(`sso:sess:${resolvedSid}`, deadRt, 300);
            return sendJson(res, 200, deadRt);
          }
          const okRes = { active: true };
          if (redis.enabled) await redis.setJson(`sso:sess:${resolvedSid}`, okRes, 15);
          return sendJson(res, 200, okRes);
        }
        if (uid) {
          const { rows: sAny } = await pool.query(
            `SELECT 1 FROM ${SCHEMA}."UserSessions" WHERE "UserId" = $1 AND "IsActive" = true AND "RevokedAt" IS NULL AND "ExpiresAt" > now() LIMIT 1`,
            [uid]
          );
          const { rows: rAny } = await pool.query(
            `SELECT 1 FROM ${SCHEMA}."RefreshTokens" WHERE "UserId" = $1 AND "Revoked" = false AND "ExpiresAt" > now() LIMIT 1`,
            [uid]
          );
          if (sAny.length === 0 && rAny.length === 0) return sendJson(res, 200, { active: false, reason: 'no_active_session' });
          return sendJson(res, 200, { active: true });
        }
        return sendJson(res, 200, { active: false, reason: 'missing_identity' });
      }

      if (route === 'handoff-mint' || pathname === '/api/auth/handoff/mint') {
        const body = await readJsonBody(req);
        if (!body || !(await isAllowedHandoffOrigin(pool, body.targetOrigin))) {
          return sendJson(res, 400, { error: 'TargetOrigin không nằm trong danh sách ứng dụng VinaCore được phép.' });
        }
        let userId = null;
        let sessionId = null;
        if (body.refreshToken && String(body.refreshToken).trim()) {
          const rtHash = sha256HexLower(String(body.refreshToken).trim());
          const { rows: rtRows } = await pool.query(
            `SELECT "UserId", "SessionId" FROM ${SCHEMA}."RefreshTokens" WHERE "Token" = $1 AND "Revoked" = false AND "ExpiresAt" > now() LIMIT 1`,
            [rtHash]
          );
          if (rtRows[0]) {
            userId = rtRows[0].UserId;
            sessionId = rtRows[0].SessionId;
          }
        }
        if (!userId) {
          const cookies = parseCookies(req.headers.cookie);
          const ks = await getActiveSigningKey(pool);
          const claims = verifySessionJwt(cookies[SSO_SESSION_COOKIE], ks);
          if (claims?.sub) {
            userId = claims.sub;
            sessionId = claims.sid || null;
          }
        }
        if (!userId) return sendJson(res, 401, { error: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.' });
        if (sessionId) {
          const { rows: sRows } = await pool.query(
            `SELECT "IsActive", "RevokedAt", "ExpiresAt" FROM ${SCHEMA}."UserSessions" WHERE "Id" = $1 LIMIT 1`,
            [sessionId]
          );
          const s = sRows[0];
          if (s && (!s.IsActive || s.RevokedAt != null || new Date(s.ExpiresAt).getTime() <= Date.now())) {
            if (body.refreshToken && String(body.refreshToken).trim()) {
              await pool.query(
                `UPDATE ${SCHEMA}."RefreshTokens" SET "Revoked" = true, "RevokedAt" = now(), "RevokedReason" = 'SessionExpiredOrRevoked' WHERE "Token" = $1 AND "Revoked" = false`,
                [sha256HexLower(String(body.refreshToken).trim())]
              );
            }
            return sendJson(res, 401, { error: 'Phiên SSO đã hết hạn hoặc bị thu hồi.', errorCode: 'SESSION_EXPIRED' });
          }
        }
        const { rows: uRows } = await pool.query(`SELECT "Id", "Tenant" FROM ${SCHEMA}."Users" WHERE "Id" = $1 AND "IsActive" = true LIMIT 1`, [userId]);
        if (!uRows[0]) return sendJson(res, 401, { error: 'Tài khoản không còn hoạt động.' });
        if (isPending(uRows[0])) return sendJson(res, 403, ACCOUNT_PENDING);
        const { ticket, normalizedOrigin } = await mintTicket(pool, 'handoff', userId, sessionId, body.targetOrigin, 60);
        return sendJson(res, 200, { ok: true, ticket, expiresIn: 60, targetOrigin: normalizedOrigin });
      }

      if (route === 'handoff-exchange' || pathname === '/api/auth/handoff/exchange') {
        const body = await readJsonBody(req);
        if (!body?.ticket || !body?.targetOrigin) return sendJson(res, 400, { error: 'Thiếu ticket hoặc targetOrigin.' });
        let reqOrigin;
        try {
          reqOrigin = new URL(String(body.targetOrigin).trim()).origin.replace(/\/+$/, '');
        } catch {
          return sendJson(res, 400, { error: 'TargetOrigin không hợp lệ.' });
        }
        const entry = await consumeTicket(pool, 'handoff', body.ticket);
        if (!entry) return sendJson(res, 401, { error: 'Handoff ticket không tồn tại, đã dùng hoặc đã hết hạn.' });
        if (entry.target_origin.toLowerCase() !== reqOrigin.toLowerCase()) {
          return sendJson(res, 401, { error: 'TargetOrigin không khớp với ticket đã cấp.' });
        }
        let refreshExpires = new Date(Date.now() + REFRESH_DAYS * 86400_000);
        if (entry.session_id) {
          const { rows: sRows } = await pool.query(
            `SELECT "IsActive", "RevokedAt", "ExpiresAt" FROM ${SCHEMA}."UserSessions" WHERE "Id" = $1 LIMIT 1`,
            [entry.session_id]
          );
          const s = sRows[0];
          if (s && (!s.IsActive || s.RevokedAt != null || new Date(s.ExpiresAt).getTime() <= Date.now())) {
            return sendJson(res, 401, { error: 'Phiên SSO đã hết hạn hoặc bị thu hồi.', errorCode: 'SESSION_EXPIRED' });
          }
          if (s) refreshExpires = new Date(s.ExpiresAt);
        }
        const { rows: uRows } = await pool.query(`SELECT * FROM ${SCHEMA}."Users" WHERE "Id" = $1 AND "IsActive" = true LIMIT 1`, [entry.user_id]);
        const user = uRows[0];
        if (!user) return sendJson(res, 401, { error: 'Tài khoản không khả dụng.' });
        if (isPending(user)) return sendJson(res, 403, ACCOUNT_PENDING);
        const ks = await getActiveSigningKey(pool);
        const jwtIssuer = String(env.SSO_JWT_ISSUER || DEFAULT_RENDER_SSO).trim().replace(/\/+$/, '');
        const { accessToken } = await issueJwtPair(
          pool,
          ks,
          user,
          jwtIssuer,
          'vinacore-fleet-sso',
          'openid profile email roles tenant api',
          entry.session_id,
          ACCESS_MINUTES,
          false,
          null
        );
        const rawRt = newOpaque();
        await pool.query(
          `INSERT INTO ${SCHEMA}."RefreshTokens"
           ("Id", "Token", "TokenPrefix", "UserId", "ClientId", "Scope", "FamilyId", "SessionId", "CreatedAt", "ExpiresAt", "Revoked")
           VALUES ($1, $2, $3, $4, 'vinacore-fleet-sso', 'openid profile email roles tenant api', $5, $6, now(), $7, false)`,
          [crypto.randomUUID(), sha256HexLower(rawRt), rawRt.slice(0, 8), user.Id, crypto.randomUUID(), entry.session_id, refreshExpires]
        );
        return sendJson(res, 200, {
          ok: true,
          accessToken,
          refreshToken: rawRt,
          expiresIn: 7200,
          user: { id: user.Id, email: user.Email, fullName: user.FullName, roles: splitRoles(user.Roles), tenant: user.Tenant },
        });
      }

      if (route === 'handoff-revoke' || pathname === '/api/auth/handoff/revoke') {
        const body = await readJsonBody(req);
        let sessionId = null;
        let userId = null;
        const reason = String(body.reason || 'GlobalSsoLogout').trim() || 'GlobalSsoLogout';
        if (body.refreshToken && String(body.refreshToken).trim()) {
          const rtHash = sha256HexLower(String(body.refreshToken).trim());
          const { rows } = await pool.query(`SELECT "SessionId", "UserId" FROM ${SCHEMA}."RefreshTokens" WHERE "Token" = $1 LIMIT 1`, [rtHash]);
          if (rows[0]) {
            sessionId = rows[0].SessionId;
            userId = rows[0].UserId;
          }
          await pool.query(
            `UPDATE ${SCHEMA}."RefreshTokens" SET "Revoked" = true, "RevokedAt" = now(), "RevokedReason" = $2 WHERE "Token" = $1 AND "Revoked" = false`,
            [rtHash, reason]
          );
        }
        // Chỉ tin danh tính lấy từ token có chữ ký hợp lệ; không nhận userId/sessionId do người gọi tự khai (khớp AuthController.RevokeHandoffRefresh).
        if (!sessionId || !userId) {
          const ks = await getActiveSigningKey(pool);
          for (const tok of [body.accessToken, parseCookies(req.headers.cookie)[SSO_SESSION_COOKIE]]) {
            const p = tok ? verifySessionJwt(String(tok).trim(), ks) : null;
            sessionId = sessionId || p?.sid || null;
            userId = userId || p?.sub || null;
          }
        }
        if (!sessionId && !userId) {
          return sendJson(res, 401, { error: 'Yêu cầu refresh token, access token hợp lệ hoặc phiên đăng nhập để thu hồi phiên.' });
        }
        if ((body.userId && userId && String(body.userId) !== String(userId)) || (body.sessionId && sessionId && String(body.sessionId) !== String(sessionId))) {
          return sendJson(res, 401, { error: 'Không có quyền thu hồi phiên của tài khoản khác.' });
        }
        if (body.revokeAllUserSessions && userId) {
          await revokeAllUserSessions(pool, userId, reason);
          await writeAudit(pool, { userId, action: 'GLOBAL_SSO_LOGOUT_ALL', targetType: 'AppUser', targetId: String(userId), detail: `Thu hồi toàn bộ phiên đăng nhập (${reason}).` });
          return sendJson(res, 200, { ok: true, scope: 'all_user_sessions', userId });
        }
        if (sessionId) {
          await revokeSessionAndTokens(pool, sessionId, reason);
          await writeAudit(pool, { userId, action: 'GLOBAL_SSO_LOGOUT', targetType: 'UserSession', targetId: String(sessionId), detail: `Đăng xuất tập trung toàn hệ sinh thái (${reason}).` });
          return sendJson(res, 200, { ok: true, scope: 'session', sessionId, userId });
        }
        if (userId) {
          await revokeAllUserSessions(pool, userId, reason);
          await writeAudit(pool, { userId, action: 'GLOBAL_SSO_LOGOUT_USER', targetType: 'AppUser', targetId: String(userId), detail: `Đăng xuất tập trung theo tài khoản (${reason}).` });
          return sendJson(res, 200, { ok: true, scope: 'user', userId });
        }
        return sendJson(res, 200, { ok: true, scope: 'none' });
      }

      if (route === 'handoff-edge-sync' || pathname === '/api/auth/handoff/edge-sync') {
        const cookies = parseCookies(req.headers.cookie);
        const ks = await getActiveSigningKey(pool);
        const claims = verifySessionJwt(cookies[SSO_SESSION_COOKIE], ks);
        if (!claims?.sub) {
          if (cookies['minisso.sid']) return proxyFallbackToRender(req, res);
          return sendJson(res, 401, { error: 'Chưa đăng nhập MiniSSO.' });
        }
        const edgeBrokerUrl = resolveEdgeBrokerUrl(env);
        const { rows: uRows } = await pool.query(`SELECT "Tenant" FROM ${SCHEMA}."Users" WHERE "Id" = $1 AND "IsActive" = true LIMIT 1`, [claims.sub]);
        if (!edgeBrokerUrl || !uRows[0] || isPending(uRows[0])) return sendJson(res, 200, { ok: true, edgeBrokerUrl: '', establishUrl: null });
        const body = await readJsonBody(req);
        const publicOrigin = resolveRequestOrigin(req, query);
        let safeReturn = `${publicOrigin}/portal`;
        if (body.returnTo) {
          const raw = String(body.returnTo).trim();
          if (raw.startsWith('/') && !raw.startsWith('//')) safeReturn = `${publicOrigin}${raw}`;
          else if (await isAllowedHandoffOrigin(pool, raw)) safeReturn = raw;
        }
        const { ticket } = await mintTicket(pool, 'handoff', claims.sub, claims.sid || null, edgeBrokerUrl, 60);
        const establishUrl = `${edgeBrokerUrl}/edge/sso/establish?ticket=${encodeURIComponent(ticket)}&returnTo=${encodeURIComponent(safeReturn)}`;
        return sendJson(res, 200, { ok: true, edgeBrokerUrl, edgeTicket: ticket, establishUrl });
      }

      // 5. /sso-signin & /sso-handoff compat for MiniSSO itself
      if (route === 'sso-signin' || pathname === '/sso-signin') {
        const safeReturn = query.returnTo && query.returnTo.startsWith('/') && !query.returnTo.startsWith('//') ? query.returnTo : '/';
        const qs = `?returnUrl=${encodeURIComponent(safeReturn)}${query.checked === '1' ? '&checked=1' : ''}`;
        return sendRedirect(res, `/login${qs}`);
      }

      if (route === 'sso-handoff' || pathname === '/sso-handoff') {
        const safeReturn = query.returnTo && query.returnTo.startsWith('/') && !query.returnTo.startsWith('//') ? query.returnTo : '/';
        const fallback = `/login?checked=1&returnUrl=${encodeURIComponent(safeReturn)}`;
        if (!query.ticket) return sendRedirect(res, fallback);
        const entry = await consumeTicket(pool, 'handoff', query.ticket);
        if (!entry) return sendRedirect(res, fallback);
        const publicOrigin = resolveRequestOrigin(req, query);
        if (entry.target_origin.toLowerCase() !== publicOrigin.toLowerCase() &&
            entry.target_origin.toLowerCase() !== resolveRenderOrigin(env).toLowerCase()) {
          return sendRedirect(res, fallback);
        }
        if (entry.session_id) {
          const { rows: sRows } = await pool.query(
            `SELECT "IsActive", "RevokedAt", "ExpiresAt" FROM ${SCHEMA}."UserSessions" WHERE "Id" = $1 LIMIT 1`,
            [entry.session_id]
          );
          const s = sRows[0];
          if (s && (!s.IsActive || s.RevokedAt != null || new Date(s.ExpiresAt).getTime() <= Date.now())) {
            return sendRedirect(res, fallback);
          }
        }
        const { rows: uRows } = await pool.query(`SELECT * FROM ${SCHEMA}."Users" WHERE "Id" = $1 AND "IsActive" = true LIMIT 1`, [entry.user_id]);
        const user = uRows[0];
        if (!user || isPending(user)) return sendRedirect(res, fallback);
        const ks = await getActiveSigningKey(pool);
        const jwtIssuer = String(env.SSO_JWT_ISSUER || DEFAULT_RENDER_SSO).trim().replace(/\/+$/, '');
        const { accessToken } = await issueJwtPair(
          pool,
          ks,
          user,
          jwtIssuer,
          'vinacore-fleet-sso',
          'openid profile email roles tenant api',
          entry.session_id,
          ACCESS_MINUTES,
          false,
          null
        );
        return sendRedirect(res, safeReturn, [buildSsoSessionCookie(accessToken, 7 * 86400, publicOrigin.startsWith('https://'))]);
      }

      // 6. OAuth /oauth/token (authorization_code + PKCE, refresh_token + RFC 9700 reuse, password, client_credentials)
      if (route === 'oauth-token' || pathname === '/oauth/token') {
        if (req.method !== 'POST') return sendJson(res, 400, { error: 'invalid_request' });
        const f = await readFormOrJsonBody(req);
        const grant = String(f.grant_type || '');
        const clientId = String(f.client_id || '');
        const secret = String(f.client_secret || '');
        const { rows: cRows } = await pool.query(
          `SELECT * FROM ${SCHEMA}."Clients" WHERE "ClientId" = $1 AND "IsActive" = true LIMIT 1`,
          [clientId]
        );
        const client = cRows[0];
        if (!client) return sendJson(res, 400, { error: 'invalid_client' });
        if (client.ClientSecretHash && !verifyPassword(secret, client.ClientSecretHash)) {
          return sendJson(res, 400, { error: 'invalid_client' });
        }
        const allowedGrants = splitCsv(client.AllowedGrants);
        if (!allowedGrants.includes(grant)) return sendJson(res, 400, { error: 'unauthorized_client' });
        const ttlMinutes = client.AccessTokenTtlMinutes > 0 ? client.AccessTokenTtlMinutes : DEFAULT_CLIENT_ACCESS_MINUTES;
        const ks = await getActiveSigningKey(pool);
        const jwtIssuer = String(env.SSO_JWT_ISSUER || DEFAULT_RENDER_SSO).trim().replace(/\/+$/, '');

        if (grant === 'client_credentials') {
          if (!client.ClientSecretHash) return sendJson(res, 400, { error: 'unauthorized_client' });
          if (blocksSamples(env) && normalizePassword(secret) === SAMPLE_CLIENT_SECRET) {
            await writeAudit(pool, { action: 'TOKEN_BLOCKED_SAMPLE_SECRET', targetType: 'Client', targetId: client.ClientId, ip: extractClientIp(req), severity: 'CRITICAL', detail: 'Khóa client là khóa mẫu công khai. Cần đổi khóa và SSO_CLIENT_SECRET của các app.' });
            return sendJson(res, 400, { error: 'invalid_client' });
          }
          const scope = splitCsv(client.AllowedScopes).join(' ');
          const svcUser = { Id: '00000000-0000-0000-0000-000000000000', Email: client.ClientId, FullName: client.Name, Roles: 'service', Tenant: null, AvatarUrl: null };
          const { accessToken, expiresIn } = await issueJwtPair(pool, ks, svcUser, jwtIssuer, client.ClientId, scope, null, ttlMinutes, false, null);
          return sendJson(res, 200, { access_token: accessToken, token_type: 'Bearer', expires_in: expiresIn, scope });
        }

        if (grant === 'password') {
          const check = await validateUser(pool, f.username, f.password, extractClientIp(req), { trackLockout: true });
          if (!check.ok || isPending(check.user)) return sendJson(res, 400, { error: 'invalid_grant' });
          const { rows: pwMfa } = await pool.query(`SELECT * FROM ${SCHEMA}."UserMfaSettings" WHERE "UserId" = $1 AND "IsEnabled" = true LIMIT 1`, [check.user.Id]);
          if (pwMfa[0]) return sendJson(res, 400, { error: 'mfa_required' });
          const allowedScopes = new Set(splitCsv(client.AllowedScopes));
          const reqScopes = splitCsv(f.scope);
          const scope = reqScopes.length === 0 ? Array.from(allowedScopes).join(' ') : (reqScopes.every((s) => allowedScopes.has(s)) ? reqScopes.join(' ') : null);
          if (!scope) return sendJson(res, 400, { error: 'invalid_scope' });
          const includeId = scope.split(' ').includes('openid');
          const { accessToken, idToken, expiresIn } = await issueJwtPair(pool, ks, check.user, jwtIssuer, client.ClientId, scope, null, ttlMinutes, includeId, null);
          let rawRt = null;
          if (allowedGrants.includes('refresh_token')) {
            rawRt = newOpaque();
            await pool.query(
              `INSERT INTO ${SCHEMA}."RefreshTokens" ("Id", "Token", "TokenPrefix", "UserId", "ClientId", "Scope", "FamilyId", "SessionId", "CreatedAt", "ExpiresAt", "Revoked")
               VALUES ($1, $2, $3, $4, $5, $6, $7, NULL, now(), $8, false)`,
              [crypto.randomUUID(), sha256HexLower(rawRt), rawRt.slice(0, 8), check.user.Id, client.ClientId, scope, crypto.randomUUID(), new Date(Date.now() + REFRESH_DAYS * 86400_000)]
            );
          }
          return sendJson(res, 200, { access_token: accessToken, id_token: idToken, refresh_token: rawRt, token_type: 'Bearer', expires_in: expiresIn, scope });
        }

        if (grant === 'refresh_token') {
          const rawRt = String(f.refresh_token || '');
          if (!rawRt) return sendJson(res, 400, { error: 'invalid_grant' });
          const rtHash = sha256HexLower(rawRt);
          const { rows: rtRows } = await pool.query(`SELECT * FROM ${SCHEMA}."RefreshTokens" WHERE "Token" = $1 LIMIT 1`, [rtHash]);
          const row = rtRows[0];
          if (!row) return sendJson(res, 400, { error: 'invalid_grant' });
          if (row.Revoked) {
            await pool.query(
              `UPDATE ${SCHEMA}."RefreshTokens" SET "Revoked" = true, "RevokedAt" = now(), "RevokedReason" = 'ReuseDetected' WHERE "FamilyId" = $1 AND "Revoked" = false`,
              [row.FamilyId]
            );
            if (row.SessionId) await revokeSessionAndTokens(pool, row.SessionId, 'RefreshTokenReuseDetected');
            await writeAudit(pool, { userId: row.UserId, action: 'REFRESH_TOKEN_REUSE_DETECTED', targetType: 'RefreshToken', targetId: String(row.Id), severity: 'CRITICAL', detail: `Reuse detected (Family ${row.FamilyId}).` });
            return sendJson(res, 400, { error: 'invalid_grant' });
          }
          if (new Date(row.ExpiresAt).getTime() < Date.now() || row.ClientId !== client.ClientId) {
            return sendJson(res, 400, { error: 'invalid_grant' });
          }
          await pool.query(`UPDATE ${SCHEMA}."RefreshTokens" SET "Revoked" = true, "RevokedAt" = now(), "RevokedReason" = 'Rotated' WHERE "Id" = $1`, [row.Id]);
          if (row.SessionId) {
            const { rows: sRows } = await pool.query(`SELECT "IsActive", "ExpiresAt" FROM ${SCHEMA}."UserSessions" WHERE "Id" = $1 LIMIT 1`, [row.SessionId]);
            const s = sRows[0];
            if (s && (!s.IsActive || new Date(s.ExpiresAt).getTime() < Date.now())) {
              await pool.query(`UPDATE ${SCHEMA}."RefreshTokens" SET "RevokedReason" = 'SessionRevoked' WHERE "Id" = $1`, [row.Id]);
              return sendJson(res, 400, { error: 'invalid_grant' });
            }
            if (s) await pool.query(`UPDATE ${SCHEMA}."UserSessions" SET "LastActivityAt" = now() WHERE "Id" = $1`, [row.SessionId]);
          }
          const { rows: uRows } = await pool.query(`SELECT * FROM ${SCHEMA}."Users" WHERE "Id" = $1 AND "IsActive" = true LIMIT 1`, [row.UserId]);
          const user = uRows[0];
          if (!user || isPending(user)) return sendJson(res, 400, { error: 'invalid_grant' });
          const includeId = String(row.Scope || '').split(' ').includes('openid');
          const { accessToken, idToken, expiresIn } = await issueJwtPair(pool, ks, user, jwtIssuer, client.ClientId, row.Scope, row.SessionId, ttlMinutes, includeId, null);
          let nextRt = null;
          if (allowedGrants.includes('refresh_token')) {
            nextRt = newOpaque();
            await pool.query(
              `INSERT INTO ${SCHEMA}."RefreshTokens" ("Id", "Token", "TokenPrefix", "UserId", "ClientId", "Scope", "FamilyId", "SessionId", "CreatedAt", "ExpiresAt", "Revoked")
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8, now(), $9, false)`,
              [crypto.randomUUID(), sha256HexLower(nextRt), nextRt.slice(0, 8), user.Id, client.ClientId, row.Scope, row.FamilyId || crypto.randomUUID(), row.SessionId, new Date(Date.now() + REFRESH_DAYS * 86400_000)]
            );
          }
          return sendJson(res, 200, { access_token: accessToken, id_token: idToken, refresh_token: nextRt, token_type: 'Bearer', expires_in: expiresIn, scope: row.Scope });
        }

        if (grant === 'authorization_code') {
          const rawCode = String(f.code || '');
          if (!rawCode) return sendJson(res, 400, { error: 'invalid_grant' });
          const codeHash = sha256HexLower(rawCode);
          const { rows: acRows } = await pool.query(`SELECT * FROM ${SCHEMA}."AuthCodes" WHERE "Code" = $1 LIMIT 1`, [codeHash]);
          const ac = acRows[0];
          if (!ac) return sendJson(res, 400, { error: 'invalid_grant' });
          if (ac.Consumed) {
            if (ac.SessionId) await revokeSessionAndTokens(pool, ac.SessionId, 'AuthCodeReuseDetected');
            return sendJson(res, 400, { error: 'invalid_grant' });
          }
          if (new Date(ac.ExpiresAt).getTime() < Date.now() || ac.ClientId !== client.ClientId || ac.RedirectUri !== String(f.redirect_uri || '')) {
            return sendJson(res, 400, { error: 'invalid_grant' });
          }
          if (client.RequirePkce || ac.CodeChallenge) {
            const verifier = String(f.code_verifier || '');
            if (!ac.CodeChallenge || !verifier || ac.CodeChallengeMethod !== 'S256') return sendJson(res, 400, { error: 'invalid_grant' });
            const computed = base64Url(crypto.createHash('sha256').update(verifier, 'ascii').digest());
            if (computed.length !== ac.CodeChallenge.length || !crypto.timingSafeEqual(Buffer.from(computed, 'ascii'), Buffer.from(ac.CodeChallenge, 'ascii'))) {
              return sendJson(res, 400, { error: 'invalid_grant' });
            }
          }
          await pool.query(`UPDATE ${SCHEMA}."AuthCodes" SET "Consumed" = true WHERE "Id" = $1`, [ac.Id]);
          const { rows: uRows } = await pool.query(`SELECT * FROM ${SCHEMA}."Users" WHERE "Id" = $1 AND "IsActive" = true LIMIT 1`, [ac.UserId]);
          const user = uRows[0];
          if (!user || isPending(user)) return sendJson(res, 400, { error: 'invalid_grant' });
          if (ac.SessionId) {
            const { rows: sRows } = await pool.query(`SELECT "IsActive" FROM ${SCHEMA}."UserSessions" WHERE "Id" = $1 LIMIT 1`, [ac.SessionId]);
            if (sRows[0] && !sRows[0].IsActive) return sendJson(res, 400, { error: 'invalid_grant' });
          }
          const includeId = String(ac.Scope || '').split(' ').includes('openid');
          const { accessToken, idToken, expiresIn } = await issueJwtPair(pool, ks, user, jwtIssuer, client.ClientId, ac.Scope, ac.SessionId, ttlMinutes, includeId, ac.Nonce);
          let nextRt = null;
          if (allowedGrants.includes('refresh_token')) {
            nextRt = newOpaque();
            await pool.query(
              `INSERT INTO ${SCHEMA}."RefreshTokens" ("Id", "Token", "TokenPrefix", "UserId", "ClientId", "Scope", "FamilyId", "SessionId", "CreatedAt", "ExpiresAt", "Revoked")
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8, now(), $9, false)`,
              [crypto.randomUUID(), sha256HexLower(nextRt), nextRt.slice(0, 8), user.Id, client.ClientId, ac.Scope, crypto.randomUUID(), ac.SessionId, new Date(Date.now() + REFRESH_DAYS * 86400_000)]
            );
          }
          return sendJson(res, 200, { access_token: accessToken, id_token: idToken, refresh_token: nextRt, token_type: 'Bearer', expires_in: expiresIn, scope: ac.Scope });
        }

        return sendJson(res, 400, { error: 'unsupported_grant_type' });
      }

      // 7. Portal Apps + Notifications (Upstash Redis L1 + Neon PG, no Render wake needed on Portal load!)
      if (route === 'portal-apps' || pathname === '/api/v1/portal/apps') {
        const scopeFilter = String(query.scope || '').trim().toLowerCase();
        const cacheKey = `sso:portal:apps:${scopeFilter || 'all'}`;
        if (redis.enabled) {
          const hit = await redis.getJson(cacheKey);
          if (Array.isArray(hit)) return sendJson(res, 200, hit, { 'X-VinaCore-Cache': 'UPSTASH-HIT' });
        }
        const { rows } = await pool.query(
          `SELECT * FROM ${SCHEMA}."EcosystemApps" WHERE "IsActive" = true ORDER BY "SortOrder" ASC, "Name" ASC`
        );
        const filtered = rows.filter((a) => {
          if (!scopeFilter) return true;
          const ps = String(a.PortalScope || 'Internal').toLowerCase();
          return scopeFilter === 'customer' ? ps === 'customer' || ps === 'both' : ps === 'internal' || ps === 'both';
        });
        const mapped = filtered.map((a) => {
          const vercelUrl = buildVercelAppUrl(a.Slug, a.Url);
          const renderUrl = String(a.Url || '').replace(/\/+$/, '');
          const useRender = String(a.LastHealthStatus || '') === 'FallbackRender';
          return {
            id: a.Id,
            slug: a.Slug,
            name: a.Name,
            cat: a.Cat,
            catLabel: a.CatLabel,
            url: useRender && renderUrl ? renderUrl : vercelUrl,
            vercelUrl,
            renderUrl,
            preferredHost: useRender && renderUrl ? 'render' : 'vercel',
            healthPath: a.HealthPath,
            description: a.Description,
            portalScope: a.PortalScope,
            lastHealthStatus: a.LastHealthStatus,
            lastLatencyMs: a.LastLatencyMs,
            lastCheckedAt: a.LastCheckedAt,
          };
        });
        if (redis.enabled) await redis.setJson(cacheKey, mapped, 120);
        return sendJson(res, 200, mapped, { 'X-VinaCore-Cache': 'MISS' });
      }

      if (route === 'notifications-feed' || pathname === '/api/v1/notifications/feed') {
        const targetApp = String(query.app || '').trim().toLowerCase();
        const { rows } = await pool.query(
          `SELECT "Id", "Title", "Body", "Level", "Href", "TargetApps", "CreatedAtUtc"
           FROM ${SCHEMA}."SystemNotifications"
           WHERE "IsActive" = true AND ("ExpiresAtUtc" IS NULL OR "ExpiresAtUtc" > now())
           ORDER BY "CreatedAtUtc" DESC LIMIT 20`
        );
        const items = rows
          .filter((n) => {
            const ta = String(n.TargetApps || '*').trim();
            if (!targetApp || ta === '*' || !ta) return true;
            return ta.split(',').map((s) => s.trim().toLowerCase()).includes(targetApp);
          })
          .slice(0, 8)
          .map((n) => ({
            id: n.Id,
            title: n.Title,
            desc: n.Body,
            level: n.Level || 'info',
            href: n.Href || '/portal',
            time: n.CreatedAtUtc,
          }));
        return sendJson(res, 200, { ok: true, items });
      }

      return proxyFallbackToRender(req, res);
    } catch (err) {
      return sendJson(res, 500, { error: 'SSO Serverless Error', detail: String(err?.message || err) });
    }
  };
}

export default createHandler();
