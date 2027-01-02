const base = '/api/v1'

async function req(url, opts = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    ...opts,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined
  })
  const text = await res.text()
  let data = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    data = { error: text }
  }
  if (!res.ok) {
    const err = new Error(data?.error || `Lỗi ${res.status}`)
    err.status = res.status
    err.errorCode = data?.errorCode
    throw err
  }
  // Ghi ở /api/v1/users nhưng màn đọc /api/rbac/users: bộ nhớ đệm chỉ xóa theo cùng đường dẫn nên phải xóa hết.
  if ((opts.method || 'GET') !== 'GET') window.__VINACORE_SMOOTH_RUNTIME__?.clearCache?.()
  return { data, cache: res.headers.get('X-Cache') }
}

function qs(params) {
  const sp = new URLSearchParams()
  Object.entries(params || {}).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') sp.set(k, String(v))
  })
  const s = sp.toString()
  return s ? `?${s}` : ''
}

export const authApi = {
  me: (options) => req('/api/auth/me', options),
  login: (b) => req('/api/auth/login', { method: 'POST', body: b }),
  mfaVerify: (b) => req('/api/auth/mfa-verify', { method: 'POST', body: b }),
  register: (b) => req('/api/auth/register', { method: 'POST', body: b }),
  logout: () => req('/api/auth/logout', { method: 'POST' }),
  edgeSync: (returnTo) => req('/api/auth/handoff/edge-sync', { method: 'POST', body: { returnTo } }),
  consentInfo: (params) => req(`/api/oauth/consent-info${qs(params)}`),
  submitConsent: (b) => req('/api/oauth/consent', { method: 'POST', body: b })
}

export const consentApi = {
  policy: () => req(`${base}/consent/policy`),
  me: () => req(`${base}/consent/me`),
  accept: (b) => req(`${base}/consent/accept`, { method: 'POST', body: b }),
  revoke: (b) => req(`${base}/consent/revoke`, { method: 'POST', body: b || {} }),
  exportData: () => req(`${base}/consent/export`),
  adminRecords: (params) => req(`${base}/consent/records${qs(params)}`)
}

export const identityApi = {
  mfaStatus: () => req(`${base}/identity/mfa/status`),
  mfaSetup: (b) => req(`${base}/identity/mfa/setup`, { method: 'POST', body: b || {} }),
  mfaVerifyEnable: (code) => req(`${base}/identity/mfa/verify-enable`, { method: 'POST', body: { code } }),
  mfaRegenerateCodes: () => req(`${base}/identity/mfa/recovery-codes/regenerate`, { method: 'POST' }),
  mfaDisable: (currentPassword) => req(`${base}/identity/mfa/disable`, { method: 'POST', body: { currentPassword } }),

  mySessions: (params) => req(`${base}/identity/my-sessions${qs(params)}`),
  revokeMySession: (id) => req(`${base}/identity/my-sessions/${id}/revoke`, { method: 'POST' }),
  revokeOtherSessions: () => req(`${base}/identity/my-sessions/revoke-others`, { method: 'POST' }),

  tokens: (params) => req(`${base}/identity/tokens${qs(params)}`),
  createToken: (b) => req(`${base}/identity/tokens`, { method: 'POST', body: b }),
  revokeToken: (id) => req(`${base}/identity/tokens/${id}/revoke`, { method: 'POST' }),
  deleteToken: (id) => req(`${base}/identity/tokens/${id}`, { method: 'DELETE' })
}

export const api = {
  dashboard: (opts = {}) => req(`${base}/dashboard`, { ...opts, method: 'GET', cache: 'no-store', redirect: 'error' }),

  users: (params) => req(`${base}/users${qs(params)}`),
  userDetail: (id) => req(`/api/rbac/users/${id}/detail`),
  createUser: (b) => req(`${base}/users`, { method: 'POST', body: b }),
  updateUser: (id, b) => req(`${base}/users/${id}`, { method: 'PUT', body: b }),
  deleteUser: (id) => req(`${base}/users/${id}`, { method: 'DELETE' }),
  toggleUser: (id) => req(`${base}/users/${id}/toggle`, { method: 'POST' }),
  resetUserPassword: (id, newPassword) => req(`${base}/users/${id}/reset-password`, { method: 'POST', body: { newPassword } }),
  unlockUser: (id) => req(`${base}/users/${id}/unlock`, { method: 'POST' }),
  disableUserMfa: (id) => req(`${base}/users/${id}/mfa/disable`, { method: 'POST' }),
  revokeUserToken: (id, tokenId) => req(`${base}/users/${id}/tokens/${tokenId}/revoke`, { method: 'POST' }),

  clients: (params) => req(`${base}/clients${qs(params)}`),
  clientDetail: (id) => req(`${base}/clients/${id}`),
  createClient: (b) => req(`${base}/clients`, { method: 'POST', body: b }),
  updateClient: (id, b) => req(`${base}/clients/${id}`, { method: 'PUT', body: b }),
  deleteClient: (id) => req(`${base}/clients/${id}`, { method: 'DELETE' }),
  toggleClient: (id) => req(`${base}/clients/${id}/toggle`, { method: 'POST' }),
  rotateClientSecret: (id) => req(`${base}/clients/${id}/rotate-secret`, { method: 'POST' }),

  tenants: (params) => req(`${base}/tenants${qs(params)}`),
  createTenant: (b) => req(`${base}/tenants`, { method: 'POST', body: b }),
  updateTenant: (id, b) => req(`${base}/tenants/${id}`, { method: 'PUT', body: b }),
  deleteTenant: (id) => req(`${base}/tenants/${id}`, { method: 'DELETE' }),

  scopes: (params) => req(`${base}/scopes${qs(params)}`),
  createScope: (b) => req(`${base}/scopes`, { method: 'POST', body: b }),
  updateScope: (id, b) => req(`${base}/scopes/${id}`, { method: 'PUT', body: b }),
  deleteScope: (id) => req(`${base}/scopes/${id}`, { method: 'DELETE' }),

  licenses: (params) => req(`${base}/licenses${qs(params)}`),
  licenseDetail: (id) => req(`${base}/licenses/${id}`),
  issueLicense: (b) => req(`${base}/licenses`, { method: 'POST', body: b }),
  updateLicense: (id, b) => req(`${base}/licenses/${id}`, { method: 'PUT', body: b }),
  renewLicense: (id, days) => req(`${base}/licenses/${id}/renew`, { method: 'POST', body: { days } }),
  revokeLicense: (id) => req(`${base}/licenses/${id}/revoke`, { method: 'POST' }),
  deleteLicense: (id) => req(`${base}/licenses/${id}`, { method: 'DELETE' }),
  licenseLogs: (params) => req(`${base}/license/logs${qs(params)}`),

  sessions: (params, opts = {}) => req(`${base}/sessions${qs(params)}`, { ...opts, method: 'GET', cache: 'no-store', redirect: 'error' }),
  revokeSession: (id) => req(`${base}/sessions/${id}/revoke`, { method: 'POST' }),
  revokeAllUserSessions: (userId) => req(`${base}/sessions/user/${userId}/revoke-all`, { method: 'POST' }),
  auditLogs: (params, opts = {}) => req(`${base}/audit-logs${qs(params)}`, { ...opts, method: 'GET', cache: 'no-store', redirect: 'error' }),

  orgChart: (params, opts = {}) => req(`${base}/org-units/chart${qs(params)}`, opts),
  orgUnits: (params, opts = {}) => req(`${base}/org-units${qs(params)}`, opts),
  createOrgUnit: (b) => req(`${base}/org-units`, { method: 'POST', body: b }),
  updateOrgUnit: (id, b) => req(`${base}/org-units/${id}`, { method: 'PUT', body: b }),
  dissolveOrgUnit: (id, b) => req(`${base}/org-units/${id}/dissolve`, { method: 'POST', body: b }),
  orgHistory: (id, opts = {}) => req(`${base}/org-units/${id}/history`, opts),
  scopedUsers: (params, opts = {}) => req(`/api/rbac/users${qs(params)}`, opts),
  networks: (opts = {}) => req('/api/org-chart/networks', opts),
  createNetwork: (b) => req('/api/org-chart/networks', { method: 'POST', body: b }),
  updateNetwork: (id, b) => req(`/api/org-chart/networks/${id}`, { method: 'PUT', body: b }),
  relationships: (params) => req(`/api/org-chart/relationships${qs(params)}`),
  createRelationship: (b) => req('/api/org-chart/relationships', { method: 'POST', body: b }),
  updateRelationship: (id, b) => req(`/api/org-chart/relationships/${id}`, { method: 'PUT', body: b }),
  deleteRelationship: (id) => req(`/api/org-chart/relationships/${id}`, { method: 'DELETE' }),
  orgDetail: (id) => req(`/api/org-chart/units/${id}/detail`),
  rbacMatrix: () => req('/api/rbac/matrix'),
  saveRbacMatrix: (grants) => req('/api/rbac/matrix', { method: 'POST', body: { grants } }),
  assignOrgUsers: (id, b) => req(`${base}/org-units/${id}/users`, { method: 'PUT', body: b }),

  oidc: (options) => req(`${base}/oidc-info`, options),

  portalApps: (scope) => req(`${base}/portal/apps${qs({ scope })}`),
  updatePortalApp: (id, b) => req(`${base}/portal/apps/${id}`, { method: 'PUT', body: b }),
  pingPortalApp: (id) => req(`${base}/portal/apps/${id}/ping`, { method: 'POST' }),

  i18nEntries: (params) => req(`${base}/i18n/entries${qs(params)}`),
  upsertI18nEntry: (b) => req(`${base}/i18n/entries`, { method: 'PUT', body: b }),
  deleteI18nEntry: (id) => req(`${base}/i18n/entries/${id}`, { method: 'DELETE' }),
  autoTranslateI18n: (lang) => req(`${base}/i18n/auto-translate/${encodeURIComponent(lang)}`, { method: 'POST' }),

  systemSettings: (params) => req(`${base}/system/settings${qs(params)}`),
  upsertSystemSetting: (b) => req(`${base}/system/settings`, { method: 'PUT', body: b }),

  systemNotifications: (all = true) => req(`${base}/system/notifications${qs({ all })}`),
  createSystemNotification: (b) => req(`${base}/system/notifications`, { method: 'POST', body: b }),
  updateSystemNotification: (id, b) => req(`${base}/system/notifications/${id}`, { method: 'PUT', body: b }),
  deleteSystemNotification: (id) => req(`${base}/system/notifications/${id}`, { method: 'DELETE' })
}

export async function downloadExportFile(endpoint, fallbackName) {
  const res = await fetch(`${base}/export/${endpoint}`, { credentials: 'same-origin' })
  if (res.status === 401 || res.status === 403) {
    throw new Error('Vui lòng đăng nhập tài khoản Quản trị (Admin) để xuất báo cáo.')
  }
  if (!res.ok) throw new Error(`Xuất file thất bại (${res.status})`)
  const blob = await res.blob()
  const url = URL.createObjectURL(blob)
  const isPdf = /\.pdf(\?|$)/i.test(fallbackName || '') || /\.pdf(\?|$)/i.test(endpoint || '') || blob.type === 'application/pdf'
  if (isPdf && typeof window !== 'undefined' && typeof window.__VINACORE_OPEN_PDF_PREVIEW__ === 'function') {
    window.__VINACORE_OPEN_PDF_PREVIEW__({ url, title: fallbackName, fileName: fallbackName, revokeOnClose: true })
    return
  }
  const a = document.createElement('a')
  a.href = url
  a.download = fallbackName
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
