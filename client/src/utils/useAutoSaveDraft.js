import { useEffect, useState, useCallback } from 'react';

/**
 * Persists a form draft in localStorage and warns before closing the tab
 * when there are unsaved changes.
 */
export function useAutoSaveDraft(storageKey, data, isDirty = false) {
  const [hasSavedDraft, setHasSavedDraft] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      setHasSavedDraft(Boolean(raw));
    } catch {
      setHasSavedDraft(false);
    }
  }, [storageKey]);

  useEffect(() => {
    if (!isDirty) return;
    const timer = setTimeout(() => {
      try {
        localStorage.setItem(storageKey, JSON.stringify({ savedAt: Date.now(), data }));
        setHasSavedDraft(true);
      } catch {
        // ignore quota errors
      }
    }, 800);
    return () => clearTimeout(timer);
  }, [storageKey, data, isDirty]);

  useEffect(() => {
    if (!isDirty) return;
    const handleBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty]);

  const loadDraft = useCallback(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (!raw) return null;
      return JSON.parse(raw)?.data || null;
    } catch {
      return null;
    }
  }, [storageKey]);

  const clearDraft = useCallback(() => {
    try {
      localStorage.removeItem(storageKey);
      setHasSavedDraft(false);
    } catch {
      // ignore
    }
  }, [storageKey]);

  return { hasSavedDraft, loadDraft, clearDraft };
}
