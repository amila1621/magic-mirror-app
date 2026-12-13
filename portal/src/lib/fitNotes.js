/** Fit notes (size advice S1-04): how a product fits, shown on widget cards. */

export const FIT_SHIFTS = [
  { value: 'runs_small', label: 'Runs small' },
  { value: 'true_to_size', label: 'True to size' },
  { value: 'runs_large', label: 'Runs large' },
];

// The widget languages, English first: it is the fallback for every other.
export const NOTE_LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'fi', label: 'Finnish' },
  { code: 'fr', label: 'French' },
  { code: 'es', label: 'Spanish' },
  { code: 'zh', label: 'Chinese' },
  { code: 'ja', label: 'Japanese' },
  { code: 'ko', label: 'Korean' },
  { code: 'si', label: 'Sinhala' },
];

export const MAX_NOTE_LENGTH = 140;

export const shiftLabel = (value) => FIT_SHIFTS.find((s) => s.value === value)?.label || null;

/** The PUT body: empty notes dropped; an empty shift is null. */
export function toFitPayload(shift, notes) {
  const kept = {};
  for (const { code } of NOTE_LANGUAGES) {
    const text = (notes[code] || '').trim();
    if (text) kept[code] = text;
  }
  return { fit_shift: shift || null, notes: kept };
}

/** True when a product has a shift or any note. */
export const hasFit = (row) => Boolean(row.fit_shift) || Object.keys(row.notes || {}).length > 0;
