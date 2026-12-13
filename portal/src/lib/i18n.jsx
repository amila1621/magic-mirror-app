// Portal languages: English and Finnish. A tiny layer, no dependency.
//
// The current language lives in this module so plain functions (format.js,
// errorText) can read it. The provider keys the app on the language, so a
// switch re-renders every page with the new strings: module-level `t` calls
// made during render always see the current language.

import { Fragment, cloneElement, createContext, isValidElement, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import en from '../i18n/en.js';
import fi from '../i18n/fi.js';

export const DICTIONARIES = { en, fi };
export const LANGUAGES = [
  { code: 'en', label: 'English', short: 'EN' },
  { code: 'fi', label: 'Suomi', short: 'FI' },
];
const STORAGE_KEY = 'mm_portal_lang';
const LOCALES = { en: 'en-GB', fi: 'fi-FI' };

function initialLanguage() {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved && DICTIONARIES[saved]) return saved;
  } catch {
    // Storage blocked: fall through to the browser language.
  }
  if (typeof navigator !== 'undefined' && /^fi\b/i.test(navigator.language || '')) return 'fi';
  return 'en';
}

let current = typeof window === 'undefined' ? 'en' : initialLanguage();

export function getLanguage() {
  return current;
}

/** The Intl locale for numbers and dates in the current language. */
export function locale() {
  return LOCALES[current] || LOCALES.en;
}

/** For tests and the provider. */
export function setLanguageNow(code) {
  if (DICTIONARIES[code]) current = code;
}

function lookup(key, vars) {
  const dict = DICTIONARIES[current] || en;
  if (vars && typeof vars.count === 'number') {
    const form = vars.count === 1 ? `${key}_one` : `${key}_other`;
    if (dict[form] !== undefined) return dict[form];
    if (en[form] !== undefined) return en[form];
  }
  if (dict[key] !== undefined) return dict[key];
  if (en[key] !== undefined) return en[key];
  return key;
}

/**
 * t('nav.overview') -> string. {name} placeholders take vars.name.
 * When any var is a React element the result is an array of nodes, so a
 * sentence keeps its own word order with markup inside it.
 */
export function t(key, vars) {
  const text = lookup(key, vars);
  if (!vars) return text;
  const parts = text.split(/(\{\w+\})/);
  const rich = Object.values(vars).some((v) => isValidElement(v));
  const out = parts.map((part) => {
    const m = /^\{(\w+)\}$/.exec(part);
    if (!m || !(m[1] in vars)) return part;
    const value = vars[m[1]];
    // A numeric {count} picks the plural form and shows in the locale's digits.
    return m[1] === 'count' && typeof value === 'number' ? new Intl.NumberFormat(locale()).format(value) : value;
  });
  if (!rich) return out.join('');
  return out.map((node, i) =>
    isValidElement(node) ? cloneElement(node, { key: i }) : <Fragment key={i}>{node}</Fragment>,
  );
}

/** True when the dictionary has the key (to map optional values such as API error codes). */
export function has(key) {
  return (DICTIONARIES[current] || en)[key] !== undefined || en[key] !== undefined;
}

/** A label for an API value (role, status, category…), or the value itself. */
export function valueLabel(group, value) {
  if (value === null || value === undefined || value === '') return value;
  const key = `${group}.${value}`;
  return has(key) ? t(key) : String(value).replaceAll('_', ' ');
}

const I18nContext = createContext({ lang: 'en', setLang: () => {} });

export function I18nProvider({ children }) {
  const [lang, setLangState] = useState(current);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const setLang = useCallback((code) => {
    if (!DICTIONARIES[code]) return;
    current = code;
    try {
      window.localStorage.setItem(STORAGE_KEY, code);
    } catch {
      // Storage blocked: the choice lasts until reload.
    }
    setLangState(code);
  }, []);

  const value = useMemo(() => ({ lang, setLang }), [lang, setLang]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useLanguage() {
  return useContext(I18nContext);
}

/** Re-mounts its children when the language changes. */
export function LanguageKeyed({ children }) {
  const { lang } = useLanguage();
  return <Fragment key={lang}>{children}</Fragment>;
}

/** EN | FI switch. */
export function LanguageSwitch({ className = '' }) {
  const { lang, setLang } = useLanguage();
  return (
    <div className={`lang-switch ${className}`} role="group" aria-label={t('lang.choose')}>
      {LANGUAGES.map((l) => (
        <button
          key={l.code}
          type="button"
          lang={l.code}
          className={`lang-option${l.code === lang ? ' is-active' : ''}`}
          aria-pressed={l.code === lang}
          title={l.label}
          onClick={() => setLang(l.code)}
        >
          {l.short}
        </button>
      ))}
    </div>
  );
}
