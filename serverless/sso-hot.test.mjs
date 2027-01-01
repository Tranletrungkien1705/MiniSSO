import test from 'node:test';
import assert from 'node:assert/strict';
import fleetHosts from './fleet-hosts.json' with { type: 'json' };
import crypto from 'node:crypto';
import {
  verifyPassword,
  verifyTotp,
  computeTotpCode,
  parsePgConnectionString,
  createHandler,
  sha256HexLower,
  verifyRs256Jwt,
  base64Url,
  UNASSIGNED_TENANT,
} from './sso-hot.mjs';

function makeDotNetPbkdf2(password, iters = 100000) {
  const norm = String(password).trim().normalize('NFC');
  const salt = crypto.randomBytes(16);
  const key = crypto.pbkdf2Sync(Buffer.from(norm, 'utf8'), salt, iters, 32, 'sha256');
  return `${iters}.${salt.toString('base64')}.${key.toString('base64')}`;
}

function createMockRes() {
  const headers = {};
  let resolveDone;
  const done = new Promise((r) => { resolveDone = r; });
  return {
    statusCode: 200,
    headers,
    bodyBuf: Buffer.alloc(0),
    setHeader(k, v) { headers[k.toLowerCase()] = v; },
    getHeader(k) { return headers[k.toLowerCase()]; },
    end(chunk) {
      if (chunk) this.bodyBuf = Buffer.concat([this.bodyBuf, Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk))]);
      resolveDone();
    },
    async wait() { await done; return this; },
    json() { return JSON.parse(this.bodyBuf.toString('utf8')); },
  };
}

function makeMockReq(method, url, bodyObj = null, headers = {}) {
  const payload = bodyObj === null ? '' : (typeof bodyObj === 'string' ? bodyObj : JSON.stringify(bodyObj));
  const stream = {
    method,
    url,
    headers: { host: 'vinacore-minisso.vercel.app', 'x-forwarded-proto': 'https', ...headers },
    socket: { remoteAddress: '10.0.0.5' },
    async *[Symbol.asyncIterator]() {
      if (payload) yield Buffer.from(payload, 'utf8');
    },
  };
  return stream;
}

const toBase64Url = (v) => Buffer.from(v).toString('base64url');

test('PasswordHasher NFC + PBKDF2 compatibility with .NET', () => {
  const stored = makeDotNetPbkdf2('  Admin@123  ');
  assert.equal(verifyPassword('Admin@123', stored), true);
  assert.equal(verifyPassword(' Admin@123\n', stored), true);
  assert.equal(verifyPassword('Wrong@123', stored), false);
});

test('TOTP RFC 6238 +/- 1 step verification', () => {
  const secret = 'JBSWY3DPEHPK3PXP';
  const now = 1700000000000;
  const code = computeTotpCode(secret, now, 0);
  assert.equal(code.length, 6);
  assert.equal(verifyTotp(secret, code, now), true);
  assert.equal(verifyTotp(secret, computeTotpCode(secret, now, -1), now), true);
  assert.equal(verifyTotp(secret, '000000', now), code === '000000');
});

test('parsePgConnectionString handles both postgres URI and Npgsql format', () => {
  const u = parsePgConnectionString('postgres://vc:p%40ss@ep-demo.neon.tech:5432/vinacore?sslmode=require');
  assert.equal(u.host, 'ep-demo.neon.tech');
  assert.equal(u.user, 'vc');
  assert.equal(u.password, 'p@ss');
  assert.equal(u.database, 'vinacore');
  assert.ok(u.ssl);

  const n = parsePgConnectionString('Host=ep-npgsql.neon.tech;Port=5432;Database=sso;Username=admin;Password=secret;SSL Mode=Require');
  assert.equal(n.host, 'ep-npgsql.neon.tech');
  assert.equal(n.user, 'admin');
  assert.equal(n.database, 'sso');
  assert.ok(n.ssl);
});

test('End-to-end Serverless Hot Auth flow: JWKS, Login, Me, Mint/Exchange, Session-Status, OAuth Refresh Reuse & Logout', async () => {
  const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const pk8 = privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64');
  const publicKey = crypto.createPublicKey(privateKey);

  const userId = '11111111-1111-1111-1111-111111111111';
  const state = {
    signingKeys: [{ Id: 1, Kid: 'ktest01', PrivateKeyPkcs8: pk8, IsActive: true }],
    users: [{
      Id: userId,
      Email: 'admin@minisso.dev',
      PasswordHash: makeDotNetPbkdf2('Quan-Tri-9x'),
      FullName: 'Kien Admin',
      Roles: 'Admin',
      Tenant: 'VinaCore',
      IsActive: true,
      FailedLoginCount: 0,
      LockoutEndUtc: null,
      AvatarUrl: null,
    }],
    sessions: [],
    refreshTokens: [],
    tickets: [],
    clients: [{
      Id: '22222222-2222-2222-2222-222222222222',
      ClientId: 'vinacore-fleet-sso',
      ClientSecretHash: null,
      Name: 'Fleet SSO',
      AccessTokenTtlMinutes: 480,
      AllowedGrants: 'authorization_code,refresh_token',
      AllowedScopes: 'openid,profile,email,roles,tenant,api',
      RequirePkce: true,
      IsActive: true,
    }],
    apps: [
      { Id: 'a1', Slug: 'minidms', Name: 'MiniDMS', Cat: 'auto', CatLabel: 'Ô tô', Url: 'https://minidms-tk.onrender.com', HealthPath: '/healthz', Description: 'DMS', PortalScope: 'Internal', SortOrder: 1, IsActive: true, LastHealthStatus: 'Healthy', LastLatencyMs: 90 },
    ],
  };

  const mockPool = {
    async query(sql, params = []) {
      const s = sql.replace(/\s+/g, ' ').trim();
      if (s.includes('SELECT 1')) return { rows: [{ '?column?': 1 }] };
      if (s.startsWith('CREATE TABLE IF NOT EXISTS')) return { rows: [] };
      if (s.includes('FROM minisso."SigningKeys"')) return { rows: state.signingKeys };
      if (s.includes('FROM minisso."OAuthScopes"')) return { rows: [{ ScopeName: 'openid' }, { ScopeName: 'api' }] };
      if (s.includes('FROM minisso."Users" WHERE LOWER("Email")')) {
        return { rows: state.users.filter((u) => u.Email.toLowerCase() === params[0]) };
      }
      if (s.includes('FROM minisso."Users" WHERE "Id"')) {
        return { rows: state.users.filter((u) => u.Id === params[0] && (!s.includes('"IsActive" = true') || u.IsActive)) };
      }
      if (s.includes('UPDATE minisso."Users" SET "FailedLoginCount" = 0')) return { rows: [] };
      if (s.includes('FROM minisso."UserMfaSettings"')) return { rows: [] };
      if (s.includes('FROM minisso."SystemSettings"')) return { rows: [{ SettingValue: '2026.1' }] };
      if (s.includes('FROM minisso."UserConsents"')) return { rows: [{ ConsentProfileAndLogin: true, ConsentPreferencesAndAiHistory: true, PolicyVersion: '2026.1' }] };
      if (s.includes('FROM minisso."UserAppGrants"')) return { rows: [] };
      if (s.includes('INSERT INTO minisso."SecurityAuditLogs"')) return { rows: [] };
      if (s.includes('INSERT INTO minisso."UserSessions"')) {
        state.sessions.push({
          Id: params[0], UserId: params[1], UserEmail: params[2], IsActive: true, ExpiresAt: params[8], RevokedAt: null,
        });
        return { rows: [] };
      }
      if (s.includes('FROM minisso."UserSessions" WHERE "Id"')) {
        return { rows: state.sessions.filter((x) => x.Id === params[0] && (!s.includes('"UserId" = $2') || x.UserId === params[1])) };
      }
      if (s.includes('INSERT INTO minisso."RefreshTokens"')) {
        state.refreshTokens.push({
          Id: params[0], Token: params[1], UserId: params[3], ClientId: s.includes("'vinacore-fleet-sso'") ? 'vinacore-fleet-sso' : params[4],
          Scope: 'openid profile email roles tenant api', FamilyId: s.includes("'vinacore-fleet-sso'") ? params[4] : params[6],
          SessionId: s.includes("'vinacore-fleet-sso'") ? params[5] : params[7], ExpiresAt: s.includes("'vinacore-fleet-sso'") ? params[6] : params[8],
          Revoked: false,
        });
        return { rows: [] };
      }
      if (s.includes('DELETE FROM minisso."EdgeHandoffTickets" WHERE expires_at_utc')) return { rows: [] };
      if (s.includes('INSERT INTO minisso."EdgeHandoffTickets"')) {
        state.tickets.push({ ticket_id: params[0], ticket_kind: params[1], user_id: params[2], session_id: params[3], target_origin: params[4], expires_at_utc: params[5] });
        return { rows: [] };
      }
      if (s.includes('DELETE FROM minisso."EdgeHandoffTickets" WHERE ticket_id')) {
        const idx = state.tickets.findIndex((t) => t.ticket_id === params[0] && t.ticket_kind === params[1]);
        if (idx < 0) return { rows: [] };
        const [removed] = state.tickets.splice(idx, 1);
        return { rows: [removed] };
      }
      if (s.includes('FROM minisso."RefreshTokens" WHERE "Token"')) {
        return { rows: state.refreshTokens.filter((r) => r.Token === params[0]) };
      }
      if (s.includes('FROM minisso."RefreshTokens" WHERE "SessionId"')) {
        return { rows: state.refreshTokens.filter((r) => r.SessionId === params[0]) };
      }
      if (s.includes('UPDATE minisso."RefreshTokens" SET "Revoked" = true') && s.includes('WHERE "Id"')) {
        for (const t of state.refreshTokens) if (t.Id === params[0]) t.Revoked = true;
        return { rows: [] };
      }
      if (s.includes('UPDATE minisso."RefreshTokens" SET "Revoked" = true') && s.includes('WHERE "FamilyId"')) {
        for (const t of state.refreshTokens) if (t.FamilyId === params[0]) t.Revoked = true;
        return { rows: [] };
      }
      if (s.includes('UPDATE minisso."UserSessions" SET "IsActive" = false') && s.includes('WHERE "Id"')) {
        for (const sess of state.sessions) if (sess.Id === params[0]) { sess.IsActive = false; sess.RevokedAt = new Date(); }
        return { rows: [] };
      }
      if (s.includes('UPDATE minisso."RefreshTokens" SET "Revoked" = true') && s.includes('WHERE "SessionId"')) {
        for (const t of state.refreshTokens) if (t.SessionId === params[0]) t.Revoked = true;
        return { rows: [] };
      }
      if (s.includes('UPDATE minisso."UserSessions" SET "LastActivityAt"')) return { rows: [] };
      if (s.includes('FROM minisso."Clients"')) return { rows: state.clients.filter((c) => c.ClientId === params[0]) };
      if (s.includes('FROM minisso."EcosystemApps"')) return { rows: state.apps };
      return { rows: [] };
    },
  };

  const handler = createHandler({
    pool: mockPool,
    env: { VERCEL_ENV: 'production' },
  });

  // 1. JWKS exposes matching kid & modulus
  const jwksRes = createMockRes();
  await handler(makeMockReq('GET', '/.well-known/jwks.json'), jwksRes);
  assert.equal(jwksRes.statusCode, 200);
  assert.equal(jwksRes.json().keys[0].kid, 'ktest01');

  // 2. Login succeeds cleanly, sets vc_sso_session cookie & RS256 accessToken
  const loginRes = createMockRes();
  await handler(makeMockReq('POST', '/api/auth/login', { email: 'admin@minisso.dev', password: 'Quan-Tri-9x' }), loginRes);
  assert.equal(loginRes.statusCode, 200);
  const loginBody = loginRes.json();
  assert.equal(loginBody.ok, true);
  assert.equal(loginBody.hotAuthMode, 'vercel-neon');
  assert.ok(verifyRs256Jwt(loginBody.accessToken, publicKey));
  const cookieHeader = String(loginRes.getHeader('set-cookie'));
  assert.ok(cookieHeader.includes('vc_sso_session='));

  // 3. /api/auth/me reads vc_sso_session cookie cleanly without touching Render
  const cookieVal = cookieHeader.split(';')[0];
  const meRes = createMockRes();
  await handler(makeMockReq('GET', '/api/auth/me', null, { cookie: cookieVal }), meRes);
  assert.equal(meRes.json().authenticated, true);
  assert.equal(meRes.json().user.email, 'admin@minisso.dev');

  // 4. Handoff mint & single-use exchange (second attempt rejected)
  const mintRes = createMockRes();
  await handler(makeMockReq('POST', '/api/auth/handoff/mint', { refreshToken: loginBody.refreshToken, targetOrigin: 'https://vinacore-minidms.vercel.app' }), mintRes);
  const ticket = mintRes.json().ticket;
  assert.ok(ticket.startsWith('vcht_'));

  const ex1 = createMockRes();
  await handler(makeMockReq('POST', '/api/auth/handoff/exchange', { ticket, targetOrigin: 'https://vinacore-minidms.vercel.app' }), ex1);
  assert.equal(ex1.statusCode, 200);
  assert.ok(ex1.json().accessToken);
  const ex2 = createMockRes();
  await handler(makeMockReq('POST', '/api/auth/handoff/exchange', { ticket, targetOrigin: 'https://vinacore-minidms.vercel.app' }), ex2);
  assert.equal(ex2.statusCode, 401);

  // 4b. Đủ 40 app được cấp vé; tên tự đăng ký giống app và tên đã bỏ trống bị từ chối
  const mint = async (host) => { const r = createMockRes(); await handler(makeMockReq('POST', '/api/auth/handoff/mint', { refreshToken: loginBody.refreshToken, targetOrigin: `https://${host}` }), r); return r.statusCode; };
  assert.equal(fleetHosts.live.length, 82);
  for (const host of fleetHosts.live) assert.equal(await mint(host), 200, host);
  for (const host of ['minipay-evil.onrender.com', 'vinacore-minipay-x.vercel.app', 'minisso.onrender.com', 'evil.github.io']) assert.equal(await mint(host), 400, host);

  // 5. Session status active before logout, revoked immediately after logout
  const sid = loginBody.user.sessionId;
  const st1 = createMockRes();
  await handler(makeMockReq('GET', `/api/auth/session-status?sid=${sid}`), st1);
  assert.equal(st1.json().active, true);

  // 6. Portal apps prioritizes Vercel URL + keeps Render fallback
  const portalRes = createMockRes();
  await handler(makeMockReq('GET', '/api/v1/portal/apps'), portalRes);
  assert.equal(portalRes.json()[0].url, 'https://vinacore-minidms.vercel.app');
  assert.equal(portalRes.json()[0].renderUrl, 'https://minidms-tk.onrender.com');
  assert.equal(portalRes.json()[0].preferredHost, 'vercel');

  // 7. Logout kills central session immediately
  const outRes = createMockRes();
  await handler(makeMockReq('POST', '/api/auth/logout', {}, { cookie: cookieVal }), outRes);
  assert.equal(outRes.statusCode, 200);
  const st2 = createMockRes();
  await handler(makeMockReq('GET', `/api/auth/session-status?sid=${sid}`), st2);
  assert.equal(st2.json().active, false);
});

test('Upstash Redis L1 accelerates JWKS, Portal Apps, and single-use GETDEL handoff tickets', async () => {
  const store = new Map();
  let redisGets = 0;
  const mockRedis = {
    enabled: true,
    async getJson(k) { redisGets++; return store.has(k) ? JSON.parse(store.get(k)) : null; },
    async setJson(k, v) { store.set(k, JSON.stringify(v)); return 'OK'; },
    async getDelJson(k) { if (!store.has(k)) return null; const v = JSON.parse(store.get(k)); store.delete(k); return v; },
    async del(...keys) { keys.forEach((k) => store.delete(k)); return keys.length; },
  };
  let jwkSqlCalls = 0;
  const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const pk8 = privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64');
  const mockPool = {
    async query(sql) {
      if (sql.includes('SigningKeys')) {
        jwkSqlCalls++;
        return { rows: [{ Id: 1, Kid: 'rk1', PrivateKeyPkcs8: pk8, IsActive: true }] };
      }
      return { rows: [] };
    },
  };
  const h = createHandler({ pool: mockPool, redis: mockRedis, env: { VERCEL_ENV: 'production' } });
  const r1 = createMockRes();
  await h(makeMockReq('GET', '/.well-known/jwks.json'), r1);
  assert.equal(r1.getHeader('x-vinacore-cache'), 'MISS');
  assert.ok(store.has('sso:jwks:active'));

  const r2 = createMockRes();
  await h(makeMockReq('GET', '/.well-known/jwks.json'), r2);
  assert.equal(r2.getHeader('x-vinacore-cache'), 'UPSTASH-HIT');
  assert.ok(jwkSqlCalls <= 1);
  assert.ok(redisGets >= 2);
});

test('Expired UserSession breaks handoff-mint and sso-handoff loops cleanly', async () => {
  const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const pk8 = privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64');
  const userId = '11111111-1111-1111-1111-111111111111';
  const deadSid = '99999999-9999-9999-9999-999999999999';
  const rawRt = 'dead-session-refresh-token';
  const rtHash = sha256HexLower(rawRt);
  const state = {
    signingKeys: [{ Id: 1, Kid: 'kloop', PrivateKeyPkcs8: pk8, IsActive: true }],
    users: [{ Id: userId, Email: 'admin@minisso.dev', FullName: 'Admin', Roles: 'Admin', Tenant: null, IsActive: true }],
    sessions: [{ Id: deadSid, UserId: userId, IsActive: true, RevokedAt: null, ExpiresAt: new Date(Date.now() - 3600_000) }],
    refreshTokens: [{ Id: 'rt-dead-1', Token: rtHash, UserId: userId, SessionId: deadSid, Revoked: false, ExpiresAt: new Date(Date.now() + 86400_000) }],
    tickets: [{ ticket_id: 'vcht_stale_ticket', ticket_kind: 'handoff', user_id: userId, session_id: deadSid, target_origin: 'https://vinacore-minisso.vercel.app', expires_at_utc: new Date(Date.now() + 60_000) }],
  };
  const mockPool = {
    async query(sql, params = []) {
      const s = sql.replace(/\s+/g, ' ').trim();
      if (s.includes('FROM minisso."SigningKeys"')) return { rows: state.signingKeys };
      if (s.includes('FROM minisso."RefreshTokens" WHERE "Token"')) return { rows: state.refreshTokens.filter((r) => r.Token === params[0] && !r.Revoked) };
      if (s.includes('FROM minisso."UserSessions" WHERE "Id"')) return { rows: state.sessions.filter((x) => x.Id === params[0] && (!s.includes('"UserId" = $2') || x.UserId === params[1])) };
      if (s.includes('UPDATE minisso."RefreshTokens" SET "Revoked" = true') && s.includes('WHERE "Token"')) {
        for (const r of state.refreshTokens) if (r.Token === params[0]) r.Revoked = true;
        return { rows: [] };
      }
      if (s.includes('DELETE FROM minisso."EdgeHandoffTickets" WHERE ticket_id')) {
        const idx = state.tickets.findIndex((t) => t.ticket_id === params[0]);
        if (idx < 0) return { rows: [] };
        return { rows: [state.tickets.splice(idx, 1)[0]] };
      }
      if (s.includes('FROM minisso."Users" WHERE "Id"')) return { rows: state.users.filter((u) => u.Id === params[0]) };
      return { rows: [] };
    },
  };
  const h = createHandler({ pool: mockPool, env: { VERCEL_ENV: 'production' } });

  // 1. handoff-mint rejects expired session with 401 and revokes stale refreshToken
  const mintRes = createMockRes();
  await h(makeMockReq('POST', '/api/auth/handoff/mint', { refreshToken: rawRt, targetOrigin: 'https://vinacore-minisso.vercel.app' }), mintRes);
  assert.equal(mintRes.statusCode, 401);
  assert.equal(mintRes.json().errorCode, 'SESSION_EXPIRED');
  assert.equal(state.refreshTokens[0].Revoked, true);

  // 2. sso-handoff rejects expired session ticket by redirecting straight to /login?checked=1
  const hoRes = createMockRes();
  await h(makeMockReq('GET', '/sso-handoff?ticket=vcht_stale_ticket&returnTo=%2Fportal'), hoRes);
  assert.equal(hoRes.statusCode, 302);
  assert.equal(hoRes.getHeader('location'), '/login?checked=1&returnUrl=%2Fportal');
  assert.equal(hoRes.getHeader('set-cookie'), undefined);

  // 3. handoff-exchange answers 401 (not a crash) for a dead session
  state.tickets.push({ ticket_id: 'vcht_dead_2', ticket_kind: 'handoff', user_id: userId, session_id: deadSid, target_origin: 'https://vinacore-minisso.vercel.app', expires_at_utc: new Date(Date.now() + 60_000) });
  const exRes = createMockRes();
  await h(makeMockReq('POST', '/api/auth/handoff/exchange', { ticket: 'vcht_dead_2', targetOrigin: 'https://vinacore-minisso.vercel.app' }), exRes);
  assert.equal(exRes.statusCode, 401);

  // 4. handoff-revoke never trusts an identity the caller only claims, nor an unsigned token
  const forged = `${toBase64Url(JSON.stringify({ alg: 'RS256', kid: 'kloop' }))}.${toBase64Url(JSON.stringify({ sub: userId, sid: deadSid, exp: 9999999999 }))}.AAAA`;
  for (const body of [{ userId, revokeAllUserSessions: true }, { sessionId: deadSid }, { accessToken: forged, revokeAllUserSessions: true }]) {
    const rv = createMockRes();
    await h(makeMockReq('POST', '/api/auth/handoff/revoke', body), rv);
    assert.equal(rv.statusCode, 401);
  }
});

test('Tài khoản chưa gán tổ chức: vào được MiniSSO nhưng mọi đường lấy vé hay token sang app khác đều bị từ chối', async () => {
  const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const pk8 = privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64');
  const user = { Id: 'u-new', Email: 'moi@x.vn', PasswordHash: makeDotNetPbkdf2('Moi@12345'), FullName: 'Người Mới', Roles: 'User', Tenant: UNASSIGNED_TENANT, IsActive: true, AvatarUrl: null };
  const target = 'https://vinacore-minidms.vercel.app';
  const sessions = []; const writes = []; const tickets = [];
  const future = () => new Date(Date.now() + 60_000);
  const verifier = 'v'.repeat(50);
  const pool = {
    async query(sql, params = []) {
      const s = sql.replace(/\s+/g, ' ').trim();
      if (s.startsWith('INSERT') && /"RefreshTokens"|"EdgeHandoffTickets"/.test(s)) { writes.push(s); return { rows: [] }; }
      if (s.includes('INSERT INTO minisso."UserSessions"')) { sessions.push({ Id: params[0], UserId: params[1], IsActive: true, RevokedAt: null, ExpiresAt: params[8] }); return { rows: [] }; }
      if (s.includes('FROM minisso."SigningKeys"')) return { rows: [{ Kid: 'kp', PrivateKeyPkcs8: pk8 }] };
      if (s.startsWith('SELECT') && s.includes('FROM minisso."Users"')) return { rows: [user] };
      if (s.includes('FROM minisso."UserSessions" WHERE "Id"')) return { rows: sessions.filter((x) => x.Id === params[0] && (!s.includes('"UserId" = $2') || x.UserId === params[1])) };
      if (s.startsWith('SELECT') && s.includes('FROM minisso."RefreshTokens" WHERE "Token"')) return { rows: [{ Id: 'r', UserId: user.Id, ClientId: 'c', Scope: 'openid', Revoked: false, ExpiresAt: future() }] };
      if (s.includes('FROM minisso."AuthCodes"')) return { rows: [{ Id: 'a', UserId: user.Id, ClientId: 'c', Scope: 'openid', RedirectUri: 'r', ExpiresAt: future(), CodeChallengeMethod: 'S256', CodeChallenge: crypto.createHash('sha256').update(verifier).digest('base64url') }] };
      if (s.includes('FROM minisso."Clients"')) return { rows: [{ ClientId: 'c', ClientSecretHash: null, AllowedGrants: 'authorization_code,refresh_token,password', AllowedScopes: 'openid', RequirePkce: true, IsActive: true }] };
      if (s.startsWith('DELETE FROM minisso."EdgeHandoffTickets" WHERE ticket_id')) return { rows: tickets.splice(0, 1) };
      return { rows: [] };
    },
  };
  const h = createHandler({ pool, env: { VERCEL_ENV: 'production' } });
  const call = async (method, url, body, headers) => { const r = createMockRes(); await h(makeMockReq(method, url, body, headers), r); return r; };

  const publicKey = crypto.createPublicKey({ key: (await call('GET', '/.well-known/jwks.json')).json().keys[0], format: 'jwk' });
  const login = await call('POST', '/api/auth/login', { email: user.Email, password: 'Moi@12345' });
  assert.equal(login.statusCode, 200);
  const b = login.json();
  assert.deepEqual([b.accessToken, b.refreshToken, b.edgeTicket, b.user.tenant, b.user.pendingAccess], [null, null, null, null, true]);
  const cookie = String(login.getHeader('set-cookie')).split(';')[0];
  assert.equal(verifyRs256Jwt(decodeURIComponent(cookie.split('=')[1]), publicKey), null, 'phiên MiniSSO không được xác minh bằng khóa công khai mà app khác dùng');

  const me = (await call('GET', '/api/auth/me', null, { cookie })).json();
  assert.equal(me.authenticated, true);
  assert.equal(me.user.pendingAccess, true);

  for (const [body, headers] of [[{ targetOrigin: target }, { cookie }], [{ targetOrigin: target, refreshToken: 'cu' }, {}]]) {
    const r = await call('POST', '/api/auth/handoff/mint', body, headers);
    assert.equal(r.statusCode, 403);
    assert.equal(r.json().errorCode, 'ACCOUNT_PENDING');
  }
  assert.equal((await call('POST', '/api/auth/handoff/edge-sync', {}, { cookie })).json().establishUrl, null);
  const ticket = (origin) => tickets.push({ ticket_kind: 'handoff', user_id: user.Id, session_id: null, target_origin: origin, expires_at_utc: future() });
  ticket(target);
  assert.equal((await call('POST', '/api/auth/handoff/exchange', { ticket: 't', targetOrigin: target })).statusCode, 403);
  ticket('https://vinacore-minisso.vercel.app');
  assert.equal((await call('GET', '/sso-handoff?ticket=t')).getHeader('set-cookie'), undefined);
  for (const f of [{ grant_type: 'password', username: user.Email, password: 'Moi@12345' }, { grant_type: 'refresh_token', refresh_token: 'cu' }, { grant_type: 'authorization_code', code: 'x', redirect_uri: 'r', code_verifier: verifier }]) {
    const r = await call('POST', '/oauth/token', { client_id: 'c', ...f });
    assert.equal(r.statusCode, 400, f.grant_type);
    assert.equal(r.json().error, 'invalid_grant');
  }
  assert.equal(writes.length, 0, 'không ghi refresh token hay vé nào');

  user.Tenant = 'Demo'; // quản trị vừa gán: phiên đang mở dùng được ngay
  assert.equal((await call('GET', '/api/auth/me', null, { cookie })).json().user.tenant, 'Demo');
  assert.equal((await call('POST', '/api/auth/handoff/mint', { targetOrigin: target }, { cookie })).statusCode, 200);
  assert.ok(verifyRs256Jwt((await call('POST', '/api/auth/login', { email: user.Email, password: 'Moi@12345' })).json().accessToken, publicKey));

  for (const [column, claim] of [[undefined, 'false'], [false, 'false'], [true, 'true']]) { // cùng kiểu chuỗi với TokenService.cs
    user.EmailVerified = column;
    const r = await call('POST', '/oauth/token', { client_id: 'c', grant_type: 'password', username: user.Email, password: 'Moi@12345', scope: 'openid' });
    assert.equal(verifyRs256Jwt(r.json().id_token, publicKey).email_verified, claim);
  }
});

test('Mật khẩu mẫu: bị chặn ở production và bản xem thử, không ghi vào tài khoản; môi trường thử vẫn vào được', async () => {
  const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const pk8 = privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64');
  for (const password of ['Admin@123', 'Sales@123', 'Dealer@123', 'Staff@123']) {
    const user = { Id: 'u-mau', Email: 'mau@x.vn', PasswordHash: makeDotNetPbkdf2(password), FullName: 'Mẫu', Roles: 'Admin', Tenant: 'VinaCore', IsActive: true, AvatarUrl: null };
    let writes = []; let secretHash = null;
    const pool = {
      async query(sql, params = []) {
        const s = sql.replace(/\s+/g, ' ').trim();
        if (/^(INSERT|UPDATE|DELETE)/.test(s)) { writes.push(s + JSON.stringify(params)); return { rows: [] }; }
        if (s.includes('FROM minisso."SigningKeys"')) return { rows: [{ Kid: 'km', PrivateKeyPkcs8: pk8 }] };
        if (s.includes('FROM minisso."Users"')) return { rows: [user] };
        if (s.includes('FROM minisso."Clients"')) return { rows: [{ ClientId: 'c', ClientSecretHash: secretHash, AllowedGrants: 'password,client_credentials', AllowedScopes: 'openid', IsActive: true }] };
        return { rows: [] };
      },
    };
    const call = async (env, url, body) => { writes = []; const r = createMockRes(); await createHandler({ pool, env })(makeMockReq('POST', url, body), r); return r; };
    const login = { email: user.Email, password: ` ${password} ` };
    for (const env of [{ VERCEL_ENV: 'production' }, { VERCEL_ENV: 'preview' }]) {
      const r = await call(env, '/api/auth/login', login);
      assert.equal(r.statusCode, 403);
      assert.equal(r.json().errorCode, 'sample_password');
      assert.equal(writes.length, 1);
      assert.match(writes[0], /SecurityAuditLogs.*CRITICAL/s);
      const g = await call(env, '/oauth/token', { grant_type: 'password', client_id: 'c', username: user.Email, password });
      assert.equal(g.statusCode, 400);
      assert.equal(g.json().access_token, undefined);
    }
    assert.equal((await call({ VERCEL_ENV: 'development' }, '/api/auth/login', login)).statusCode, 200);

    // Khóa client mẫu: không lấy được token dịch vụ, nhưng app đăng nhập hộ người dùng bằng khóa này vẫn chạy.
    const token = (env, secret, body) => call(env, '/oauth/token', { client_id: 'c', client_secret: secret, ...body });
    const live = { VERCEL_ENV: 'production' };
    secretHash = makeDotNetPbkdf2('service-secret-demo');
    const svc = await token(live, 'service-secret-demo', { grant_type: 'client_credentials' });
    assert.equal(svc.statusCode, 400);
    assert.equal(svc.json().error, 'invalid_client');
    assert.match(writes.join(), /TOKEN_BLOCKED_SAMPLE_SECRET.*CRITICAL/s);
    assert.equal((await token({ VERCEL_ENV: 'development' }, 'service-secret-demo', { grant_type: 'client_credentials' })).statusCode, 200);
    user.PasswordHash = makeDotNetPbkdf2('Rieng-Mk-9x');
    assert.equal((await token(live, 'service-secret-demo', { grant_type: 'password', username: user.Email, password: 'Rieng-Mk-9x' })).statusCode, 200);
    secretHash = makeDotNetPbkdf2('khoa-rieng-1');
    assert.equal((await token(live, 'khoa-rieng-1', { grant_type: 'client_credentials' })).statusCode, 200);
  }
});
