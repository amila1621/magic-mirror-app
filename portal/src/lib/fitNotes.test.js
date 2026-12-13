import { describe, expect, it } from 'vitest';
import { NOTE_LANGUAGES, hasFit, shiftLabel, toFitPayload } from './fitNotes.js';

describe('fit notes', () => {
  it('drops empty notes and sends a missing shift as null', () => {
    expect(toFitPayload('', { en: '  Size up ', fi: '   ', ja: '' })).toEqual({
      fit_shift: null,
      notes: { en: 'Size up' },
    });
    expect(toFitPayload('runs_small', {})).toEqual({ fit_shift: 'runs_small', notes: {} });
  });

  it('covers the eight widget languages, English first', () => {
    expect(NOTE_LANGUAGES.map((l) => l.code)).toEqual(['en', 'fi', 'fr', 'es', 'zh', 'ja', 'ko', 'si']);
  });

  it('labels shifts and tells which products have a note', () => {
    expect(shiftLabel('runs_large')).toBe('Runs large');
    expect(shiftLabel(null)).toBe(null);
    expect(hasFit({ fit_shift: null, notes: {} })).toBe(false);
    expect(hasFit({ fit_shift: null, notes: { fi: 'x' } })).toBe(true);
  });
});
