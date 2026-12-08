export type ViewMode = 'page' | 'pageless';
export type PageSize = 'letter' | 'a4';

export interface ViewPreferences {
  mode: ViewMode;
  pageSize: PageSize;
  showOutline: boolean;
  showRuler: boolean;
}

export const DEFAULT_VIEW_PREFERENCES: ViewPreferences = {
  mode: 'page',
  pageSize: 'letter',
  showOutline: true,
  showRuler: true,
};

export const VIEW_PREFERENCES_STORAGE_KEY = 'collabwrite:view-preferences';

function isViewMode(value: unknown): value is ViewMode {
  return value === 'page' || value === 'pageless';
}

function isPageSize(value: unknown): value is PageSize {
  return value === 'letter' || value === 'a4';
}

/**
 * Coerce an arbitrary parsed value into a complete preference object. Unknown
 * or malformed fields fall back to their defaults so a stale/partial localStorage
 * entry never breaks the editor.
 */
export function normalizeViewPreferences(raw: unknown): ViewPreferences {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_VIEW_PREFERENCES };
  const value = raw as Record<string, unknown>;
  return {
    mode: isViewMode(value.mode) ? value.mode : DEFAULT_VIEW_PREFERENCES.mode,
    pageSize: isPageSize(value.pageSize) ? value.pageSize : DEFAULT_VIEW_PREFERENCES.pageSize,
    showOutline:
      typeof value.showOutline === 'boolean'
        ? value.showOutline
        : DEFAULT_VIEW_PREFERENCES.showOutline,
    showRuler:
      typeof value.showRuler === 'boolean' ? value.showRuler : DEFAULT_VIEW_PREFERENCES.showRuler,
  };
}

function defaultStorage(): Storage | undefined {
  try {
    return typeof window !== 'undefined' ? window.localStorage : undefined;
  } catch {
    return undefined;
  }
}

export function readViewPreferences(storage: Storage | undefined = defaultStorage()): ViewPreferences {
  if (!storage) return { ...DEFAULT_VIEW_PREFERENCES };
  try {
    const raw = storage.getItem(VIEW_PREFERENCES_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_VIEW_PREFERENCES };
    return normalizeViewPreferences(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_VIEW_PREFERENCES };
  }
}

export function writeViewPreferences(
  preferences: ViewPreferences,
  storage: Storage | undefined = defaultStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(VIEW_PREFERENCES_STORAGE_KEY, JSON.stringify(preferences));
  } catch {
    // Private mode / quota errors should never block editing.
  }
}
