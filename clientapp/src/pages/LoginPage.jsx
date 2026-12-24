import React, { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { AlertTriangle, ArrowLeft, Eye, EyeOff, KeyRound, Loader2, Lock, LogIn, Mail, ShieldCheck, Fingerprint, X, Car, FileSignature, Headphones, Receipt, ShoppingBag, Warehouse } from 'lucide-react'
import { authApi } from '../api'
import { Flash } from '../components/Ui'
import { VinaLanguageSwitcher, VinaFlowBackground, VinaTilt, useVinaI18n, detectCurrentVinaAppSlug, lazyPrewarmRenderApp } from '../vinacore-ui/index.js'

const SAVED_EMAIL_KEY = 'minisso_remember_email'

export const AUTH_SPLIT_CSS = `
.auth-split{position:relative;isolation:isolate;min-height:100dvh;display:grid;grid-template-columns:minmax(0,1.15fr) minmax(420px,1fr);background:#f1f9f5;color:#0b3b25;overflow:hidden}
.auth-split .vm-flow{z-index:-1}
.auth-split .as-brand{display:flex;flex-direction:column;padding:32px clamp(28px,5vw,80px)}
.auth-split .as-logo{display:flex;align-items:center;gap:12px;font-size:22px;font-weight:700}
.auth-split .as-logo-ic{width:42px;height:42px;border-radius:12px;background:#04654c;color:#fff;display:grid;place-items:center}
.auth-split .as-hero{flex:1;display:flex;flex-direction:column;justify-content:center;gap:clamp(20px,4vh,44px);padding:24px 0}
.auth-split .as-tag{margin:0;font-size:clamp(28px,2.55vw,46px);line-height:1.25;font-weight:700;white-space:pre-line}
.auth-split .as-feats{display:flex;flex-wrap:wrap;gap:10px 28px;margin:0;padding:0;list-style:none;font-size:15px;color:#38554a}
.auth-split .as-feats li{display:flex;align-items:center;gap:9px}
.auth-split .as-feats li::before{content:'';width:7px;height:7px;border-radius:50%;background:#2fae7a}
.auth-split .as-scene{width:min(100%,540px);height:clamp(250px,42vh,350px)}
.auth-split .as-pass{position:absolute;left:50%;top:50%;width:330px;height:206px;margin:-103px 0 0 -165px;padding:22px 24px;box-sizing:border-box;border-radius:20px;overflow:hidden;color:#fff;background:linear-gradient(130deg,#00804a,#0b5a45 55%,#0a4a52);box-shadow:0 34px 60px -26px rgba(11,59,37,.65);transform:translateZ(30px)}
.auth-split .as-pass>*{position:relative}
.auth-split .as-glare{position:absolute!important;inset:-60%;background:linear-gradient(115deg,transparent 42%,rgba(255,255,255,.22) 50%,transparent 58%);will-change:transform}
.auth-split .as-pass-top{display:flex;justify-content:space-between;align-items:center;font-size:15px;font-weight:600}
.auth-split .as-pass-id{margin-top:44px;font-size:18px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.auth-split .as-pass-state{display:flex;align-items:center;gap:8px;margin-top:8px;font-size:14px;color:#d5efe3}
.auth-split .as-pass-state::before{content:'';width:9px;height:9px;border-radius:50%;background:#9fc7b6;transition:background-color .25s}
.auth-split [data-state=ready] .as-pass-state::before{background:#7bf0b4}
.auth-split [data-state=busy] .as-pass-state::before{background:#ffd08a}
.auth-split [data-state=error] .as-pass-state::before{background:#ff9d8a}
.auth-split .as-finger{position:relative;width:44px;height:44px;display:grid;place-items:center;overflow:hidden}
.auth-split .as-finger::after{content:'';position:absolute;left:0;right:0;top:0;height:2px;border-radius:2px;background:#9ff5cd;opacity:0}
html[data-vm]:not([data-vm="off"]) .auth-split .as-finger::after{opacity:1;animation:vm-scan 2.8s ease-in-out infinite alternate!important}
html[data-vm]:not([data-vm="off"]) .auth-split [data-state=busy] .as-finger::after{animation-duration:.5s!important}
@keyframes vm-scan{to{transform:translateY(42px)}}
.auth-split .as-app{position:absolute;display:flex;align-items:center;gap:9px;padding:9px 16px 9px 10px;border-radius:999px;background:rgba(255,255,255,.92);color:#0b3b25;font-size:14.5px;font-weight:500;white-space:nowrap;box-shadow:0 14px 28px -16px rgba(11,59,37,.5)}
.auth-split .as-app svg{color:#00804a}
.auth-split .as-main{display:flex;flex-direction:column;padding:24px clamp(20px,4vw,64px);background:rgba(255,255,255,.78)}
.auth-split .as-top{display:flex;justify-content:flex-end}
.auth-split .as-center{flex:1;display:flex;align-items:center;justify-content:center;padding:16px 0}
.auth-split .as-card{width:100%;max-width:420px}
.auth-split .as-card.wide{max-width:600px}
.auth-split .as-title{margin:0 0 6px;font-size:28px;line-height:1.3;font-weight:700;color:#0b3b25}
.auth-split .as-desc{margin:0 0 26px;font-size:15px;line-height:1.55;color:#45564f}
.auth-split .as-field{margin-bottom:18px}
.auth-split .as-field label{display:block;font-size:14.5px;font-weight:500;color:#24443a;margin-bottom:7px}
.auth-split .as-inp{position:relative}
.auth-split .as-inp>svg.lead{position:absolute;left:14px;top:50%;transform:translateY(-50%);color:#5b7a6e;pointer-events:none}
.auth-split .as-inp input{width:100%;box-sizing:border-box;height:48px;padding:0 46px 0 42px;border:1px solid #8fada1;border-radius:12px;font-size:16px;background:#fff;color:#0b3b25;margin:0;transition:border-color .2s,box-shadow .2s}
.auth-split .as-inp input::placeholder{color:#64786f}
.auth-split .as-inp input:focus{outline:none;border-color:#04654c;box-shadow:0 0 0 3px rgba(4,101,76,.22)}
.auth-split .as-inp input.invalid{border-color:#dc2626}
.auth-split .as-icbtn{position:absolute;right:4px;top:4px;width:40px;height:40px;border:none;background:transparent;color:#4b675c;cursor:pointer;padding:0;display:grid;place-items:center;border-radius:9px}
.auth-split .as-icbtn:hover{color:#04654c;background:#eaf5ef}
.auth-split .as-err{display:flex;gap:6px;align-items:center;font-size:14px;color:#b91c1c;margin-top:6px}
.auth-split .as-warn{display:flex;gap:6px;align-items:center;font-size:14px;color:#92400e;margin-top:6px}
.auth-split .as-check{display:flex;gap:10px;align-items:center;margin:2px 0 22px;font-size:14.5px;font-weight:400;color:#24443a;cursor:pointer}
.auth-split .as-submit{width:100%;min-height:50px;display:flex;align-items:center;justify-content:center;gap:9px;padding:0 18px;border:none;border-radius:12px;background:#04654c;color:#fff;font-weight:600;font-size:16px;cursor:pointer;transition:background-color .2s,translate .35s cubic-bezier(.2,.8,.3,1)}
.auth-split .as-submit:hover:not(:disabled){background:#005c32}
.auth-split .as-submit:disabled{opacity:.6;cursor:not-allowed}
.auth-split .as-ghost{display:flex;align-items:center;justify-content:center;gap:6px;padding:0 18px;border:1px solid #8fada1;border-radius:12px;background:#fff;color:#24443a;font-weight:500;font-size:15px;white-space:nowrap;cursor:pointer}
.auth-split :is(a,button):focus-visible{outline:3px solid #e8833a;outline-offset:3px}
.auth-split .as-spin{animation:as-spin 1s linear infinite}
@keyframes as-spin{to{transform:rotate(360deg)}}
.auth-split .as-new{margin:22px 0 0;font-size:15px;color:#45564f}
.auth-split .as-new a,.auth-split .as-links a{color:#04654c;font-weight:600;text-decoration:none}
.auth-split .as-new a:hover,.auth-split .as-links a:hover{text-decoration:underline}
.auth-split .as-links{margin-top:14px;display:flex;flex-wrap:wrap;gap:8px 28px;font-size:15px}
.auth-split .as-links a{padding:6px 0}
.auth-split .as-grid2{display:grid;grid-template-columns:1fr 1fr;gap:0 16px}
@media(max-height:700px) and (min-width:901px){.auth-split .as-feats{display:none}.auth-split .as-tag{font-size:30px}}
@media(max-width:900px){
 .auth-split{grid-template-columns:minmax(0,1fr);grid-template-rows:auto 1fr}
 .auth-split .as-brand{padding:20px 20px 18px}
 .auth-split .as-hero{padding:16px 0 0}
 .auth-split .as-tag{font-size:23px}
 .auth-split .as-scene,.auth-split .as-feats{display:none}
 .auth-split .as-main{padding:16px 20px 28px}
 .auth-split .as-top{position:absolute;top:24px;right:20px}
 .auth-split .as-center{align-items:flex-start}
 .auth-split .as-grid2{grid-template-columns:minmax(0,1fr)}
}`

// spots around the pass: left %, top %, depth in px
const AROUND = [
  ['invoice', 'Hóa đơn', Receipt, 0, 14, 90],
  ['warehouse', 'Kho hàng', Warehouse, 2, 74, 60],
  ['auto', 'Ô tô', Car, 40, 0, 40],
  ['care', 'Chăm sóc khách', Headphones, 36, 87, 110],
  ['contract', 'Hợp đồng', FileSignature, 74, 9, 70],
  ['shop', 'Bán hàng', ShoppingBag, 76, 72, 100]
]

/** Left half of the sign-in screens. The pass shows what the visitor types; it never sees the password. */
export function AuthBrandPanel({ name = '', state = 'waiting' }) {
  const { t } = useVinaI18n()
  const says = {
    waiting: t('auth.pass.waiting', 'Chờ xác minh'),
    ready: t('auth.pass.ready', 'Sẵn sàng đăng nhập'),
    busy: t('auth.login.busy', 'Đang xác thực...'),
    error: t('auth.pass.error', 'Chưa xác minh được')
  }
  return (
    <>
      <VinaFlowBackground />
      <aside className="as-brand">
        <div className="as-logo"><span className="as-logo-ic"><ShieldCheck size={24} /></span>MiniSSO</div>
        <div className="as-hero">
          <h2 className="as-tag">{t('auth.brand.tagline', 'Đăng nhập một lần, truy cập mọi ứng dụng VinaCore').replace(', ', ',\n')}</h2>
          <div aria-hidden="true">
            <VinaTilt className="as-scene">
              {AROUND.map(([k, label, Icon, left, top, z]) => (
                <span key={k} className="as-app" style={{ left: `${left}%`, top: `${top}%`, transform: `translateZ(${z}px)` }}><Icon size={18} />{t(`auth.around.${k}`, label)}</span>
              ))}
              <div className="as-pass" data-state={state}>
                <i className="as-glare" data-glare />
                <div className="as-pass-top"><span>VinaCore ID</span><span className="as-finger"><Fingerprint size={38} strokeWidth={1.4} /></span></div>
                <div className="as-pass-id">{name || t('auth.pass.yours', 'Thẻ định danh của bạn')}</div>
                <div className="as-pass-state">{says[state]}</div>
              </div>
            </VinaTilt>
          </div>
          <ul className="as-feats">
            <li>{t('auth.feat.sso.title', 'SSO Tập trung')}</li>
            <li>{t('auth.feat.mfa.title', 'Bảo mật 2 lớp')}</li>
            <li>{t('auth.feat.law.title', 'Tuân thủ NĐ 13/2023')}</li>
          </ul>
        </div>
      </aside>
    </>
  )
}

export default function LoginPage({ onLoggedIn, authState }) {
  const { t } = useVinaI18n()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const returnUrl = searchParams.get('returnUrl') || '/'
  const checkedEdge = searchParams.get('checked') === '1'
  const [email, setEmail] = useState(() => localStorage.getItem(SAVED_EMAIL_KEY) || '')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [capsLockOn, setCapsLockOn] = useState(false)
  const [rememberMe, setRememberMe] = useState(true)
  const [mfaStep, setMfaStep] = useState(null) // { challengeToken, friendlyName }
  const [mfaCode, setMfaCode] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  const targetPrewarmSlug = React.useMemo(() => {
    const appParam = searchParams.get('app') || ''
    if (appParam) return appParam
    const candidates = [returnUrl, typeof document !== 'undefined' ? document.referrer : '']
    for (const c of candidates) {
      if (!c) continue
      try {
        const u = new URL(c, window.location.origin)
        const slug = detectCurrentVinaAppSlug(u.hostname)
        if (slug && slug !== 'minisso') return slug
        const redirectUri = u.searchParams?.get('redirect_uri') || ''
        if (redirectUri) {
          const rSlug = detectCurrentVinaAppSlug(new URL(redirectUri).hostname)
          if (rSlug && rSlug !== 'minisso') return rSlug
        }
      } catch (err) {
        console.warn('Ignored malformed candidate URL during prewarm detection:', err)
      }
    }
    return ''
  }, [returnUrl, searchParams])

  const triggerTargetPrewarm = () => {
    if (targetPrewarmSlug) lazyPrewarmRenderApp(targetPrewarmSlug)
  }

  // Auto-prewarm ONLY the single destination Render app while user logs in on Vercel (never mass-waking other apps)
  useEffect(() => {
    if (targetPrewarmSlug) lazyPrewarmRenderApp(targetPrewarmSlug)
  }, [targetPrewarmSlug])

  useEffect(() => {
    document.title = `${t('auth.login.docTitle', 'Đăng nhập')} — MiniSSO`
  }, [t])

  // Bidirectional 0-click SSO: if user already logged in on ANY of the 39 child apps, Edge Broker auto-signs them into MiniSSO too
  useEffect(() => {
    if (checkedEdge || !authState || authState.loading || authState.user) return
    if (returnUrl.startsWith('/oauth/')) return
    const broker = authState.edgeBrokerUrl
    if (!broker) return
    try {
      const lastCheck = Number(sessionStorage.getItem('vc_sso_check_ts') || '0')
      if (Date.now() - lastCheck < 20000) return
      sessionStorage.setItem('vc_sso_check_ts', String(Date.now()))
    } catch (err) {
      console.warn('sessionStorage check guard skipped:', err)
    }
    const dest = returnUrl.startsWith('/') && !returnUrl.startsWith('//') ? returnUrl : '/'
    const checkUrl =
      `${broker}/edge/sso/check` +
      `?target=${encodeURIComponent(window.location.origin)}` +
      `&returnTo=${encodeURIComponent(dest)}`
    window.location.assign(checkUrl)
  }, [checkedEdge, authState?.loading, authState?.user, authState?.edgeBrokerUrl, returnUrl])

  const finishAuth = (resData) => {
    if (rememberMe && email) localStorage.setItem(SAVED_EMAIL_KEY, email.trim())
    else localStorage.removeItem(SAVED_EMAIL_KEY)

    // Pre-mark edge sync and navigate immediately when edgeTicket is issued to avoid duplicate /edge/sso/establish calls
    if (resData.edgeTicket && resData.edgeBrokerUrl) {
      try {
        sessionStorage.removeItem('vc_sso_check_ts')
        sessionStorage.setItem('vc_edge_synced_sid', String(resData.user?.sessionId || '1'))
      } catch (err) {
        console.warn('sessionStorage update skipped:', err)
      }
      if (onLoggedIn) onLoggedIn(resData.user)
      if (returnUrl.startsWith('/oauth/')) {
        window.location.assign(returnUrl)
        return
      }
      const isAdmin = resData.user?.roles?.some((r) => r === 'Admin' || r === 'SuperAdmin')
      const destPath = isAdmin
        ? (returnUrl.startsWith('/') ? returnUrl : '/')
        : (returnUrl.startsWith('/privacy-consent') || returnUrl.startsWith('/identity-hub') || returnUrl.startsWith('/portal') ? returnUrl : '/privacy-consent')
      const fullReturn = `${window.location.origin}${destPath}`
      const establishUrl =
        `${resData.edgeBrokerUrl}/edge/sso/establish` +
        `?ticket=${encodeURIComponent(resData.edgeTicket)}` +
        `&returnTo=${encodeURIComponent(fullReturn)}`
      window.location.assign(establishUrl)
      return
    }

    if (onLoggedIn) onLoggedIn(resData.user)
    if (resData.user?.pendingAccess) { // chưa được gán tổ chức: không quay lại app gọi đăng nhập, tránh vòng lặp
      navigate('/portal', { replace: true })
      return
    }
    if (returnUrl.startsWith('/oauth/')) {
      window.location.assign(returnUrl)
      return
    }
    const isAdmin = resData.user?.roles?.some((r) => r === 'Admin' || r === 'SuperAdmin')
    const destPath = isAdmin
      ? (returnUrl.startsWith('/') ? returnUrl : '/')
      : (returnUrl.startsWith('/privacy-consent') || returnUrl.startsWith('/identity-hub') || returnUrl.startsWith('/portal') ? returnUrl : '/privacy-consent')
    navigate(destPath, { replace: true })
  }

  const submit = async (e) => {
    e.preventDefault()
    if (busy) return
    setErr('')
    setBusy(true)
    try {
      const res = await authApi.login({ email, password, rememberMe })
      if (res.data?.mfaRequired) {
        setMfaStep({ challengeToken: res.data.challengeToken, friendlyName: res.data.friendlyName || 'Authenticator' })
        setBusy(false)
        return
      }
      finishAuth(res.data)
    } catch (ex) {
      setErr(ex.message || t('auth.login.failed', 'Đăng nhập thất bại.'))
    } finally {
      setBusy(false)
    }
  }

  const submitMfa = async (e) => {
    e.preventDefault()
    if (busy || !mfaStep) return
    setErr('')
    setBusy(true)
    try {
      const res = await authApi.mfaVerify({ challengeToken: mfaStep.challengeToken, code: mfaCode })
      finishAuth(res.data)
    } catch (ex) {
      setErr(ex.message || t('auth.mfa.invalid', 'Mã MFA không hợp lệ.'))
    } finally {
      setBusy(false)
    }
  }

  const registerTo = `/register${returnUrl !== '/' ? `?returnUrl=${encodeURIComponent(returnUrl)}` : ''}`
  const showLabel = showPassword ? t('auth.password.hide', 'Ẩn mật khẩu') : t('auth.password.show', 'Hiện mật khẩu')

  return (
    <div className="auth-split">
      <style>{AUTH_SPLIT_CSS}</style>
      <AuthBrandPanel name={email.trim()} state={busy ? 'busy' : err ? 'error' : email && (mfaStep ? mfaCode : password) ? 'ready' : 'waiting'} />
      <main className="as-main">
        <div className="as-top"><VinaLanguageSwitcher /></div>
        <div className="as-center">
          <div className="as-card">
            <h1 className="as-title">{mfaStep ? t('auth.mfa.title', 'Xác minh bảo mật 2 lớp') : t('auth.login.title', 'Chào mừng trở lại')}</h1>
            <p className="as-desc">{mfaStep ? t('auth.mfa.desc', 'Hoàn tất bước cuối để đăng nhập an toàn.') : t('auth.login.hint', 'Nhập email và mật khẩu để tiếp tục.')}</p>

            {err && <Flash msg={{ ok: false, text: err }} />}

            {!mfaStep ? (
              <form onSubmit={submit} onFocus={triggerTargetPrewarm}>
                <div className="as-field">
                  <label htmlFor="login-email">{t('auth.email', 'Email')}</label>
                  <div className="as-inp">
                    <Mail size={17} className="lead" />
                    <input
                      id="login-email"
                      type="email"
                      autoComplete="username"
                      required
                      autoFocus={!email}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder={t('auth.email.placeholder', 'name@company.vn')}
                    />
                    {email && (
                      <button type="button" className="as-icbtn" onClick={() => setEmail('')} title={t('auth.email.clear', 'Xóa email')} aria-label={t('auth.email.clear', 'Xóa email')}>
                        <X size={16} />
                      </button>
                    )}
                  </div>
                </div>

                <div className="as-field">
                  <label htmlFor="login-password">{t('auth.password', 'Mật khẩu')}</label>
                  <div className="as-inp">
                    <Lock size={17} className="lead" />
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      required
                      autoFocus={Boolean(email)}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      onKeyUp={(e) => setCapsLockOn(Boolean(e.getModifierState && e.getModifierState('CapsLock')))}
                      placeholder={t('auth.password.placeholder', 'Nhập mật khẩu')}
                    />
                    <button type="button" className="as-icbtn" onClick={() => setShowPassword((v) => !v)} title={showLabel} aria-label={showLabel}>
                      {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                    </button>
                  </div>
                  {capsLockOn && (
                    <div className="as-warn"><AlertTriangle size={14} />{t('auth.capslock', 'Đang bật Caps Lock')}</div>
                  )}
                </div>

                <label className="as-check">
                  <input type="checkbox" checked={rememberMe} onChange={(e) => setRememberMe(e.target.checked)} />
                  <span>{t('auth.remember', 'Ghi nhớ phiên (30 ngày, không mất khi khởi động lại)')}</span>
                </label>

                <button type="submit" className="as-submit vm-shine" data-magnet disabled={busy}>
                  {busy ? <Loader2 size={18} className="as-spin" /> : <LogIn size={18} />}
                  {busy ? t('auth.login.busy', 'Đang xác thực...') : t('auth.login.submit', 'Đăng nhập')}
                </button>
              </form>
            ) : (
              <form onSubmit={submitMfa}>
                <div className="flash ok" style={{ fontSize: 13 }}>
                  {t('auth.mfa.enabled', 'Tài khoản đã bật bảo mật 2 lớp')} (<strong>{mfaStep.friendlyName}</strong>). {t('auth.mfa.hint', 'Nhập mã 6 số hoặc mã khôi phục.')}
                </div>
                <div className="as-field">
                  <label htmlFor="login-mfa">{t('auth.mfa.label', 'Mã bảo mật 2 lớp / Mã khôi phục')}</label>
                  <div className="as-inp">
                    <KeyRound size={17} className="lead" />
                    <input id="login-mfa" type="text" required autoFocus value={mfaCode} onChange={(e) => setMfaCode(e.target.value)} placeholder={t('auth.mfa.placeholder', '123456 hoặc XXXX-XXXX')} />
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 10, marginTop: 18 }}>
                  <button type="button" className="as-ghost" onClick={() => { setMfaStep(null); setMfaCode(''); setErr('') }}>
                    <ArrowLeft size={16} />{t('auth.back', 'Quay lại')}
                  </button>
                  <button type="submit" className="as-submit" disabled={busy}>
                    {busy ? <Loader2 size={18} className="as-spin" /> : <ShieldCheck size={18} />}
                    {busy ? t('auth.mfa.busy', 'Đang kiểm tra...') : t('auth.mfa.submit', 'Xác minh bảo mật 2 lớp')}
                  </button>
                </div>
              </form>
            )}

            {!mfaStep && (
              <p className="as-new">
                {t('auth.noAccount', 'Chưa có tài khoản?')}{' '}
                <Link to={registerTo}>{t('auth.registerLink', 'Đăng ký tài khoản mới (NĐ 13/2023)')}</Link>
              </p>
            )}

            <div className="as-links">
              <Link to="/portal">{t('auth.portal', 'Cổng Ứng dụng (Portal)')}</Link>
              <Link to="/customer">{t('auth.customerPortal', 'Cổng Khách hàng')}</Link>
            </div>
          </div>
        </div>
      </main>
    </div>
  )
}
