import { describe, expect, it } from 'vitest';
import { resolveMenuPriceToCanonicalRial } from '../domain/menu-price';

describe('menu price unit boundary', () => {
  it('converts a toman menu price to canonical rial', () => {
    expect(resolveMenuPriceToCanonicalRial(18_500, 'TOMAN')).toBe(185_000);
  });

  it('keeps a rial menu price unchanged', () => {
    expect(resolveMenuPriceToCanonicalRial(185_000, 'RIAL')).toBe(185_000);
  });

  it('rejects legacy menu prices whose unit is not known', () => {
    expect(() => resolveMenuPriceToCanonicalRial(18_500, null)).toThrow(/unit is unknown/i);
    expect(() => resolveMenuPriceToCanonicalRial(18_500, undefined)).toThrow(/unit is unknown/i);
  });

  it('rejects invalid numeric amounts even when the unit is explicit', () => {
    expect(() => resolveMenuPriceToCanonicalRial(18_500.5, 'TOMAN')).toThrow(RangeError);
    expect(() => resolveMenuPriceToCanonicalRial(-1, 'RIAL')).toThrow(RangeError);
  });
});
