import { useCallback, useEffect, useState } from 'react';
import {
  readViewPreferences,
  writeViewPreferences,
  type PageSize,
  type ViewMode,
  type ViewPreferences,
} from '../lib/viewPreferences';

export interface ViewPreferencesApi {
  preferences: ViewPreferences;
  setMode: (mode: ViewMode) => void;
  setPageSize: (pageSize: PageSize) => void;
  setShowOutline: (show: boolean) => void;
  toggleOutline: () => void;
  setShowRuler: (show: boolean) => void;
  toggleRuler: () => void;
}

export function useViewPreferences(): ViewPreferencesApi {
  const [preferences, setPreferences] = useState<ViewPreferences>(readViewPreferences);

  useEffect(() => {
    writeViewPreferences(preferences);
  }, [preferences]);

  const setMode = useCallback((mode: ViewMode) => {
    setPreferences((current) => (current.mode === mode ? current : { ...current, mode }));
  }, []);

  const setPageSize = useCallback((pageSize: PageSize) => {
    setPreferences((current) => (current.pageSize === pageSize ? current : { ...current, pageSize }));
  }, []);

  const setShowOutline = useCallback((showOutline: boolean) => {
    setPreferences((current) =>
      current.showOutline === showOutline ? current : { ...current, showOutline },
    );
  }, []);

  const toggleOutline = useCallback(() => {
    setPreferences((current) => ({ ...current, showOutline: !current.showOutline }));
  }, []);

  const setShowRuler = useCallback((showRuler: boolean) => {
    setPreferences((current) => (current.showRuler === showRuler ? current : { ...current, showRuler }));
  }, []);

  const toggleRuler = useCallback(() => {
    setPreferences((current) => ({ ...current, showRuler: !current.showRuler }));
  }, []);

  return {
    preferences,
    setMode,
    setPageSize,
    setShowOutline,
    toggleOutline,
    setShowRuler,
    toggleRuler,
  };
}
