import React, { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { consentApi, identityApi } from '../api'
import { TwoTierConsentBox } from '../components/ConsentBox'
import { Badge, Field, Flash, Modal, Pagination, fmtDateTime, RowDetail, dblRow } from '../components/Ui'

export default function PrivacyConsentPage({ authUser, initialTab = 'consent', onConsentUpdated }) {
  const [detail, setDetail] = useState(null)
  const [tab, setTab] = useState(initialTab)
  const [msg, setMsg] = useState(null)

  // Privacy Consent State
  const [consentData, setConsentData] = useState(null)
  const [tier1, setTier1] = useState(true)
  const [tier2, setTier2] = useState(false)

  // MFA State
  const [mfa, setMfa] = useState(null)
  const [setupInfo, setSetupInfo] = useState(null)
  const [otpCode, setOtpCode] = useState('')
  const [recoveryCodes, setRecoveryCodes] = useState(null)
  const [disablePwd, setDisablePwd] = useState('')

  // My Sessions State
  const [mySessions, setMySessions] = useState([])
  const [sesPage, setSesPage] = useState(1)
  const [sesPageSize, setSesPageSize] = useState(15)
  const [sesTotal, setSesTotal] = useState(0)

  // Personal API Tokens State
  const [tokens, setTokens] = useState([])
  const [tokTotal, setTokTotal] = useState(0)
  const [tokPage, setTokPage] = useState(1)
  const [tokPageSize, setTokPageSize] = useState(15)
  const [tokQ, setTokQ] = useState('')
  const [showCreateToken, setShowCreateToken] = useState(false)
  const [newTokenForm, setNewTokenForm] = useState({ tokenName: '', scopes: 'openid profile email', expiresDays: 90 })
  const [createdPlainToken, setCreatedPlainToken] = useState('')

  useEffect(() => {
    setTab(initialTab)
  }, [initialTab])

  const loadConsent = useCallback(() => {
    consentApi.me()
      .then((r) => {
        setConsentData(r.data)
        setTier1(Boolean(r.data.hasAcceptedTier1))
        setTier2(Boolean(r.data.hasAcceptedTier2))
      })
      .catch((e) => setMsg({ ok: false, text: e.message }))
  }, [])

  const loadMfa = useCallback(() => {
    identityApi.mfaStatus()
      .then((r) => setMfa(r.data))
      .catch((e) => setMsg({ ok: false, text: e.message }))
  }, [])

  const loadSessions = useCallback(() => {
    identityApi.mySessions({ page: sesPage, pageSize: sesPageSize })
      .then((r) => {
        setMySessions(r.data.items || [])
        setSesTotal(r.data.total || 0)
      })
      .catch((e) => setMsg({ ok: false, text: e.message }))
  }, [sesPage, sesPageSize])

  const loadTokens = useCallback(() => {
    identityApi.tokens({ q: tokQ, page: tokPage, pageSize: tokPageSize })
      .then((r) => {
        setTokens(r.data.items || [])
        setTokTotal(r.data.total || 0)
      })
      .catch((e) => setMsg({ ok: false, text: e.message }))
  }, [tokQ, tokPage, tokPageSize])

  useEffect(() => {
    document.title = 'Trung tâm Quyền riêng tư & Định danh Cá nhân — MiniSSO'
    if (tab === 'consent') loadConsent()
    else if (tab === 'mfa') loadMfa()
    else if (tab === 'sessions') loadSessions()
    else if (tab === 'tokens') loadTokens()
  }, [tab, loadConsent, loadMfa, loadSessions, loadTokens])

  const saveConsent = async () => {
    try {
      await consentApi.accept({
        consentProfileAndLogin: tier1,
        consentPreferencesAndAiHistory: tier2,
        policyVersion: '2026.1'
      })
      setMsg({ ok: true, text: 'Đã lưu cập nhật đồng thuận NĐ 13/2023 v2026.1.' })
      loadConsent()
      onConsentUpdated?.()
    } catch (e) {
      setMsg({ ok: false, text: e.message })
    }
  }

  const revokeConsent = async (tier2Only) => {
    const confirmText = tier2Only
      ? 'Tắt đồng thuận Mức 2 (không ghi nhớ tùy chỉnh giao diện & lịch sử AI Chatbot)?'
      : 'Rút lại toàn bộ đồng thuận NĐ 13/2023? Hệ thống sẽ đánh dấu bản ghi đồng thuận là Đã thu hồi.'
    if (!window.confirm(confirmText)) return
    try {
      await consentApi.revoke({ revokeTier2Only: tier2Only })
      setMsg({ ok: true, text: tier2Only ? 'Đã tắt đồng thuận Mức 2.' : 'Đã rút lại toàn bộ đồng thuận.' })
      loadConsent()
      onConsentUpdated?.()
    } catch (e) {
      setMsg({ ok: false, text: e.message })
    }
  }

  const startMfaSetup = async () => {
    try {
      const r = await identityApi.mfaSetup({ friendlyName: 'Authenticator App' })
      setSetupInfo(r.data)
      setMsg({ ok: true, text: 'Đã tạo mã bí mật TOTP. Hãy nhập vào Authenticator và xác minh mã 6 số.' })
    } catch (e) {
      setMsg({ ok: false, text: e.message })
    }
  }

  const verifyEnableMfa = async (e) => {
    e.preventDefault()
    try {
      const r = await identityApi.mfaVerifyEnable(otpCode)
      setRecoveryCodes(r.data.recoveryCodes || [])
      setSetupInfo(null)
      setOtpCode('')
      setMsg({ ok: true, text: 'Đã kích hoạt MFA TOTP thành công! Hãy lưu 8 mã khôi phục bên dưới.' })
      loadMfa()
    } catch (e) {
      setMsg({ ok: false, text: e.message })
    }
  }

  const regenCodes = async () => {
    try {
      const r = await identityApi.mfaRegenerateCodes()
      setRecoveryCodes(r.data.recoveryCodes || [])
      setMsg({ ok: true, text: 'Đã tạo bộ 8 mã khôi phục mới (bộ cũ đã vô hiệu).' })
      loadMfa()
    } catch (e) {
      setMsg({ ok: false, text: e.message })
    }
  }

  const disableMfa = async () => {
    if (!window.confirm('Tắt bảo mật 2 lớp trên tài khoản?')) return
    try {
      await identityApi.mfaDisable(disablePwd)
      setDisablePwd('')
      setRecoveryCodes(null)
      setMsg({ ok: true, text: 'Đã tắt MFA TOTP.' })
      loadMfa()
    } catch (e) {
      setMsg({ ok: false, text: e.message })
    }
  }

  const createToken = async (e) => {
    e.preventDefault()
    try {
      const r = await identityApi.createToken({
        tokenName: newTokenForm.tokenName,
        scopes: newTokenForm.scopes,
        expiresDays: Number(newTokenForm.expiresDays) || 90
      })
      setShowCreateToken(false)
      setNewTokenForm({ tokenName: '', scopes: 'openid profile email', expiresDays: 90 })
      setCreatedPlainToken(r.data.plainTextToken)
      setMsg({ ok: true, text: 'Đã tạo Personal API Token mới.' })
      loadTokens()
    } catch (e) {
      setMsg({ ok: false, text: e.message })
    }
  }

  if (!authUser) {
    return (
      <div className="card" style={{ maxWidth: 520, margin: '36px auto', textAlign: 'center' }}>
        <h2>Yêu cầu Đăng nhập</h2>
        <p className="muted">Vui lòng đăng nhập để quản lý đồng thuận NĐ 13/2023, bảo mật 2 lớp, phiên thiết bị và khóa truy cập cá nhân.</p>
        <Link className="btn" to="/login?returnUrl=/privacy-consent">Đăng nhập ngay</Link>
      </div>
    )
  }

  return (
    <>
      <div className="toolbar">
        <div style={{ flex: 1 }}>
          <h1 style={{ margin: 0 }}>Trung tâm Quyền riêng tư &amp; Bảo mật Cá nhân</h1>
          <div className="muted" style={{ fontSize: 13 }}>
            Tài khoản: <span className="mono">{authUser.email}</span> · Quy định NĐ 13/2023/NĐ-CP &amp; Luật BVDLCN
          </div>
        </div>
        <a className="btn sm teal" href="/api/v1/consent/export?download=1">
          Tải Dữ liệu Cá nhân (JSON)
        </a>
      </div>

      <Flash msg={msg} />

      <div className="tabs">
        <button type="button" className={`tab-btn ${tab === 'consent' ? 'active' : ''}`} onClick={() => setTab('consent')}>
          Đồng thuận NĐ 13/2023
        </button>
        <button type="button" className={`tab-btn ${tab === 'mfa' ? 'active' : ''}`} onClick={() => setTab('mfa')}>
          Bảo mật 2 lớp &amp; Mã khôi phục
        </button>
        <button type="button" className={`tab-btn ${tab === 'sessions' ? 'active' : ''}`} onClick={() => setTab('sessions')}>
          Phiên &amp; Thiết bị của tôi
        </button>
        <button type="button" className={`tab-btn ${tab === 'tokens' ? 'active' : ''}`} onClick={() => setTab('tokens')}>
          Kho khóa truy cập cá nhân
        </button>
      </div>

      {tab === 'consent' && (
        <>
          <div className="grid kpis" style={{ marginBottom: 16 }}>
            <div className="kpi">
              <div className="v" style={{ color: consentData?.hasAcceptedTier1 ? '#16a34a' : '#dc2626', fontSize: 20 }}>
                {consentData?.hasAcceptedTier1 ? 'Đã đồng ý' : consentData?.isRevoked ? 'Đã thu hồi' : 'Chưa xác nhận'}
              </div>
              <div className="l">Mức 1 (Bắt buộc SSO)</div>
              <div className="s">Phiên bản v{consentData?.policyVersion || '2026.1'}</div>
            </div>
            <div className="kpi">
              <div className="v" style={{ color: consentData?.hasAcceptedTier2 ? '#2563eb' : '#64748b', fontSize: 20 }}>
                {consentData?.hasAcceptedTier2 ? 'Đang bật' : 'Đã tắt'}
              </div>
              <div className="l">Mức 2 (Giao diện &amp; AI Chatbot)</div>
              <div className="s">Có thể bật/tắt bất cứ lúc nào</div>
            </div>
            <div className="kpi">
              <div className="v" style={{ fontSize: 20 }}>{(consentData?.history || []).length}</div>
              <div className="l">Lịch sử Ghi nhận Bất biến</div>
              <div className="s">Lưu IP, User-Agent &amp; UTC</div>
            </div>
          </div>

          <div className="card">
            <h2>Cập nhật Tùy chọn Đồng thuận NĐ 13/2023/NĐ-CP</h2>
            <TwoTierConsentBox
              tier1={tier1}
              tier2={tier2}
              onChangeTier1={setTier1}
              onChangeTier2={setTier2}
            />
            <div className="row" style={{ marginTop: 14 }}>
              <button type="button" className="btn" disabled={!tier1} onClick={saveConsent}>
                Lưu Xác nhận Đồng thuận v2026.1
              </button>
              <button type="button" className="btn gray" onClick={() => revokeConsent(true)}>
                Rút lại Mức 2 (Chỉ giữ Mức 1)
              </button>
              <button type="button" className="btn danger" onClick={() => revokeConsent(false)}>
                Rút lại Toàn bộ Đồng thuận
              </button>
            </div>
          </div>

          <div className="card" style={{ padding: 0 }}>
            <div style={{ padding: '14px 16px 8px' }}>
              <h2 style={{ margin: 0 }}>Lịch sử Đồng thuận Cá nhân</h2>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Thời điểm (UTC)</th>
                    <th>Phiên bản</th>
                    <th>Mức 1</th>
                    <th>Mức 2 (AI/UI)</th>
                    <th>IP / Trình duyệt</th>
                    <th>Trạng thái</th>
                  </tr>
                </thead>
                <tbody>
                  {(consentData?.history || []).map((c) => (
                    <tr key={c.id} {...dblRow(setDetail, c)}>
                      <td className="mono">{fmtDateTime(c.acceptedAtUtc)}</td>
                      <td><span className="pill">v{c.policyVersion}</span></td>
                      <td>{c.consentProfileAndLogin ? <Badge text="Đồng ý" css="success" /> : <Badge text="Không" css="danger" />}</td>
                      <td>{c.consentPreferencesAndAiHistory ? <Badge text="Bật" css="info" /> : <Badge text="Tắt" css="secondary" />}</td>
                      <td className="muted" style={{ fontSize: 12 }}>{c.ipAddress || '—'} · {c.userAgent || '—'}</td>
                      <td>
                        {c.revokedAtUtc
                          ? <Badge text={`Thu hồi ${fmtDateTime(c.revokedAtUtc)}`} css="dark" />
                          : <Badge text="Đang hiệu lực" css="success" />}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {tab === 'mfa' && (
        <div className="card">
          <h2>Bảo mật 2 lớp &amp; Mã Khôi phục</h2>
          <div style={{ marginBottom: 14 }}>
            Trạng thái hiện tại:{' '}
            {mfa?.isEnabled
              ? <Badge text={`Đang bật (${mfa.friendlyName})`} css="success" />
              : <Badge text="Chưa kích hoạt" css="warning" />}
            {mfa?.isEnabled && (
              <span className="muted" style={{ marginLeft: 10, fontSize: 13 }}>
                Còn <strong>{mfa.unusedRecoveryCodesCount}</strong> mã khôi phục chưa sử dụng.
              </span>
            )}
          </div>

          {!mfa?.isEnabled && !setupInfo && (
            <button type="button" className="btn" onClick={startMfaSetup}>
              Thiết lập ứng dụng xác thực
            </button>
          )}

          {setupInfo && (
            <div style={{ background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: 10, padding: 14, marginBottom: 14 }}>
              <div style={{ fontWeight: 700, marginBottom: 6 }}>Bước 1: Nhập khóa bí mật vào Google Authenticator / Microsoft Authenticator</div>
              <div className="secret-box">{setupInfo.secretBase32}</div>
              <div className="mono" style={{ fontSize: 11.5, wordBreak: 'break-all', color: '#475569', marginBottom: 12 }}>
                URI: {setupInfo.otpAuthUri}
              </div>
              <form onSubmit={verifyEnableMfa} className="row">
                <input
                  required
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value)}
                  placeholder="Nhập mã OTP 6 chữ số để kích hoạt..."
                />
                <button type="submit" className="btn" style={{ flex: 'none' }}>Xác minh &amp; Bật bảo mật 2 lớp</button>
              </form>
            </div>
          )}

          {mfa?.isEnabled && (
            <div className="row" style={{ marginTop: 10 }}>
              <button type="button" className="btn sky" onClick={regenCodes}>Tạo lại 8 Mã Khôi phục</button>
              <input
                type="password"
                style={{ maxWidth: 220 }}
                value={disablePwd}
                onChange={(e) => setDisablePwd(e.target.value)}
                placeholder="Mật khẩu hiện tại (tùy chọn)"
              />
              <button type="button" className="btn danger" onClick={disableMfa}>Tắt bảo mật 2 lớp</button>
            </div>
          )}

          {recoveryCodes && (
            <div style={{ marginTop: 16, padding: 14, borderRadius: 10, background: '#0f172a', color: '#f8fafc' }}>
              <div style={{ fontWeight: 700, color: '#5eead4', marginBottom: 8 }}>
                Lưu lại 8 Mã Khôi phục (Chỉ hiển thị duy nhất 1 lần):
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 8 }}>
                {recoveryCodes.map((c) => (
                  <div key={c} className="mono" style={{ padding: '6px 10px', background: '#1e293b', borderRadius: 6, textAlign: 'center' }}>{c}</div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'sessions' && (
        <div className="card" style={{ padding: 0 }}>
          <div className="toolbar" style={{ padding: '14px 16px 0' }}>
            <h2 style={{ margin: 0, flex: 1 }}>Thiết bị &amp; Vị trí Đăng nhập của Tôi</h2>
            <button
              type="button"
              className="btn danger sm"
              onClick={async () => {
                const r = await identityApi.revokeOtherSessions()
                setMsg({ ok: true, text: `Đã thu hồi ${r.data.revokedCount} thiết bị khác.` })
                loadSessions()
              }}
            >
              Đăng xuất mọi thiết bị khác
            </button>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Thiết bị / Trình duyệt</th>
                  <th>Vị trí / IP</th>
                  <th>Xác thực</th>
                  <th>Hoạt động cuối</th>
                  <th>Trạng thái</th>
                  <th className="right">Thu hồi</th>
                </tr>
              </thead>
              <tbody>
                {mySessions.map((s) => (
                  <tr key={s.id} {...dblRow(setDetail, s)}>
                    <td>
                      <strong>{s.deviceOsBrowser}</strong>
                      {s.isCurrent && <span className="pill" style={{ marginLeft: 6 }}>Phiên hiện tại</span>}
                      <div className="muted" style={{ fontSize: 11.5 }}>{s.userAgent}</div>
                    </td>
                    <td>
                      <div>{s.geoLocation}</div>
                      <div className="mono muted" style={{ fontSize: 11.5 }}>{s.ipAddress || '—'}</div>
                    </td>
                    <td>{s.mfaVerified ? <Badge text="Đã xác minh 2 lớp" css="success" /> : <Badge text="Mật khẩu" css="info" />}</td>
                    <td className="mono" style={{ fontSize: 12 }}>{fmtDateTime(s.lastActivityAt)}</td>
                    <td>
                      {s.isActive && !s.isExpired
                        ? <Badge text="Đang hoạt động" css="success" />
                        : <Badge text={s.revokedReason || 'Hết hạn'} css="dark" />}
                    </td>
                    <td className="right">
                      {s.isActive && !s.isExpired && (
                        <button
                          type="button"
                          className="btn danger sm"
                          onClick={async () => {
                            await identityApi.revokeMySession(s.id)
                            setMsg({ ok: true, text: 'Đã thu hồi thiết bị.' })
                            loadSessions()
                          }}
                        >
                          Đăng xuất thiết bị
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination
            page={sesPage}
            pageSize={sesPageSize}
            total={sesTotal}
            onPageChange={setSesPage}
            onPageSizeChange={(ps) => { setSesPageSize(ps); setSesPage(1) }}
          />
        </div>
      )}

      {tab === 'tokens' && (
        <>
          <div className="filter-bar">
            <input placeholder="Tìm tên token hoặc scope..." value={tokQ} onChange={(e) => { setTokQ(e.target.value); setTokPage(1) }} />
            <button type="button" className="btn sm" onClick={() => setShowCreateToken(true)}>+ Tạo Personal API Token</button>
          </div>
          <div className="card" style={{ padding: 0 }}>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Tên gợi nhớ</th>
                    <th>Mã khóa (Đã che)</th>
                    <th>Scopes</th>
                    <th>Hết hạn</th>
                    <th>Trạng thái</th>
                    <th className="right">Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {tokens.map((t) => (
                    <tr key={t.id} {...dblRow(setDetail, t)}>
                      <td><strong>{t.tokenName}</strong></td>
                      <td className="mono">{t.tokenMasked}</td>
                      <td className="muted">{t.scopes}</td>
                      <td className="mono" style={{ fontSize: 12 }}>{fmtDateTime(t.expiresAtUtc)}</td>
                      <td>
                        {t.isActive && !t.isExpired
                          ? <Badge text="Hiệu lực" css="success" />
                          : <Badge text="Đã thu hồi" css="dark" />}
                      </td>
                      <td className="right">
                        <div className="actions-cell">
                          {t.isActive && (
                            <button
                              type="button"
                              className="btn gray sm"
                              onClick={async () => {
                                await identityApi.revokeToken(t.id)
                                setMsg({ ok: true, text: 'Đã thu hồi token.' })
                                loadTokens()
                              }}
                            >
                              Thu hồi
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn danger sm"
                            onClick={async () => {
                              await identityApi.deleteToken(t.id)
                              setMsg({ ok: true, text: 'Đã xóa token.' })
                              loadTokens()
                            }}
                          >
                            Xóa
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {tokens.length === 0 && (
                    <tr><td colSpan={6} className="muted" style={{ padding: 24, textAlign: 'center' }}>Chưa có khóa truy cập cá nhân nào.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
            <Pagination
              page={tokPage}
              pageSize={tokPageSize}
              total={tokTotal}
              onPageChange={setTokPage}
              onPageSizeChange={(ps) => { setTokPageSize(ps); setTokPage(1) }}
            />
          </div>

          {showCreateToken && (
            <Modal title="Tạo Personal API Token Mới" onClose={() => setShowCreateToken(false)}>
              <form onSubmit={createToken}>
                <Field label="Tên gợi nhớ *">
                  <input required value={newTokenForm.tokenName} onChange={(e) => setNewTokenForm({ ...newTokenForm, tokenName: e.target.value })} placeholder="CI/CD Sync Script" />
                </Field>
                <div className="row">
                  <Field label="Scopes">
                    <input value={newTokenForm.scopes} onChange={(e) => setNewTokenForm({ ...newTokenForm, scopes: e.target.value })} />
                  </Field>
                  <Field label="Thời hạn (ngày)">
                    <input type="number" min={1} max={365} value={newTokenForm.expiresDays} onChange={(e) => setNewTokenForm({ ...newTokenForm, expiresDays: e.target.value })} />
                  </Field>
                </div>
                <div className="row" style={{ marginTop: 16 }}>
                  <button type="button" className="btn gray" onClick={() => setShowCreateToken(false)}>Hủy</button>
                  <button type="submit" className="btn">Tạo khóa</button>
                </div>
              </form>
            </Modal>
          )}

          {createdPlainToken && (
            <Modal title="Personal API Token (Chỉ hiện 1 lần)" onClose={() => setCreatedPlainToken('')}>
              <p className="muted" style={{ fontSize: 13 }}>
                Sao chép ngay giá trị khóa này — hệ thống chỉ lưu bản mã hóa một chiều và không thể xem lại.
              </p>
              <div className="secret-box">{createdPlainToken}</div>
              <div className="row" style={{ marginTop: 12 }}>
                <button type="button" className="btn" onClick={() => { navigator.clipboard?.writeText(createdPlainToken); setMsg({ ok: true, text: 'Đã sao chép token.' }) }}>
                  Sao chép
                </button>
                <button type="button" className="btn gray" onClick={() => setCreatedPlainToken('')}>Đóng</button>
              </div>
            </Modal>
          )}
        </>
      )}
      <RowDetail title="Chi tiết" item={detail} onClose={() => setDetail(null)} />
    </>
  )
}
