import React, { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { authApi } from '../api'
import { TwoTierConsentBox } from '../components/ConsentBox'
import { Flash } from '../components/Ui'

export default function RegisterPage() {
  const navigate = useNavigate()
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    tenant: 'VinaCore',
    password: '',
    confirmPassword: ''
  })
  const [consentTier1, setConsentTier1] = useState(false)
  const [consentTier2, setConsentTier2] = useState(false)
  const [showConsentErr, setShowConsentErr] = useState(false)
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    document.title = 'Đăng ký Tài khoản & Đồng thuận NĐ 13/2023 — MiniSSO'
  }, [])

  const up = (k, v) => setForm((prev) => ({ ...prev, [k]: v }))

  const submit = async (e) => {
    e.preventDefault()
    setMsg(null)
    if (!consentTier1) {
      setShowConsentErr(true)
      setMsg({ ok: false, text: 'Bạn bắt buộc phải tích đồng ý Mức 1 (NĐ 13/2023/NĐ-CP) trước khi đăng ký.' })
      return
    }
    if (form.password.trim().length < 6) {
      setMsg({ ok: false, text: 'Mật khẩu tối thiểu 6 ký tự.' })
      return
    }
    if (form.password !== form.confirmPassword) {
      setMsg({ ok: false, text: 'Mật khẩu xác nhận không khớp.' })
      return
    }

    setBusy(true)
    try {
      await authApi.register({
        fullName: form.fullName,
        email: form.email,
        phone: form.phone,
        tenant: form.tenant,
        password: form.password,
        consentProfileAndLogin: consentTier1,
        consentPreferencesAndAiHistory: consentTier2,
        policyVersion: '2026.1'
      })
      setMsg({ ok: true, text: 'Đăng ký thành công! Đang chuyển tới trang đăng nhập...' })
      setTimeout(() => navigate('/login', { replace: true }), 1200)
    } catch (ex) {
      setMsg({ ok: false, text: ex.message || 'Đăng ký thất bại.' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-box" style={{ maxWidth: 520 }}>
        <div className="auth-brand">🛡️ Đăng ký <span>MiniSSO</span></div>
        <p className="muted" style={{ fontSize: 13.5, marginTop: 0, marginBottom: 16 }}>
          Khởi tạo định danh SSO tập trung · Tuân thủ bảo vệ dữ liệu cá nhân NĐ 13/2023/NĐ-CP
        </p>

        <Flash msg={msg} />

        <form onSubmit={submit}>
          <div className="row">
            <div style={{ flex: 1 }}>
              <label htmlFor="reg-name">Họ và tên *</label>
              <input id="reg-name" required value={form.fullName} onChange={(e) => up('fullName', e.target.value)} placeholder="Nguyễn Văn An" />
            </div>
            <div style={{ flex: 1 }}>
              <label htmlFor="reg-phone">Số điện thoại</label>
              <input id="reg-phone" value={form.phone} onChange={(e) => up('phone', e.target.value)} placeholder="0901234567" />
            </div>
          </div>

          <div className="row">
            <div style={{ flex: 1 }}>
              <label htmlFor="reg-email">Email *</label>
              <input id="reg-email" type="email" required value={form.email} onChange={(e) => up('email', e.target.value)} placeholder="an.nguyen@company.vn" />
            </div>
            <div style={{ flex: 1 }}>
              <label htmlFor="reg-tenant">Tổ chức / Đại lý</label>
              <input id="reg-tenant" value={form.tenant} onChange={(e) => up('tenant', e.target.value)} placeholder="VinaCore" />
            </div>
          </div>

          <div className="row">
            <div style={{ flex: 1 }}>
              <label htmlFor="reg-pwd">Mật khẩu * (≥ 6 ký tự)</label>
              <input id="reg-pwd" type="password" required value={form.password} onChange={(e) => up('password', e.target.value)} placeholder="••••••••" />
            </div>
            <div style={{ flex: 1 }}>
              <label htmlFor="reg-pwd2">Xác nhận mật khẩu *</label>
              <input id="reg-pwd2" type="password" required value={form.confirmPassword} onChange={(e) => up('confirmPassword', e.target.value)} placeholder="••••••••" />
            </div>
          </div>

          <div style={{ marginTop: 14 }}>
            <TwoTierConsentBox
              tier1={consentTier1}
              tier2={consentTier2}
              onChangeTier1={(v) => { setConsentTier1(v); if (v) setShowConsentErr(false) }}
              onChangeTier2={setConsentTier2}
              showError={showConsentErr}
              disabled={busy}
            />
          </div>

          <button
            type="submit"
            className="btn"
            style={{ width: '100%', marginTop: 16, padding: '11px 16px' }}
            disabled={!consentTier1 || busy}
          >
            {busy ? 'Đang tạo tài khoản...' : 'Đăng ký Tài khoản SSO'}
          </button>
        </form>

        <div style={{ marginTop: 16, paddingTop: 14, borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, fontSize: 13 }}>
          <Link to="/login">← Quay lại Đăng nhập</Link>
          <Link to="/portal">Cổng Ứng dụng (Portal)</Link>
        </div>
      </div>
    </div>
  )
}
