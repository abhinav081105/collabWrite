import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_VIEW_PREFERENCES,
  VIEW_PREFERENCES_STORAGE_KEY,
  normalizeViewPreferences,
  readViewPreferences,
  writeViewPreferences,
} from './viewPreferences';

describe('view preferences', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('uses defaults when nothing is stored', () => {
    expect(readViewPreferences()).toEqual(DEFAULT_VIEW_PREFERENCES);
  });

  it('round-trips valid preferences', () => {
    writeViewPreferences({
      mode: 'pageless',
      pageSize: 'a4',
      showOutline: false,
      showRuler: false,
    });
    expect(readViewPreferences()).toEqual({
      mode: 'pageless',
      pageSize: 'a4',
      showOutline: false,
      showRuler: false,
    });
  });

  it('repairs malformed stored values', () => {
    window.localStorage.setItem(
      VIEW_PREFERENCES_STORAGE_KEY,
      JSON.stringify({ mode: 'wide', pageSize: 12, showOutline: 'yes' }),
    );
    expect(readViewPreferences()).toEqual(DEFAULT_VIEW_PREFERENCES);
  });

  it('does not throw on invalid JSON', () => {
    window.localStorage.setItem(VIEW_PREFERENCES_STORAGE_KEY, '{not json');
    expect(readViewPreferences()).toEqual(DEFAULT_VIEW_PREFERENCES);
  });

  it('normalizes partial objects', () => {
    expect(normalizeViewPreferences({ mode: 'pageless' })).toEqual({
      ...DEFAULT_VIEW_PREFERENCES,
      mode: 'pageless',
    });
  });
});
