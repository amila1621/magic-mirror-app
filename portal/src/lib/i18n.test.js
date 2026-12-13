import { afterEach, describe, expect, it } from 'vitest';
import en from '../i18n/en.js';
import fi from '../i18n/fi.js';
import { valueLabel, setLanguageNow, t } from './i18n.jsx';
import { formatPercent, garmentLabel } from './format.js';

const placeholders = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const isVocab = (key) => /^(category|subType|colour|season|occasion)\./.test(key);

describe('portal dictionaries', () => {
  afterEach(() => setLanguageNow('en'));

  it('have the same keys in English and Finnish', () => {
    const fiKeys = Object.keys(fi).filter((k) => !isVocab(k));
    expect(fiKeys.sort()).toEqual(Object.keys(en).sort());
  });

  it('keep the same placeholders in both languages', () => {
    for (const key of Object.keys(en)) {
      expect([key, placeholders(fi[key])]).toEqual([key, placeholders(en[key])]);
    }
  });

  it('fills placeholders and picks plural forms', () => {
    expect(t('wardrobe.items', { count: 1 })).toBe('1 item');
    expect(t('wardrobe.items', { count: 3 })).toBe('3 items');
    setLanguageNow('fi');
    expect(t('wardrobe.items', { count: 3 })).toBe('3 vaatetta');
    expect(t('overview.hello', { name: 'Aino' })).toBe('Hei, Aino.');
  });

  it('labels vocabulary in Finnish and shows raw values in English', () => {
    expect(valueLabel('category', 'suit_set')).toBe('suit set');
    expect(garmentLabel({ category: 'top', sub_type: 't_shirt', main_colour: 'white' })).toBe('white t shirt');
    setLanguageNow('fi');
    expect(valueLabel('category', 'suit_set')).toBe('puku tai setti');
    expect(garmentLabel({ category: 'top', sub_type: 't_shirt', main_colour: 'white' })).toBe('valkoinen t-paita');
  });

  it('formats percentages per language', () => {
    expect(formatPercent(0.25)).toBe('25%');
    setLanguageNow('fi');
    expect(formatPercent(0.055)).toBe('5,5 %');
  });

  it('falls back to the key for an unknown string', () => {
    expect(t('nope.missing')).toBe('nope.missing');
  });
});
