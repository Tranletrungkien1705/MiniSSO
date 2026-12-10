import React, { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { authApi } from '../api'
import { Flash } from '../components/Ui'

export default function ConsentPage() {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const [info, setInfo] = useState(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  const clientId = searchParams.get('client_id') || ''
  const redirectUri = searchParams.get('redirect_uri') || ''
  const scope = searchParams.get('scope') || ''
  const state = searchParams.get('state') || ''
  const codeChallenge = searchParams.get('code_challenge') || ''
  const codeChallengeMethod = searchParams.get('code_challenge_method') || ''
  const nonce = searchParams.get('nonce') || ''

  useEffect(() => {
    document.title = 'Cấp quyền ứng dụng — MiniSSO'
    authApi.consentInfo({ client_id: clientId, redirect_uri: redirectUri, scope })
      .then((r) => setInfo(r.data))
      .catch((ex) => {
        if (ex.status === 401) {
          const returnUrl = `/oauth/authorize?response_type=code&client_id=${encodeURIComponent(clientId)}&redirect_uri=${encodeURIComponent(redirectUri)}&scope=${encodeURIComponent(scope)}&state=${encodeURIComponent(state)}&code_challenge=${encodeURIComponent(codeChallenge)}&code_challenge_method=${encodeURIComponent(codeChallengeMethod)}`
          navigate(`/login?returnUrl=${encodeURIComponent(returnUrl)}`, { replace: true })
          return
        }
        setErr(ex.message || 'Yêu cầu cấp quyền không hợp lệ.')
      })
  }, [clientId, redirectUri, scope, state, codeChallenge, codeChallengeMethod, navigate])

  const decide = async (decision) => {
    if (busy) return
    setBusy(true)
    setErr('')
    try {
      const res = await authApi.submitConsent({
        decision,
        clientId,
        redirectUri,
        scope,
        state,
        codeChallenge,
        codeChallengeMethod,
        nonce
      })
      if (res.data?.redirectUrl) {
        window.location.assign(res.data.redirectUrl)
      }
    } catch (ex) {
      setErr(ex.message || 'Không thể xử lý cấp quyền.')
      setBusy(false)
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-box" style={{ maxWidth: 460 }}>
        <div className="auth-brand">🛡️ Cấp quyền <span>truy cập</span></div>
        {err && <Flash msg={{ ok: false, text: err }} />}
        {!info && !err && <p className="muted">Đang kiểm tra thông tin ứng dụng...</p>}
        {info && (
          <>
            <h2 style={{ margin: '10px 0 4px' }}>{info.clientName}</h2>
            <p className="muted" style={{ fontSize: 13.5, marginTop: 0 }}>
              muốn truy cập tài khoản <strong>{info.userEmail}</strong>
            </p>
            <div className="scope-list">
              <div className="muted" style={{ fontSize: 12, fontWeight: 700, marginBottom: 6, textTransform: 'uppercase' }}>
                Ứng dụng sẽ được phép
              </div>
              {info.scopes.map((s) => (
                <div key={s.name} className="scope-item">
                  <span style={{ color: '#16a34a', fontWeight: 800 }}>✓</span>
                  <div>
                    <strong>{s.name}</strong> — <span className="muted">{s.label}</span>
                  </div>
                </div>
              ))}
            </div>
            <div className="row" style={{ marginTop: 16 }}>
              <button type="button" className="btn gray" disabled={busy} onClick={() => decide('deny')}>
                Từ chối
              </button>
              <button type="button" className="btn" disabled={busy} onClick={() => decide('allow')}>
                {busy ? 'Đang chuyển hướng...' : 'Cho phép'}
              </button>
            </div>
            <div className="muted mono" style={{ fontSize: 11.5, marginTop: 14, wordBreak: 'break-all' }}>
              Chuyển hướng tới: {info.redirectUri}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
