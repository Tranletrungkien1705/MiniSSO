import React, { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { Check, EyeOff, Hourglass, KeyRound, LogOut, RefreshCw } from 'lucide-react'
import { useVinaI18n } from '../vinacore-ui/index.js'

const IC = { size: 16, strokeWidth: 1.85, 'aria-hidden': true }

/** Màn cho tài khoản tự đăng ký chưa được quản trị gán tổ chức: chưa mở được app khác, vẫn quản lý được hồ sơ của mình. */
export default function PendingAccess({ user, onRecheck, onLogout }) {
  const { t } = useVinaI18n()
  useEffect(() => {
    window.addEventListener('focus', onRecheck)
    return () => window.removeEventListener('focus', onRecheck)
  }, [onRecheck])

  const steps = [
    ['done', t('pending.step1', 'Đã tạo tài khoản'), user.email],
    ['now', t('pending.step2', 'Quản trị gán công ty và vai trò'), t('pending.step2_note', 'Đang chờ')],
    ['next', t('pending.step3', 'Mở các ứng dụng được cấp'), t('pending.step3_note', 'Không cần đăng nhập lại')]
  ]
  return (
    <section className="card pending-access">
      <span className="pa-badge"><Hourglass size={26} strokeWidth={1.75} aria-hidden="true" /></span>
      <h1>{t('pending.title', 'Đang chờ quản trị cấp quyền')}</h1>
      <p className="muted">{t('pending.desc', 'Tài khoản của bạn chưa thuộc công ty nào nên chưa mở được ứng dụng. Hãy báo email bên dưới cho quản trị viên của công ty bạn.')}</p>
      <ol>
        {steps.map(([state, label, note]) => (
          <li key={label} className={state} aria-current={state === 'now' ? 'step' : undefined}>
            <i>{state === 'done' && <Check size={14} strokeWidth={3} aria-hidden="true" />}</i>
            <span><strong>{label}</strong><small>{note}</small></span>
          </li>
        ))}
      </ol>
      <div className="row" style={{ justifyContent: 'center' }}>
        <button type="button" className="btn" onClick={onRecheck}><RefreshCw {...IC} />{t('pending.recheck', 'Kiểm tra lại')}</button>
        <Link className="btn ghost" to="/identity-hub"><KeyRound {...IC} />{t('pending.profile', 'Hồ sơ và xác thực')}</Link>
        <Link className="btn ghost" to="/privacy-consent"><EyeOff {...IC} />{t('pending.privacy', 'Quyền riêng tư')}</Link>
        <button type="button" className="btn gray" onClick={onLogout}><LogOut {...IC} />{t('common.logout', 'Đăng xuất')}</button>
      </div>
    </section>
  )
}
