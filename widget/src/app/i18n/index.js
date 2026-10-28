/*
 * Minimal i18n for the `widget` namespace (plan 6.5). i18next would cost
 * ~15 KB gz of the 110 KB budget for features we do not use, so this keeps
 * its file format and {{var}} interpolation: the same widget.json files can be
 * loaded by i18next later without changes.
 *
 * Locale files are read lazily from @locales/<lang>/widget.json
 * (frontend/src/i18n/locales). A file may hold the keys at the top level
 * (i18next namespace file) or under a "widget" root; both are accepted.
 * Missing keys fall back to English (./en.js), then to the key itself.
 */
import { createContext, useContext } from 'react';
import en from './en.js';

export const SUPPORTED = ['en', 'zh', 'fi', 'fr', 'es', 'si', 'ja', 'ko'];

// Resolved at build time; languages whose file does not exist yet are absent.
const files = import.meta.glob('@locales/*/widget.json', { import: 'default' });
const loaders = {};
for (const [path, load] of Object.entries(files)) {
  const m = path.match(/\/([a-z]{2,3})\/widget\.json$/);
  if (m) loaders[m[1]] = load;
}

const cache = {};

/** "fi-FI" -> "fi"; unknown -> null. */
export function normalizeLanguage(tag) {
  if (typeof tag !== 'string') return null;
  const base = tag.trim().toLowerCase().split(/[-_]/)[0];
  return SUPPORTED.includes(base) ? base : null;
}

export async function loadLanguage(lang) {
  if (lang in cache) return;
  try {
    const data = loaders[lang] ? await loaders[lang]() : null;
    cache[lang] = data && typeof data.widget === 'object' ? data.widget : data;
  } catch {
    cache[lang] = null;
  }
}

function lookup(dict, key) {
  let node = dict;
  for (const part of key.split('.')) {
    if (!node || typeof node !== 'object') return undefined;
    node = node[part];
  }
  return typeof node === 'string' ? node : undefined;
}

function interpolate(str, vars) {
  if (!vars) return str;
  return str.replace(/\{\{\s*(\w+)\s*\}\}/g, (m, name) => (name in vars ? String(vars[name]) : m));
}

/** Returns t(key, vars) for a language; key is relative to the widget namespace. */
export function makeT(lang) {
  const primary = cache[lang];
  return (key, vars) => {
    const str = (primary && lookup(primary, key)) || (cache.en && lookup(cache.en, key)) || lookup(en, key) || key;
    return interpolate(str, vars);
  };
}

export const I18nContext = createContext({ lang: 'en', t: makeT('en') });
export const useI18n = () => useContext(I18nContext);
