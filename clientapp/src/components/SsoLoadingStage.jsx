import React from 'react'
import './sso-shell.css'

// No timer, auth request or fabricated percentage: the caller owns the pending state.
export default function SsoLoadingStage({ label, scene = 'session', full = false }) {
  return (
    <div className={`sso-wait ${full ? 'sso-wait--full' : 'sso-wait--inline'}`} data-scene={scene}>
      <div className="sso-wait__signal" role="status" aria-live="polite" aria-atomic="true">
        <svg className="sso-wait__mark" viewBox="0 0 80 80" aria-hidden="true" focusable="false">
          <circle className="sso-wait__track" cx="40" cy="40" r="32" />
          <circle className="sso-wait__arc" cx="40" cy="40" r="32" strokeDasharray="47 154" />
          {scene === 'session' ? (
            <g className="sso-wait__symbol">
              <path d="M40 22c5 4 9 5 15 6v12c0 8-6 14-15 18-9-4-15-10-15-18V28c6-1 10-2 15-6Z" />
              <path d="M40 35v9" /><circle cx="40" cy="34.5" r="2" />
            </g>
          ) : (
            <g className="sso-wait__symbol">
              <path d="M26 28h28M26 40h28M26 52h28" />
              <path className="sso-wait__node" d="M34 25v6m12 6v6m-11 6v6" />
            </g>
          )}
        </svg>
        <div className="sso-wait__copy"><strong>MiniSSO</strong><p>{label}</p></div>
      </div>
    </div>
  )
}
