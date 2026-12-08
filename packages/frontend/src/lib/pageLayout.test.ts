import { describe, expect, it } from 'vitest';
import {
  PAGE_MARGIN_PX,
  PAGE_SIZES,
  clampIndentLevel,
  estimatePageCount,
  indentLevelFromX,
  indentMarkerOffset,
} from './pageLayout';

describe('page layout helpers', () => {
  it('exposes physical Letter and A4 dimensions', () => {
    expect(PAGE_SIZES.letter.width).toBe(816);
    expect(PAGE_SIZES.letter.height).toBe(1056);
    expect(PAGE_SIZES.a4.width).toBe(794);
    expect(PAGE_SIZES.a4.height).toBe(1123);
  });

  it('clamps indent levels to the supported range', () => {
    expect(clampIndentLevel(-3)).toBe(0);
    expect(clampIndentLevel(4)).toBe(4);
    expect(clampIndentLevel(99)).toBe(8);
    expect(clampIndentLevel(Number.NaN)).toBe(0);
  });

  it('maps pointer positions to indent levels', () => {
    expect(indentLevelFromX(0, PAGE_SIZES.letter.width)).toBe(0);
    expect(indentLevelFromX(PAGE_MARGIN_PX, PAGE_SIZES.letter.width)).toBe(0);
    expect(indentLevelFromX(PAGE_MARGIN_PX + 32, PAGE_SIZES.letter.width)).toBe(1);
    expect(indentLevelFromX(PAGE_MARGIN_PX + 95, PAGE_SIZES.letter.width)).toBe(3);
    expect(indentLevelFromX(10_000, PAGE_SIZES.letter.width)).toBe(8);
  });

  it('places the marker relative to the left margin', () => {
    expect(indentMarkerOffset(0)).toBe(PAGE_MARGIN_PX);
    expect(indentMarkerOffset(2)).toBe(PAGE_MARGIN_PX + 64);
    expect(indentMarkerOffset(99)).toBe(PAGE_MARGIN_PX + 8 * 32);
  });

  it('estimates pages using 500 words per page', () => {
    expect(estimatePageCount(0)).toBe(1);
    expect(estimatePageCount(1)).toBe(1);
    expect(estimatePageCount(500)).toBe(1);
    expect(estimatePageCount(501)).toBe(2);
    expect(estimatePageCount(2500)).toBe(5);
  });
});
