import React, { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { authApi } from '../api'
import { Flash } from '../components/Ui'

const SAVED_EMAIL_KEY = 'minisso_remember_email'

export default function LoginPage({ onLoggedIn }) {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const returnUrl = searchParams.get('returnUrl') || '/'
  const [email, setEmail] = useState(() => localStorage.getItem(SAVED_EMAIL_KEY) || '')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [capsLockOn, setCapsLockOn] = useState(false)
  const [rememberMe, setRememberMe] = useState(true)
  const [mfaStep, setMfaStep] = useState(null) // { challengeToken, friendlyName }
  const [mfaCode, setMfaCode] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    document.title = 'Đăng nhập — MiniSSO'
  }, [])

  const finishAuth = (resData) => {
    if (rememberMe && email) localStorage.setItem(SAVED_EMAIL_KEY, email.trim())
    else localStorage.removeItem(SAVED_EMAIL_KEY)

    if (onLoggedIn) onLoggedIn(resData.user)
    if (returnUrl.startsWith('/oauth/')) {
      window.location.assign(returnUrl)
    } else if (resData.user?.roles?.includes('Admin')) {
      navigate(returnUrl.startsWith('/') ? returnUrl : '/', { replace: true })
    } else {
      navigate(returnUrl.startsWith('/privacy-consent') || returnUrl.startsWith('/identity-hub') || returnUrl.startsWith('/portal') ? returnUrl : '/privacy-consent', { replace: true })
    }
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
      setErr(ex.message || 'Đăng nhập thất bại.')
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
      setErr(ex.message || 'Mã MFA không hợp lệ.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-box">
        <div className="auth-brand">🔐 Mini<span>SSO</span></div>
        <p className="muted" style={{ fontSize: 13.5, marginTop: 0, marginBottom: 14 }}>
          Đăng nhập tập trung OIDC / OAuth2 cho toàn hệ sinh thái VinaCore (39 ứng dụng)
        </p>

        <div style={{ display: 'flex', gap: 6, background: '#f1f5f9', padding: 4, borderRadius: 10, marginBottom: 16 }}>
          <span style={{ flex: 1, textAlign: 'center', padding: '7px 10px', borderRadius: 8, background: '#fff', fontWeight: 700, fontSize: 13, color: '#0f172a', boxShadow: '0 1px 3px rgba(0,0,0,0.08)' }}>
            Đăng nhập
          </span>
          <Link to={`/register${returnUrl !== '/' ? `?returnUrl=${encodeURIComponent(returnUrl)}` : ''}`} style={{ flex: 1, textAlign: 'center', padding: '7px 10px', borderRadius: 8, fontWeight: 600, fontSize: 13, color: '#475569', textDecoration: 'none' }}>
            Đăng ký mới
          </Link>
        </div>

        {err && <Flash msg={{ ok: false, text: err }} />}

        {!mfaStep ? (
          <form onSubmit={submit}>
            <label htmlFor="login-email">Email</label>
            <div style={{ position: 'relative' }}>
              <input
                id="login-email"
                type="email"
                autoComplete="username"
                required
                autoFocus={!email}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@company.vn"
                style={{ paddingRight: email ? 34 : undefined }}
              />
              {email && (
                <button
                  type="button"
                  onClick={() => setEmail('')}
                  title="Xóa email"
                  aria-label="Xóa email"
                  style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', border: 'none', background: 'transparent', color: '#94a3b8', cursor: 'pointer', fontSize: 14, padding: '2px 4px' }}
                >
                  ✕
                </button>
              )}
            </div>

            <label htmlFor="login-password" style={{ marginTop: 12 }}>Mật khẩu</label>
            <div style={{ position: 'relative' }}>
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                autoFocus={Boolean(email)}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onKeyUp={(e) => setCapsLockOn(Boolean(e.getModifierState && e.getModifierState('CapsLock')))}
                placeholder="Nhập mật khẩu"
                style={{ paddingRight: 42 }}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                title={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', border: 'none', background: 'transparent', color: '#475569', cursor: 'pointer', fontSize: 15, padding: '4px 6px' }}
              >
                {showPassword ? '🙈' : '👁'}
              </button>
            </div>
            {capsLockOn && (
              <div style={{ fontSize: 12, color: '#b45309', marginTop: 4 }}>⚠ Đang bật Caps Lock</div>
            )}

            <label className="vc-consent-row" style={{ marginTop: 12, fontSize: 13, color: '#334155', fontWeight: 500 }}>
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
              />
              <span>Ghi nhớ phiên (30 ngày, không mất khi khởi động lại)</span>
            </label>

            <button type="submit" className="btn" style={{ width: '100%', marginTop: 16, padding: '10px 16px' }} disabled={busy}>
              {busy ? 'Đang xác thực...' : 'Đăng nhập'}
            </button>
          </form>
        ) : (
          <form onSubmit={submitMfa}>
            <div className="flash ok" style={{ fontSize: 13 }}>
              Tài khoản đã bật bảo mật 2 lớp (<strong>{mfaStep.friendlyName}</strong>). Nhập mã TOTP 6 số hoặc mã khôi phục.
            </div>
            <label htmlFor="login-mfa">Mã xác thực MFA / Mã khôi phục</label>
            <input
              id="login-mfa"
              type="text"
              required
              autoFocus
              value={mfaCode}
              onChange={(e) => setMfaCode(e.target.value)}
              placeholder="123456 hoặc XXXX-XXXX"
            />
            <div className="row" style={{ marginTop: 14 }}>
              <button type="button" className="btn gray" onClick={() => { setMfaStep(null); setMfaCode(''); setErr('') }}>
                Quay lại
              </button>
              <button type="submit" className="btn" disabled={busy}>
                {busy ? 'Đang kiểm tra...' : 'Xác minh MFA'}
              </button>
            </div>
          </form>
        )}

        <div style={{ marginTop: 16, textAlign: 'center', fontSize: 13.5 }}>
          Chưa có tài khoản?{' '}
          <Link to="/register" style={{ fontWeight: 700 }}>Đăng ký tài khoản mới (NĐ 13/2023)</Link>
        </div>

        <div style={{ marginTop: 16, paddingTop: 14, borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, fontSize: 13 }}>
          <Link to="/portal">Cổng Ứng dụng (Portal)</Link>
          <Link to="/customer">Cổng Khách hàng</Link>
        </div>
      </div>
    </div>
  )
}
