import React, { useState } from 'react'

export const POLICY_VERSION = '2026.1'

export function ConsentPolicyModal({ onClose }) {
  return (
    <div
      className="modal-bg"
      role="dialog"
      aria-modal="true"
      aria-label="Chính sách Bảo vệ Dữ liệu Cá nhân v2026.1"
      onClick={onClose}
    >
      <div className="modal" style={{ maxWidth: 600 }} onClick={(e) => e.stopPropagation()}>
        <div className="row" style={{ marginBottom: 12 }}>
          <h2 style={{ flex: 1, margin: 0 }}>Chính sách Bảo vệ Dữ liệu (v{POLICY_VERSION})</h2>
          <button type="button" className="btn gray sm" style={{ flex: 'none' }} onClick={onClose}>Đóng</button>
        </div>
        <div style={{ fontSize: 13.5, lineHeight: 1.55, color: '#334155', display: 'grid', gap: 10 }}>
          <p style={{ margin: 0 }}>
            <strong>Căn cứ pháp lý:</strong> Nghị định 13/2023/NĐ-CP về Bảo vệ Dữ liệu Cá nhân &amp; Luật BVDLCN 91/2025/QH15.
          </p>
          <div>
            <strong>1. Phạm vi dữ liệu thu thập &amp; lưu trữ:</strong>
            <ul style={{ margin: '4px 0 0 18px', padding: 0 }}>
              <li>Họ tên, Email, Số điện thoại, Vai trò công việc và Tổ chức (Tenant) phục vụ xác thực SSO.</li>
              <li>Nhật ký phiên đăng nhập (Thời điểm UTC, Địa chỉ IP, Thiết bị / Trình duyệt) bảo vệ an toàn tài khoản.</li>
              <li>Tùy chỉnh giao diện &amp; lịch sử hội thoại trợ lý AI Chatbot (chỉ lưu khi người dùng tích <strong>Mức 2</strong>).</li>
            </ul>
          </div>
          <div>
            <strong>2. Thời hạn lưu trữ:</strong> Lưu trữ trong suốt thời gian tài khoản hoạt động và tối đa 12 tháng sau khi nhận yêu cầu hủy/xóa (trừ nhật ký an ninh lưu ẩn danh 24 tháng theo NĐ 53/2022/NĐ-CP).
          </div>
          <div>
            <strong>3. Quyền của chủ thể dữ liệu:</strong> Bạn có thể xem lại trạng thái đồng thuận, xuất bản sao dữ liệu cá nhân JSON, tắt Mức 2 hoặc rút lại đồng thuận bất kỳ lúc nào tại <strong>Trung tâm Quyền riêng tư (/privacy-consent)</strong>.
          </div>
        </div>
      </div>
    </div>
  )
}

export function TwoTierConsentBox({
  tier1,
  tier2,
  onChangeTier1,
  onChangeTier2,
  showError = false,
  disabled = false
}) {
  const [policyOpen, setPolicyOpen] = useState(false)

  return (
    <div className={`vc-consent-box ${showError && !tier1 ? 'vc-consent-error' : ''}`}>
      <label className="vc-consent-row">
        <input
          type="checkbox"
          checked={Boolean(tier1)}
          onChange={(e) => onChangeTier1(e.target.checked)}
          disabled={disabled}
          required
          aria-required="true"
        />
        <span>
          <span className="vc-consent-badge req">Bắt buộc · Mức 1</span>
          Tôi đồng ý cho hệ thống lưu trữ Họ tên, Email, Số điện thoại, Vai trò công việc và thông tin phiên đăng nhập để xác thực SSO &amp; vận hành theo <strong>NĐ 13/2023/NĐ-CP</strong>.
        </span>
      </label>

      <label className="vc-consent-row">
        <input
          type="checkbox"
          checked={Boolean(tier2)}
          onChange={(e) => onChangeTier2(e.target.checked)}
          disabled={disabled}
        />
        <span>
          <span className="vc-consent-badge opt">Tùy chọn · Mức 2</span>
          Tôi đồng ý ghi nhớ tùy chỉnh giao diện và lịch sử hội thoại trợ lý AI Chatbot trên hệ thống.
        </span>
      </label>

      {showError && !tier1 && (
        <div role="alert" style={{ color: '#b91c1c', fontSize: 12.5, fontWeight: 600 }}>
          Vui lòng tích đồng ý Mức 1 (Bắt buộc) trước khi tiếp tục.
        </div>
      )}

      <button type="button" className="vc-consent-policy-link" onClick={() => setPolicyOpen(true)}>
        Xem Chính sách Bảo vệ Dữ liệu v{POLICY_VERSION}
      </button>

      {policyOpen && <ConsentPolicyModal onClose={() => setPolicyOpen(false)} />}
    </div>
  )
}
