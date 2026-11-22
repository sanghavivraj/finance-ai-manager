import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

// preference: 'light' | 'dark' | 'system'. The resolved theme is what the UI actually shows.
const Ctx = createContext({ preference: 'system', theme: 'light', isDark: false, setPreference: () => {}, toggle: () => {} });

const systemDark = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-color-scheme: dark)').matches;
const readPref = () => {
  try { return localStorage.getItem('theme') || 'system'; } catch { return 'system'; }
};

export function ThemeProvider({ children }) {
  const [preference, setPref] = useState(readPref);
  const [sysDark, setSysDark] = useState(systemDark);

  // Follow OS changes while the preference is "system"
  useEffect(() => {
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const on = (e) => setSysDark(e.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);

  const theme = preference === 'system' ? (sysDark ? 'dark' : 'light') : preference;

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    document.documentElement.style.colorScheme = theme;
  }, [theme]);

  const setPreference = useCallback((p) => {
    setPref(p);
    try { localStorage.setItem('theme', p); } catch { /* private mode */ }
  }, []);
  const toggle = useCallback(() => setPreference(theme === 'dark' ? 'light' : 'dark'), [theme, setPreference]);

  const value = useMemo(() => ({ preference, theme, isDark: theme === 'dark', setPreference, toggle }), [preference, theme, setPreference, toggle]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useTheme = () => useContext(Ctx);
