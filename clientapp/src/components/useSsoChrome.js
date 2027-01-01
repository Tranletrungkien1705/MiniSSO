import { useEffect, useRef } from 'react'

const reactiveControls = 'button.vsky-nav-tab, button.vefx-trigger-btn, button.vsky-hamburger, .vsky-brand, button.btn'

// Bind only the header; pointer movement over tables and forms never enters this path.
export function useSsoChrome(active) {
  const shellRef = useRef(null)
  useEffect(() => {
    if (!active) return
    const header = shellRef.current?.querySelector(':scope > .vsky-topbar')
    if (!header) return
    const allowed = window.matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)')
    let frame = 0, target = null, clientX = 0, clientY = 0
    function paint() {
      frame = 0
      if (!target || !target.isConnected || !allowed.matches || document.hidden || document.documentElement.dataset.vcMicro === 'off') return
      const rect = target.getBoundingClientRect()
      target.style.setProperty('--sso-px', (clientX - rect.left) + 'px')
      target.style.setProperty('--sso-py', (clientY - rect.top) + 'px')
    }
    function move(event) {
      if (event.pointerType === 'touch' || !allowed.matches || document.documentElement.dataset.vcMicro === 'off') return
      target = event.target.closest?.(reactiveControls)
      if (!target || !header.contains(target)) return
      clientX = event.clientX
      clientY = event.clientY
      if (!frame) frame = window.requestAnimationFrame(paint)
    }
    header.addEventListener('pointermove', move, { passive: true })
    return () => {
      header.removeEventListener('pointermove', move)
      window.cancelAnimationFrame(frame)
    }
  }, [active])
  return shellRef
}
