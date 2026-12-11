import React, { useState } from 'react';
import { X } from 'lucide-react';
import { useVinaI18n } from '../i18n/VinaI18nProvider.jsx';

export const VINACORE_CONSENT_POLICY_VERSION = '2026.1';

// `tr` (tuỳ chọn) = hàm t(key, fallback) từ useVinaI18n() để i18n thông báo ngoài component.
const passthrough = (_key, fallback) => fallback;

export function validateVinaConsentState(consentProfileAndLogin, tr = passthrough) {
  if (!consentProfileAndLogin) {
    return {
      valid: false,
      message: tr(
        'consent.vina.tier1Required',
        'Bạn cần tích xác nhận đồng ý lưu trữ thông tin cá nhân bắt buộc (Mức 1 theo NĐ 13/2023/NĐ-CP) trước khi tiếp tục.'
      )
    };
  }
  return { valid: true, message: null };
}

export async function submitVinaConsent(apiBase = '', payload, tr = passthrough) {
  const check = validateVinaConsentState(payload?.consentProfileAndLogin, tr);
  if (!check.valid) {
    throw new Error(check.message);
  }
  const res = await fetch(`${apiBase}/api/v1/consent/accept`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(payload)
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || tr('consent.vina.saveFailed', 'Không thể lưu xác nhận đồng thuận NĐ 13/2023.'));
  }
  return res.json();
}

export function VinaConsentCheckbox({
  consentProfileAndLogin = false,
  consentPreferencesAndAiHistory = false,
  onChangeTier1,
  onChangeTier2,
  onChange,
  showError = false,
  policyVersion = VINACORE_CONSENT_POLICY_VERSION,
  disabled = false
}) {
  const { t } = useVinaI18n();
  const [policyModalOpen, setPolicyModalOpen] = useState(false);

  const handleTier1 = (checked) => {
    onChangeTier1?.(checked);
    onChange?.({
      consentProfileAndLogin: checked,
      consentPreferencesAndAiHistory
    });
  };

  const handleTier2 = (checked) => {
    onChangeTier2?.(checked);
    onChange?.({
      consentProfileAndLogin,
      consentPreferencesAndAiHistory: checked
    });
  };

  return (
    <div className={`vc-consent-box ${showError && !consentProfileAndLogin ? 'vc-consent-error' : ''}`}>
      <label className="vc-consent-row">
        <input
          type="checkbox"
          checked={Boolean(consentProfileAndLogin)}
          onChange={(e) => handleTier1(e.target.checked)}
          disabled={disabled}
          required
          aria-required="true"
        />
        <span>
          <span className="vc-consent-badge vc-consent-badge-req req">{t('consent.tier1Badge', 'Bắt buộc · Mức 1')}</span>
          {t('consent.vina.tier1Text', 'Tôi đồng ý cho hệ thống lưu trữ và sử dụng thông tin cá nhân (Họ tên, Email, Số điện thoại, Vai trò công việc và thông tin phiên đăng nhập) để khởi tạo tài khoản, xác thực đăng nhập một lần (SSO) và phục vụ vận hành nghiệp vụ theo Nghị định 13/2023/NĐ-CP.')}
        </span>
      </label>

      <label className="vc-consent-row">
        <input
          type="checkbox"
          checked={Boolean(consentPreferencesAndAiHistory)}
          onChange={(e) => handleTier2(e.target.checked)}
          disabled={disabled}
        />
        <span>
          <span className="vc-consent-badge vc-consent-badge-opt opt">{t('consent.tier2Badge', 'Tùy chọn · Mức 2')}</span>
          {t('consent.vina.tier2Text', 'Cho phép ghi nhớ tùy chỉnh giao diện (ngôn ngữ, bộ lọc, chế độ hiển thị) và lịch sử hội thoại trợ lý AI Copilot theo tài khoản của tôi.')}
        </span>
      </label>

      {showError && !consentProfileAndLogin ? (
        <div role="alert" style={{ color: '#b91c1c', fontSize: '12.5px', fontWeight: 600 }}>
          {t('consent.vina.tier1Error', 'Vui lòng tích đồng ý Mức 1 trước khi Đăng ký / Tiếp tục.')}
        </div>
      ) : null}

      <button
        type="button"
        className="vc-consent-policy-link"
        onClick={() => setPolicyModalOpen(true)}
      >
        {t('consent.vina.viewPolicy', 'Xem chi tiết Chính sách Lưu trữ Dữ liệu')} (v{policyVersion})
      </button>

      {policyModalOpen ? (
        <div
          className="vc-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={t('consent.vina.policyAria', 'Chính sách Bảo vệ Dữ liệu Cá nhân NĐ 13/2023')}
          onClick={() => setPolicyModalOpen(false)}
        >
          <div className="vc-modal" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <h3 style={{ margin: 0, fontSize: '17px', color: '#0f172a' }}>
                {t('consent.vina.policyTitle', 'Chính sách Bảo vệ Dữ liệu Cá nhân')} (v{policyVersion})
              </h3>
              <button
                type="button"
                className="vc-btn"
                onClick={() => setPolicyModalOpen(false)}
                aria-label={t('consent.vina.closePolicy', 'Đóng chính sách')}
              >
                <X size={14} aria-hidden="true" /> {t('ui.close', 'Đóng')}
              </button>
            </div>
            <div style={{ fontSize: '13.5px', lineHeight: 1.55, color: '#334155', display: 'grid', gap: '10px' }}>
              <p style={{ margin: 0 }}>
                <strong>{t('consent.legalBasis', 'Căn cứ pháp lý:')}</strong> {t('consent.vina.legalText', 'Nghị định 13/2023/NĐ-CP về Bảo vệ dữ liệu cá nhân.')}
              </p>
              <div>
                <strong>{t('consent.vina.s1Title', '1. Dữ liệu được thu thập & lưu trữ:')}</strong>
                <ul style={{ margin: '4px 0 0 18px', padding: 0 }}>
                  <li>{t('consent.vina.s1a', 'Họ và tên, Email, Số điện thoại công việc, Vai trò & Đơn vị trực thuộc.')}</li>
                  <li>{t('consent.vina.s1b', 'Nhật ký xác thực phiên (thời điểm UTC, địa chỉ IP, User-Agent).')}</li>
                  <li>{t('consent.vina.s1c', 'Tùy chọn giao diện & lịch sử hội thoại Copilot (chỉ lưu khi người dùng bật Mức 2).')}</li>
                </ul>
              </div>
              <div>
                <strong>{t('consent.s2Title', '2. Thời hạn lưu trữ:')}</strong> {t('consent.vina.s2Text', 'Trong suốt thời gian tài khoản hoạt động và tối đa 12 tháng sau khi nhận yêu cầu hủy/xóa trừ trường hợp pháp luật kế toán - thuế yêu cầu lưu giữ chứng từ.')}
              </div>
              <div>
                <strong>{t('consent.s3Title', '3. Quyền của chủ thể dữ liệu:')}</strong> {t('consent.vina.s3Text', 'Bạn có thể xem lại trạng thái đồng thuận, xuất bản sao dữ liệu cá nhân, hoặc tắt Mức 2 / rút lại đồng thuận bất cứ lúc nào.')} (<code>/api/v1/consent/export</code>)
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
