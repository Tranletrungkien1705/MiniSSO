import React, { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { CheckCircle2, ExternalLink, Loader2, ShieldCheck, ShieldX, AppWindow } from 'lucide-react'
import { authApi } from '../api'
import { Flash } from '../components/Ui'
import { VinaLanguageSwitcher, useVinaI18n } from '../vinacore-ui/index.js'

const CSS = `
.consent-wrap{min-height:100vh;background:linear-gradient(160deg,#ecfdf5 0%,#f8fafc 60%);display:flex;flex-direction:column;padding:20px 24px;font-family:inherit}
.consent-top{display:flex;justify-content:flex-end}
.consent-center{flex:1;display:flex;align-items:center;justify-content:center}
.consent-card{width:100%;max-width:480px;background:#fff;border:1px solid #e2e8f0;border-radius:16px;box-shadow:0 14px 40px rgba(6,78,59,.1);overflow:hidden}
.consent-head{background:linear-gradient(135deg,#04654c,#064e3b);color:#fff;padding:18px 24px;display:flex;align-items:center;gap:10px;font-weight:800;font-size:17px}
.consent-body{padding:24px}
.consent-app{display:flex;align-items:center;gap:14px;margin-bottom:16px}
.consent-app-ic{width:48px;height:48px;border-radius:12px;background:#e9f5f0;color:#04654c;display:grid;place-items:center;flex:none}
.consent-app h2{margin:0;font-size:19px;color:#0f172a}
.consent-app p{margin:2px 0 0;font-size:13.5px;color:#64748b;word-break:break-all}
.consent-scopes{border:1px solid #e2e8f0;border-radius:12px;background:#f8fafc;padding:14px 16px}
.consent-scopes h3{margin:0 0 10px;font-size:11.5px;letter-spacing:.06em;text-transform:uppercase;color:#64748b}
.consent-scope{display:flex;gap:10px;align-items:flex-start;padding:8px 0;border-top:1px solid #e8edf3;font-size:13.5px;color:#334155}
.consent-scope:first-of-type{border-top:none}
.consent-scope svg{flex:none;color:#04654c;margin-top:1px}
.consent-actions{display:flex;gap:10px;margin-top:20px}
.consent-actions button{flex:1;display:flex;align-items:center;justify-content:center;gap:8px;padding:11px 14px;border-radius:10px;font-weight:700;font-size:14.5px;cursor:pointer}
.consent-actions button:disabled{opacity:.6;cursor:not-allowed}
.consent-allow{flex:1.4!important;border:none;background:#04654c;color:#fff}
.consent-allow:hover:not(:disabled){background:#005c32}
.consent-deny{border:1px solid #cbd5e1;background:#fff;color:#475569}
.consent-deny:hover:not(:disabled){background:#f1f5f9}
.consent-redir{display:flex;gap:6px;align-items:flex-start;margin-top:16px;font-size:11.5px;color:#64748b;word-break:break-all;font-family:ui-monospace,monospace}
.consent-redir svg{flex:none;margin-top:1px}
.consent-spin{animation:consent-spin 1s linear infinite}
@keyframes consent-spin{to{transform:rotate(360deg)}}
@media(max-width:560px){.consent-wrap{padding:12px}.consent-body{padding:18px}.consent-actions{flex-direction:column-reverse}}
`

export default function ConsentPage() {
  const { t } = useVinaI18n()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const [info, setInfo] = useState(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [choice, setChoice] = useState('')

  const clientId = searchParams.get('client_id') || ''
  const redirectUri = searchParams.get('redirect_uri') || ''
  const scope = searchParams.get('scope') || ''
  const state = searchParams.get('state') || ''
  const codeChallenge = searchParams.get('code_challenge') || ''
  const codeChallengeMethod = searchParams.get('code_challenge_method') || ''
  const nonce = searchParams.get('nonce') || ''

  useEffect(() => {
    document.title = `${t('auth.consent.docTitle', 'Cấp quyền ứng dụng')} — MiniSSO`
  }, [t])

  useEffect(() => {
    if (!clientId) {
      navigate('/portal', { replace: true })
      return
    }
    authApi.consentInfo({ client_id: clientId, redirect_uri: redirectUri, scope })
      .then((r) => setInfo(r.data))
      .catch((ex) => {
        if (ex.status === 401) {
          const returnUrl = `/oauth/authorize?response_type=code&client_id=${encodeURIComponent(clientId)}&redirect_uri=${encodeURIComponent(redirectUri)}&scope=${encodeURIComponent(scope)}&state=${encodeURIComponent(state)}&code_challenge=${encodeURIComponent(codeChallenge)}&code_challenge_method=${encodeURIComponent(codeChallengeMethod)}${nonce ? `&nonce=${encodeURIComponent(nonce)}` : ''}`
          navigate(`/login?returnUrl=${encodeURIComponent(returnUrl)}`, { replace: true })
          return
        }
        setErr(ex.message || t('auth.consent.invalid', 'Yêu cầu cấp quyền không hợp lệ.'))
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientId, redirectUri, scope, state, codeChallenge, codeChallengeMethod, nonce, navigate])

  const decide = async (decision) => {
    if (busy) return
    setBusy(true)
    setChoice(decision)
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
      setErr(ex.message || t('auth.consent.failed', 'Không thể xử lý cấp quyền.'))
      setBusy(false)
    }
  }

  return (
    <div className="consent-wrap">
      <style>{CSS}</style>
      <div className="consent-top"><VinaLanguageSwitcher /></div>
      <div className="consent-center">
        <div className="consent-card">
          <div className="consent-head">
            <ShieldCheck size={22} />
            <span>{t('auth.consent.title', 'Cấp quyền truy cập')}</span>
          </div>
          <div className="consent-body">
            {err && <Flash msg={{ ok: false, text: err }} />}
            {!info && !err && (
              <p className="muted" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Loader2 size={16} className="consent-spin" />
                {t('auth.consent.loading', 'Đang kiểm tra thông tin ứng dụng...')}
              </p>
            )}
            {info && (
              <>
                <div className="consent-app">
                  <span className="consent-app-ic"><AppWindow size={26} /></span>
                  <div>
                    <h2>{info.clientName}</h2>
                    <p>
                      {t('auth.consent.wants', 'muốn truy cập tài khoản')} <strong>{info.userEmail}</strong>
                    </p>
                  </div>
                </div>

                <div className="consent-scopes">
                  <h3>{t('auth.consent.willAllow', 'Ứng dụng sẽ được phép')}</h3>
                  {info.scopes.map((s) => (
                    <div key={s.name} className="consent-scope">
                      <CheckCircle2 size={18} />
                      <div>
                        <strong>{s.name}</strong> — <span className="muted">{s.label}</span>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="consent-actions">
                  <button type="button" className="consent-deny" disabled={busy} onClick={() => decide('deny')}>
                    {busy && choice === 'deny' ? <Loader2 size={17} className="consent-spin" /> : <ShieldX size={17} />}
                    {t('auth.consent.deny', 'Từ chối')}
                  </button>
                  <button type="button" className="consent-allow" disabled={busy} onClick={() => decide('allow')}>
                    {busy && choice === 'allow' ? <Loader2 size={17} className="consent-spin" /> : <CheckCircle2 size={17} />}
                    {busy && choice === 'allow' ? t('auth.consent.redirecting', 'Đang chuyển hướng...') : t('auth.consent.allow', 'Cho phép')}
                  </button>
                </div>

                <div className="consent-redir">
                  <ExternalLink size={13} />
                  <span>{t('auth.consent.redirectTo', 'Chuyển hướng tới')}: {info.redirectUri}</span>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
