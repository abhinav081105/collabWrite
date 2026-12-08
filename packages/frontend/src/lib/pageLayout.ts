import type { PageSize } from './viewPreferences';

export interface PageDimensions {
  width: number;
  height: number;
  label: string;
  detail: string;
}

/**
 * Physical page sizes at 96 CSS px per inch. These match the dimensions Google
 * Docs uses for its page canvas (Letter: 8.5 x 11 in, A4: 210 x 297 mm).
 */
export const PAGE_SIZES: Record<PageSize, PageDimensions> = {
  letter: { width: 816, height: 1056, label: 'Letter', detail: '8.5 × 11 in' },
  a4: { width: 794, height: 1123, label: 'A4', detail: '210 × 297 mm' },
};

/** Standard 1-inch page margin in CSS pixels. */
export const PAGE_MARGIN_PX = 96;

/** The indent extension advances in 32px steps. */
export const INDENT_STEP_PX = 32;
export const MAX_INDENT_LEVEL = 8;

/** Average words on a full page, used for the word-count estimate. */
export const WORDS_PER_PAGE = 500;

export function clampIndentLevel(level: number, max = MAX_INDENT_LEVEL): number {
  if (!Number.isFinite(level)) return 0;
  return Math.min(max, Math.max(0, Math.round(level)));
}

/**
 * Convert a pointer x-position (relative to the page's left edge) into an
 * indent level. Positions inside the left margin snap to level 0.
 */
export function indentLevelFromX(
  x: number,
  pageWidth: number,
  margin = PAGE_MARGIN_PX,
  step = INDENT_STEP_PX,
  max = MAX_INDENT_LEVEL,
): number {
  if (!Number.isFinite(x) || pageWidth <= 0 || step <= 0) return 0;
  return clampIndentLevel((x - margin) / step, max);
}

/** Where the indent marker should sit inside the page ruler, in CSS pixels. */
export function indentMarkerOffset(
  level: number,
  margin = PAGE_MARGIN_PX,
  step = INDENT_STEP_PX,
  max = MAX_INDENT_LEVEL,
): number {
  return margin + clampIndentLevel(level, max) * step;
}

export function estimatePageCount(words: number): number {
  if (!Number.isFinite(words) || words <= 0) return 1;
  return Math.ceil(words / WORDS_PER_PAGE);
}
