import React, { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AlertTriangle, ArrowLeft, Building2, Eye, EyeOff, Loader2, Lock, Mail, Phone, User, UserPlus } from 'lucide-react'
import { authApi } from '../api'
import { TwoTierConsentBox } from '../components/ConsentBox'
import { Flash } from '../components/Ui'
import { VinaLanguageSwitcher, useVinaI18n } from '../vinacore-ui/index.js'
import { AUTH_SPLIT_CSS, AuthBrandPanel } from './LoginPage.jsx'

export default function RegisterPage() {
  const { t } = useVinaI18n()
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
  const [showPwd, setShowPwd] = useState(false)
  const [fieldErr, setFieldErr] = useState({})
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    document.title = `${t('auth.register.docTitle', 'Đăng ký Tài khoản & Đồng thuận NĐ 13/2023')} — MiniSSO`
  }, [t])

  const up = (k, v) => {
    setForm((prev) => ({ ...prev, [k]: v }))
    if (fieldErr[k]) setFieldErr((p) => ({ ...p, [k]: '' }))
  }

  const submit = async (e) => {
    e.preventDefault()
    setMsg(null)
    const fe = {}
    if (form.password.trim().length < 6) fe.password = t('auth.register.err.pwdMin', 'Mật khẩu tối thiểu 6 ký tự.')
    if (form.password !== form.confirmPassword) fe.confirmPassword = t('auth.register.err.pwdMismatch', 'Mật khẩu xác nhận không khớp.')
    setFieldErr(fe)
    if (!consentTier1) {
      setShowConsentErr(true)
      setMsg({ ok: false, text: t('auth.register.err.consent', 'Bạn bắt buộc phải tích đồng ý Mức 1 (NĐ 13/2023/NĐ-CP) trước khi đăng ký.') })
      return
    }
    if (Object.keys(fe).length) return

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
      setMsg({ ok: true, text: t('auth.register.success', 'Đăng ký thành công! Đang chuyển tới trang đăng nhập...') })
      setTimeout(() => navigate('/login', { replace: true }), 1200)
    } catch (ex) {
      setMsg({ ok: false, text: ex.message || t('auth.register.failed', 'Đăng ký thất bại.') })
    } finally {
      setBusy(false)
    }
  }

  const eyeLabel = showPwd ? t('auth.password.hide', 'Ẩn mật khẩu') : t('auth.password.show', 'Hiện mật khẩu')
  const pwdType = showPwd ? 'text' : 'password'
  const FieldErr = ({ k }) => (fieldErr[k] ? <div className="as-err"><AlertTriangle size={14} />{fieldErr[k]}</div> : null)

  return (
    <div className="auth-split">
      <style>{AUTH_SPLIT_CSS}</style>
      <AuthBrandPanel />
      <main className="as-main">
        <div className="as-top"><VinaLanguageSwitcher /></div>
        <div className="as-center">
          <div className="as-card wide">
            <h1 className="as-title">{t('auth.register.title', 'Tạo tài khoản SSO')}</h1>
            <p className="as-desc">{t('auth.register.desc', 'Khởi tạo định danh SSO tập trung · Tuân thủ bảo vệ dữ liệu cá nhân NĐ 13/2023/NĐ-CP')}</p>

            <Flash msg={msg} />

            <form onSubmit={submit}>
              <div className="as-grid2">
                <div className="as-field">
                  <label htmlFor="reg-name">{t('auth.register.fullName', 'Họ và tên')} *</label>
                  <div className="as-inp">
                    <User size={17} className="lead" />
                    <input id="reg-name" required autoComplete="name" value={form.fullName} onChange={(e) => up('fullName', e.target.value)} placeholder={t('auth.register.fullName.ph', 'Nguyễn Văn An')} />
                  </div>
                </div>
                <div className="as-field">
                  <label htmlFor="reg-phone">{t('auth.register.phone', 'Số điện thoại')}</label>
                  <div className="as-inp">
                    <Phone size={17} className="lead" />
                    <input id="reg-phone" type="tel" autoComplete="tel" value={form.phone} onChange={(e) => up('phone', e.target.value)} placeholder={t('auth.register.phone.ph', '0901234567')} />
                  </div>
                </div>
                <div className="as-field">
                  <label htmlFor="reg-email">{t('auth.email', 'Email')} *</label>
                  <div className="as-inp">
                    <Mail size={17} className="lead" />
                    <input id="reg-email" type="email" required autoComplete="email" value={form.email} onChange={(e) => up('email', e.target.value)} placeholder={t('auth.register.email.ph', 'an.nguyen@company.vn')} />
                  </div>
                </div>
                <div className="as-field">
                  <label htmlFor="reg-tenant">{t('auth.register.tenant', 'Tổ chức / Đại lý')}</label>
                  <div className="as-inp">
                    <Building2 size={17} className="lead" />
                    <input id="reg-tenant" value={form.tenant} onChange={(e) => up('tenant', e.target.value)} placeholder={t('auth.register.tenant.ph', 'VinaCore')} />
                  </div>
                </div>
                <div className="as-field">
                  <label htmlFor="reg-pwd">{t('auth.register.password', 'Mật khẩu')} * ({t('auth.register.pwdHint', '≥ 6 ký tự')})</label>
                  <div className="as-inp">
                    <Lock size={17} className="lead" />
                    <input id="reg-pwd" type={pwdType} required autoComplete="new-password" className={fieldErr.password ? 'invalid' : ''} value={form.password} onChange={(e) => up('password', e.target.value)} placeholder={t('auth.register.password.ph', 'Tối thiểu 6 ký tự')} />
                    <button type="button" className="as-icbtn" onClick={() => setShowPwd((v) => !v)} title={eyeLabel} aria-label={eyeLabel}>
                      {showPwd ? <EyeOff size={17} /> : <Eye size={17} />}
                    </button>
                  </div>
                  <FieldErr k="password" />
                </div>
                <div className="as-field">
                  <label htmlFor="reg-pwd2">{t('auth.register.confirm', 'Xác nhận mật khẩu')} *</label>
                  <div className="as-inp">
                    <Lock size={17} className="lead" />
                    <input id="reg-pwd2" type={pwdType} required autoComplete="new-password" className={fieldErr.confirmPassword ? 'invalid' : ''} value={form.confirmPassword} onChange={(e) => up('confirmPassword', e.target.value)} placeholder={t('auth.register.confirm.ph', 'Nhập lại mật khẩu')} />
                  </div>
                  <FieldErr k="confirmPassword" />
                </div>
              </div>

              <div style={{ marginTop: 6 }}>
                <TwoTierConsentBox
                  tier1={consentTier1}
                  tier2={consentTier2}
                  onChangeTier1={(v) => { setConsentTier1(v); if (v) setShowConsentErr(false) }}
                  onChangeTier2={setConsentTier2}
                  showError={showConsentErr}
                  disabled={busy}
                />
              </div>

              <button type="submit" className="as-submit" style={{ marginTop: 18 }} disabled={!consentTier1 || busy}>
                {busy ? <Loader2 size={18} className="as-spin" /> : <UserPlus size={18} />}
                {busy ? t('auth.register.busy', 'Đang tạo tài khoản...') : t('auth.register.submit', 'Đăng ký Tài khoản SSO')}
              </button>
            </form>

            <div className="as-links">
              <Link to="/login" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><ArrowLeft size={14} />{t('auth.register.backLogin', 'Quay lại Đăng nhập')}</Link>
              <Link to="/portal">{t('auth.portal', 'Cổng Ứng dụng (Portal)')}</Link>
            </div>
          </div>
        </div>
      </main>
    </div>
  )
}
