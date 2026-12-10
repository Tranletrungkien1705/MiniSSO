import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

const STORAGE_LANG_KEY = 'vc_lang';
const CACHE_PREFIX = 'vc_i18n_cache_v1_';
const CONFIG_CACHE_KEY = 'vc_sys_config_cache_v1';
const CACHE_TTL_MS = 5 * 60 * 1000;

const I18nContext = createContext({
  lang: 'vi',
  setLang: () => {},
  t: (_key, fallback) => fallback || '',
  config: {},
  refreshI18n: async () => {},
});

function resolveSsoApiOrigin(ssoOrigin) {
  if (ssoOrigin) return String(ssoOrigin).replace(/\/+$/, '');
  if (typeof window !== 'undefined') {
    const h = window.location.hostname;
    const isLocalSso = (h === '127.0.0.1' || h === 'localhost') && window.location.port === '5099';
    if (h.includes('minisso') || isLocalSso) return '';
  }
  return 'https://minisso-pw2f.onrender.com';
}

export function VinaI18nProvider({ children, ssoOrigin = '', defaultLang = 'vi' }) {
  const [lang, setLangState] = useState(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_LANG_KEY);
      if (saved === 'vi' || saved === 'en') return saved;
    } catch {}
    return defaultLang;
  });

  const [messages, setMessages] = useState(() => {
    try {
      const savedLang = window.localStorage.getItem(STORAGE_LANG_KEY) || defaultLang;
      const raw = window.sessionStorage.getItem(CACHE_PREFIX + savedLang);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.ts && Date.now() - parsed.ts < CACHE_TTL_MS && parsed.messages) {
          return parsed.messages;
        }
      }
    } catch {}
    return {};
  });

  const [config, setConfig] = useState(() => {
    try {
      const raw = window.sessionStorage.getItem(CONFIG_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.ts && Date.now() - parsed.ts < CACHE_TTL_MS && parsed.config) {
          return parsed.config;
        }
      }
    } catch {}
    return {};
  });

  const base = resolveSsoApiOrigin(ssoOrigin);

  const loadAll = useCallback(async (targetLang, bypassCache = false) => {
    const code = targetLang === 'en' ? 'en' : 'vi';
    try {
      if (!bypassCache) {
        const cached = window.sessionStorage.getItem(CACHE_PREFIX + code);
        if (cached) {
          const parsed = JSON.parse(cached);
          if (parsed && parsed.ts && Date.now() - parsed.ts < CACHE_TTL_MS && parsed.messages) {
            setMessages(parsed.messages);
          }
        }
      }
      const res = await fetch(`${base}/api/v1/i18n/${code}`, { credentials: 'omit' });
      if (res.ok) {
        const data = await res.json();
        if (data && data.messages) {
          setMessages(data.messages);
          try {
            window.sessionStorage.setItem(CACHE_PREFIX + code, JSON.stringify({ ts: Date.now(), messages: data.messages }));
          } catch {}
        }
      }
    } catch {}

    try {
      const resCfg = await fetch(`${base}/api/v1/system/config`, { credentials: 'omit' });
      if (resCfg.ok) {
        const dataCfg = await resCfg.json();
        if (dataCfg && dataCfg.config) {
          setConfig(dataCfg.config);
          try {
            window.sessionStorage.setItem(CONFIG_CACHE_KEY, JSON.stringify({ ts: Date.now(), config: dataCfg.config }));
          } catch {}
        }
      }
    } catch {}
  }, [base]);

  useEffect(() => {
    if (typeof document !== 'undefined') document.documentElement.lang = lang;
    loadAll(lang, false);
  }, [lang, loadAll]);

  const setLang = useCallback((nextLang) => {
    const code = nextLang === 'en' ? 'en' : 'vi';
    setLangState(code);
    try { window.localStorage.setItem(STORAGE_LANG_KEY, code); } catch {}
  }, []);

  const refreshI18n = useCallback(async () => {
    try {
      window.sessionStorage.removeItem(CACHE_PREFIX + 'vi');
      window.sessionStorage.removeItem(CACHE_PREFIX + 'en');
      window.sessionStorage.removeItem(CONFIG_CACHE_KEY);
    } catch {}
    await loadAll(lang, true);
  }, [lang, loadAll]);

  const t = useCallback((key, fallback = '') => {
    if (key && messages && Object.prototype.hasOwnProperty.call(messages, key) && messages[key]) {
      return messages[key];
    }
    return fallback || key || '';
  }, [messages]);

  const value = useMemo(() => ({ lang, setLang, t, config, refreshI18n }), [lang, setLang, t, config, refreshI18n]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useVinaI18n() {
  return useContext(I18nContext);
}

/**
 * Nút chuyển ngôn ngữ VI / EN gắn trực tiếp lên Topbar (dùng chung cho toàn bộ 39 ứng dụng).
 */
export function VinaLanguageSwitcher({ style = null }) {
  const { lang, setLang } = useVinaI18n();
  return (
    <div
      role="group"
      aria-label="Chuyển ngôn ngữ / Switch language"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        border: '1px solid #cbd5e1',
        borderRadius: 8,
        overflow: 'hidden',
        background: '#f8fafc',
        fontSize: 12,
        fontWeight: 700,
        ...(style || {}),
      }}
    >
      <button
        type="button"
        onClick={() => setLang('vi')}
        aria-pressed={lang === 'vi'}
        style={{
          border: 'none',
          padding: '5px 9px',
          cursor: 'pointer',
          background: lang === 'vi' ? '#0f766e' : 'transparent',
          color: lang === 'vi' ? '#ffffff' : '#334155',
          fontWeight: 700,
          fontSize: 12,
        }}
      >
        VI
      </button>
      <button
        type="button"
        onClick={() => setLang('en')}
        aria-pressed={lang === 'en'}
        style={{
          border: 'none',
          padding: '5px 9px',
          cursor: 'pointer',
          background: lang === 'en' ? '#0f766e' : 'transparent',
          color: lang === 'en' ? '#ffffff' : '#334155',
          fontWeight: 700,
          fontSize: 12,
        }}
      >
        EN
      </button>
    </div>
  );
}
