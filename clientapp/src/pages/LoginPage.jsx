import React, { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { authApi } from '../api'
import { Flash } from '../components/Ui'

export default function LoginPage({ onLoggedIn }) {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const returnUrl = searchParams.get('returnUrl') || '/'
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    document.title = 'Đăng nhập — MiniSSO'
  }, [])

  const submit = async (e) => {
    e.preventDefault()
    if (busy) return
    setErr('')
    setBusy(true)
    try {
      const res = await authApi.login({ email, password })
      if (onLoggedIn) onLoggedIn(res.data.user)
      if (returnUrl.startsWith('/oauth/')) {
        window.location.assign(returnUrl)
      } else {
        navigate(returnUrl.startsWith('/') ? returnUrl : '/', { replace: true })
      }
    } catch (ex) {
      setErr(ex.message || 'Đăng nhập thất bại.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-box">
        <div className="auth-brand">🔐 Mini<span>SSO</span></div>
        <p className="muted" style={{ fontSize: 13.5, marginTop: 0, marginBottom: 18 }}>
          Đăng nhập tập trung OIDC / OAuth2 cho toàn hệ sinh thái
        </p>

        {err && <Flash msg={{ ok: false, text: err }} />}

        <form onSubmit={submit}>
          <label htmlFor="login-email">Email</label>
          <input
            id="login-email"
            type="email"
            autoComplete="username"
            required
            autoFocus
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@company.vn"
          />

          <label htmlFor="login-password" style={{ marginTop: 12 }}>Mật khẩu</label>
          <input
            id="login-password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Nhập mật khẩu"
          />

          <button type="submit" className="btn" style={{ width: '100%', marginTop: 18, padding: '10px 16px' }} disabled={busy}>
            {busy ? 'Đang xác thực...' : 'Đăng nhập'}
          </button>
        </form>

        <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
          <Link to="/portal">Cổng Ứng dụng (Portal)</Link>
          <Link to="/customer">Cổng Khách hàng</Link>
        </div>
      </div>
    </div>
  )
}
