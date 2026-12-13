/*
 * The B2B shop widget's `widget` namespace (plan 6.5, task P2-09).
 * en/widget.json mirrors widget/src/app/i18n/en.js; every other language must
 * have the same keys and keep every {{placeholder}} the English string uses.
 * A top-level "_meta" object marks review status and is not a translation key.
 */
const fs = require('fs');
const path = require('path');

const LOCALES_DIR = path.join(__dirname, '..', 'locales');
const LANGUAGES = ['en', 'fi', 'si', 'fr', 'es', 'zh', 'ja', 'ko'];
const TRANSLATIONS = LANGUAGES.filter((lang) => lang !== 'en');

const REASONS = [
  'colour_match',
  'tonal',
  'analogous',
  'complementary',
  'neutral_base',
  'print_balance',
  'completes_look',
];
const FIT_SHIFTS = ['runs_small', 'true_to_size', 'runs_large'];
const OCCASIONS = ['everyday', 'work', 'party', 'date_night', 'wedding_guest', 'holiday'];

const readLocale = (lang) => {
  const raw = fs.readFileSync(path.join(LOCALES_DIR, lang, 'widget.json'), 'utf8');
  return JSON.parse(raw);
};

/** Flattens nested strings to { 'a.b': 'text' }, skipping the _meta block. */
const flatten = (node, prefix = '', out = {}) => {
  for (const [key, value] of Object.entries(node)) {
    if (!prefix && key === '_meta') continue;
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === 'object') flatten(value, fullKey, out);
    else out[fullKey] = value;
  }
  return out;
};

const placeholders = (str) => (str.match(/\{\{\s*\w+\s*\}\}/g) || []).map((p) => p.replace(/\s/g, ''));

describe('widget locale files', () => {
  const locales = {};

  it.each(LANGUAGES)('%s/widget.json parses as JSON', (lang) => {
    expect(() => {
      locales[lang] = readLocale(lang);
    }).not.toThrow();
    expect(typeof locales[lang]).toBe('object');
  });

  const en = flatten(readLocale('en'));

  it('en has only non-empty string values', () => {
    for (const [key, value] of Object.entries(en)) {
      expect({ key, type: typeof value }).toEqual({ key, type: 'string' });
      expect(value.trim().length).toBeGreaterThan(0);
    }
  });

  it.each(LANGUAGES)('%s has every reasons.*, fit.* and occasions.* key', (lang) => {
    const flat = flatten(readLocale(lang));
    for (const r of REASONS) expect(flat).toHaveProperty([`reasons.${r}`]);
    for (const f of FIT_SHIFTS) expect(flat).toHaveProperty([`fit.${f}`]);
    for (const o of OCCASIONS) expect(flat).toHaveProperty([`occasions.${o}`]);
  });

  it.each(TRANSLATIONS)('%s has exactly the same keys as en', (lang) => {
    const flat = flatten(readLocale(lang));
    expect(Object.keys(flat).sort()).toEqual(Object.keys(en).sort());
  });

  it.each(TRANSLATIONS)('%s keeps every placeholder from en', (lang) => {
    const flat = flatten(readLocale(lang));
    for (const [key, source] of Object.entries(en)) {
      const value = flat[key];
      expect({ key, type: typeof value }).toEqual({ key, type: 'string' });
      expect(value.trim().length).toBeGreaterThan(0);
      for (const p of placeholders(source)) {
        expect({ key, missing: p, present: value.replace(/\s/g, '').includes(p) }).toEqual({
          key,
          missing: p,
          present: true,
        });
      }
    }
  });

  // Languages a person has reviewed; the rest stay marked as machine drafts.
  const REVIEWED = ['fi'];

  it.each(TRANSLATIONS)('%s carries its review status', (lang) => {
    const meta = readLocale(lang)._meta;
    if (REVIEWED.includes(lang)) {
      expect(meta.status).toBe('human-reviewed');
    } else {
      expect(meta).toEqual({ status: 'machine-draft', review: 'needs human review' });
    }
  });
});
