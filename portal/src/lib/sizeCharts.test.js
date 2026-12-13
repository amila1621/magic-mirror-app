import { describe, expect, it } from 'vitest';
import { chartColumns, rangeText, toPayload, toRows, uploadNotice } from './sizeCharts.js';

const SIZES = [
  { size_label: 'S', measurements: { waist: [66, 70], chest: [84, 88] } },
  { size_label: 'M', measurements: { chest: [88.5, 92], hip: [96, 96] } },
];

describe('size chart helpers', () => {
  it('formats ranges in cm', () => {
    expect(rangeText([84, 88])).toBe('84-88');
    expect(rangeText([96, 96])).toBe('96');
    expect(rangeText([88.5, 92])).toBe('88.5-92');
    expect(rangeText(undefined)).toBe('');
  });

  it('lists used measurements in the fixed order', () => {
    expect(chartColumns(SIZES)).toEqual(['chest', 'waist', 'hip']);
  });

  it('round-trips sizes through editable rows', () => {
    const rows = toRows(SIZES);
    expect(rows[1]).toEqual({ size_label: 'M', values: { chest: '88.5-92', hip: '96' } });
    rows.push({ size_label: '  ', values: { chest: ' ' } });
    rows[0].values.waist = ' ';
    expect(toPayload(rows, ['chest', 'waist', 'hip'])).toEqual([
      { size_label: 'S', values: { chest: '84-88' } },
      { size_label: 'M', values: { chest: '88.5-92', hip: '96' } },
    ]);
  });
});

describe('upload notice', () => {
  const pending = { id: 7, status: 'pending' };
  const approved = { id: 7, status: 'approved' };

  it('asks for a check while the uploaded chart waits for approval', () => {
    expect(uploadNotice(pending, [pending])).toEqual({ checkBelow: true });
  });

  it('goes away once the uploaded chart is approved', () => {
    expect(uploadNotice(pending, [approved])).toBeNull();
  });

  it('goes away when the chart is deleted or the list is not loaded', () => {
    expect(uploadNotice(pending, [{ id: 8, status: 'pending' }])).toBeNull();
    expect(uploadNotice(pending, null)).toBeNull();
  });

  it('drops the approve hint for an unchanged upload of an approved chart', () => {
    expect(uploadNotice({ ...approved, changed: false }, [approved])).toEqual({ checkBelow: false });
  });

  it('asks again when an edit sends an approved chart back to pending', () => {
    expect(uploadNotice(approved, [pending])).toEqual({ checkBelow: true });
  });

  it('shows nothing without an upload', () => {
    expect(uploadNotice(null, [pending])).toBeNull();
  });
});
