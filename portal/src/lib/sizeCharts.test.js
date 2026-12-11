import { describe, expect, it } from 'vitest';
import { chartColumns, rangeText, toPayload, toRows } from './sizeCharts.js';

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
