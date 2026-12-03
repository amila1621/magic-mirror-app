import { describe, expect, it } from 'vitest';
import { garmentLabel } from './format.js';

describe('garmentLabel', () => {
  it('reads colour then sub-type, with underscores as spaces', () => {
    expect(garmentLabel({ category: 'outerwear', sub_type: 'trench_coat', main_colour: 'beige' })).toBe('beige trench coat');
  });

  it('falls back to the category without a sub-type', () => {
    expect(garmentLabel({ category: 'top', sub_type: null, main_colour: 'white' })).toBe('white top');
  });
});
