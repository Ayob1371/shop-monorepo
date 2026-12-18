import { describe, expect, it } from 'vitest';
import {
  convertAmountUnitForDisplay,
  fromCanonicalRial,
  toCanonicalRial,
  toTerminalRialAmount,
} from '../domain/amount-unit';

describe('amount unit conversion', () => {
  it('keeps rial input unchanged', () => {
    expect(toCanonicalRial(125_000, 'RIAL')).toBe(125_000);
  });

  it('converts toman input to canonical rial exactly once', () => {
    expect(toCanonicalRial(12_500, 'TOMAN')).toBe(125_000);
  });

  it('changes display unit without changing canonical value', () => {
    const canonical = toCanonicalRial(12_500, 'TOMAN');
    expect(fromCanonicalRial(canonical, 'RIAL')).toBe(125_000);
    expect(fromCanonicalRial(canonical, 'TOMAN')).toBe(12_500);
    expect(toTerminalRialAmount(canonical)).toBe(125_000);
  });

  it('supports a rial amount that is not evenly divisible by ten when displaying toman', () => {
    expect(fromCanonicalRial(101, 'TOMAN')).toBe(10.1);
  });

  it('converts an explicitly stored toman amount to rial for display', () => {
    expect(convertAmountUnitForDisplay(12_500, 'TOMAN', 'RIAL')).toBe(125_000);
  });

  it('converts an explicitly stored rial amount to toman for display', () => {
    expect(convertAmountUnitForDisplay(125_001, 'RIAL', 'TOMAN')).toBe(12_500.1);
  });

  it('does not change amounts when source and target display units match', () => {
    expect(convertAmountUnitForDisplay(12_500.25, 'TOMAN', 'TOMAN')).toBe(12_500.25);
  });

  it('keeps unknown legacy amounts unknown', () => {
    expect(convertAmountUnitForDisplay(12_500, null, 'RIAL')).toBeNull();
    expect(convertAmountUnitForDisplay(12_500, undefined, 'TOMAN')).toBeNull();
  });

  it('rejects invalid display amounts', () => {
    for (const invalid of [-1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => convertAmountUnitForDisplay(invalid, 'RIAL', 'TOMAN')).toThrow(RangeError);
    }
  });

  it('rejects decimals, negative values, NaN and unsafe integers at canonical input', () => {
    for (const invalid of [1.5, -1, Number.NaN, Number.MAX_SAFE_INTEGER + 1]) {
      expect(() => toCanonicalRial(invalid, 'RIAL')).toThrow(RangeError);
    }
  });

  it('rejects overflow when converting toman to rial', () => {
    expect(() => toCanonicalRial(Math.floor(Number.MAX_SAFE_INTEGER / 10) + 1, 'TOMAN'))
      .toThrow(RangeError);
  });

  it('terminal conversion is validation only and never multiplies', () => {
    expect(toTerminalRialAmount(25_000)).toBe(25_000);
    expect(() => toTerminalRialAmount(0)).toThrow(RangeError);
    expect(() => toTerminalRialAmount(2.5)).toThrow(RangeError);
  });
});
