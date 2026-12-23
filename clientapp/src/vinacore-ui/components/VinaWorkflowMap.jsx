import React, { useMemo, useState } from 'react';

/**
 * Luồng Nghiệp Vụ Trực Quan dạng dải mũi tên liên tiếp (Bước 1 -> Bước 2 -> ... -> Bước N).
 * - Gọn gàng, 1 hàng mũi tên nối tiếp rõ ràng, không hiện khối thừa "Bước trước / Bước tiếp" mặc định.
 * - Bấm một bước để xem chi tiết ngay bên dưới, rồi "Mở bước" để vào màn hình thao tác.
 */
export function VinaWorkflowMap({
  title = 'Luồng Nghiệp vụ',
  subtitle = '',
  steps = [],
  activeStepId = null,
  onSelectStep = null,
  defaultCollapsed = false,
  compact = false,
}) {
  const storageKey = `vc_wf_arrow_${String(title || 'default').slice(0, 48)}`;
  const [selectedRole, setSelectedRole] = useState('ALL');
  const [pickedId, setPickedId] = useState(null);
  const [collapsed, setCollapsed] = useState(() => {
    try {
      const saved = window.localStorage.getItem(storageKey);
      if (saved === '1') return true;
      if (saved === '0') return false;
    } catch {}
    return Boolean(defaultCollapsed);
  });

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try { window.localStorage.setItem(storageKey, next ? '1' : '0'); } catch {}
      return next;
    });
  };

  const roles = useMemo(() => {
    const set = new Set();
    for (const s of steps) {
      if (Array.isArray(s.roles)) {
        s.roles.forEach((r) => r && set.add(r));
      } else if (s.role) {
        String(s.role)
          .split(/[,/·]/)
          .map((x) => x.trim())
          .filter(Boolean)
          .forEach((r) => set.add(r));
      }
    }
    return ['ALL', ...Array.from(set)];
  }, [steps]);

  const visibleSteps = useMemo(() => {
    if (selectedRole === 'ALL') return steps;
    return steps.filter((s) => {
      if (Array.isArray(s.roles)) return s.roles.includes(selectedRole);
      return String(s.role || '').includes(selectedRole);
    });
  }, [steps, selectedRole]);

  const activeIndex = useMemo(() => {
    const idx = visibleSteps.findIndex((s) => s.id === activeStepId || s.tabKey === activeStepId);
    return idx >= 0 ? idx : 0;
  }, [visibleSteps, activeStepId]);

  const pickedIndex = visibleSteps.findIndex((s) => (s.id || s.title) === pickedId);
  const shownIndex = pickedIndex >= 0 ? pickedIndex : activeIndex;
  const shown = visibleSteps[shownIndex];

  if (!steps || steps.length === 0) return null;

  return (
    <section
      className={`vc-wf-card vc-wf-arrow-strip ${compact ? 'vc-wf-compact' : ''} ${collapsed ? 'vc-wf-collapsed' : ''}`}
      aria-label={title}
    >
      <div className="vc-wf-header">
        <div className="vc-wf-title-wrap">
          <div className="vc-wf-eyebrow">
            <span className="vc-wf-dot" aria-hidden="true" />
            <span>{/bước\)/i.test(title) ? title : `${title} (${steps.length} bước)`}</span>
          </div>
          {!collapsed && subtitle && <p className="vc-wf-subtitle">{subtitle}</p>}
        </div>

        <div className="vc-wf-header-actions">
          {!collapsed && roles.length > 2 && (
            <select
              className="vc-wf-role-select"
              value={selectedRole}
              onChange={(e) => setSelectedRole(e.target.value)}
              aria-label="Lọc luồng theo vai trò"
            >
              {roles.map((r) => (
                <option key={r} value={r}>
                  {r === 'ALL' ? `Tất cả vai trò (${steps.length})` : r}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            className="vc-wf-toggle-btn"
            onClick={toggleCollapsed}
            aria-expanded={!collapsed}
          >
            {collapsed ? 'Hiện luồng ▾' : 'Thu gọn ▴'}
          </button>
        </div>
      </div>

      {!collapsed && (
        <>
          <ol className="vc-wf-line" aria-label="Các bước quy trình liên tiếp">
            {visibleSteps.map((step, idx) => {
              const count = step.count ?? step.pendingCount;
              return (
                <li key={step.id || step.title || idx} className={`vc-wf-line-item ${idx < activeIndex ? 'done' : ''} ${idx === shownIndex ? 'shown' : ''}`}>
                  <button
                    type="button"
                    className="vc-wf-chain-node"
                    aria-current={idx === activeIndex ? 'step' : undefined}
                    aria-pressed={idx === shownIndex}
                    onClick={() => setPickedId(step.id || step.title)}
                  >
                    <span className="vc-wf-chain-no">{step.stepNo || idx + 1}</span>
                    <span className="vc-wf-chain-title">{step.title}</span>
                    {Number(count) > 0 && <span className="vc-wf-chain-badge">{count}</span>}
                  </button>
                </li>
              );
            })}
          </ol>
          {shown && (
            <div className="vc-wf-detail" key={shown.id || shown.title}>
              <p className="vc-wf-chain-sub">{shown.subtitle || shown.title}</p>
              <div className="vc-wf-branch-row">
                {(shown.passLabel || shown.onPass?.label) && (
                  <button
                    type="button"
                    className="vc-wf-branch-pill is-pass"
                    onClick={() => onSelectStep?.({ ...shown, route: shown.onPass?.route || shown.passRoute || shown.route })}
                  >
                    Đạt: {shown.passLabel || shown.onPass?.label}
                  </button>
                )}
                {(shown.failRoute || shown.onFail?.route) && (
                  <button
                    type="button"
                    className="vc-wf-branch-pill is-fail"
                    onClick={() => onSelectStep?.({ ...shown, route: shown.failRoute || shown.onFail?.route })}
                  >
                    Không đạt: {shown.failLabel || shown.onFail?.label || 'Xử lý lỗi'}
                  </button>
                )}
                <button type="button" className="vc-wf-open" onClick={() => onSelectStep?.(shown)}>
                  Mở bước {shown.stepNo || shownIndex + 1} →
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
