import React, { createContext, useContext, useState, useEffect } from 'react';

const SettingsContext = createContext();

const DEFAULT_SETTINGS = {
  density: 'normal', // 'normal' | 'compact'
  fontSize: 'md', // 'sm' | 'md' | 'lg'
  showWelcomeBanner: true,
  reduceMotion: false,
  showNotifBadge: true,
};

function getStorageKey(username) {
  return `procurement_settings_${username || 'default'}`;
}

export function SettingsProvider({ children }) {
  const [settings, setSettings] = useState(() => {
    try {
      const saved = localStorage.getItem('procurement_settings_active');
      if (saved) return { ...DEFAULT_SETTINGS, ...JSON.parse(saved) };
    } catch {
      // ignore
    }
    return DEFAULT_SETTINGS;
  });

  // Apply settings directly to <html> element for instant site-wide effect
  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove('dark');
    root.classList.toggle('density-compact', settings.density === 'compact');
    root.classList.toggle('reduce-motion', Boolean(settings.reduceMotion));
    root.classList.remove('font-scale-sm', 'font-scale-md', 'font-scale-lg');
    root.classList.add(`font-scale-${settings.fontSize || 'md'}`);

    try {
      localStorage.setItem('procurement_settings_active', JSON.stringify(settings));
    } catch {
      // ignore
    }
  }, [settings]);

  const updateSetting = (key, value) => {
    setSettings((prev) => ({ ...prev, [key]: value }));
  };

  const resetSettings = () => {
    setSettings(DEFAULT_SETTINGS);
  };

  return (
    <SettingsContext.Provider value={{ settings, updateSetting, resetSettings }}>
      {children}
    </SettingsContext.Provider>
  );
}

export function useSettings() {
  return useContext(SettingsContext);
}
