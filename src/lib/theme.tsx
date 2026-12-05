import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

type Theme = 'dark' | 'light';

const ThemeContext = createContext<{ theme: Theme; toggle: () => void; set: (theme: Theme) => void } | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>(() => {
    const stored = localStorage.getItem('thanpos-theme');
    return stored === 'light' ? 'light' : 'dark';
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    document.documentElement.classList.toggle('light', theme === 'light');
    localStorage.setItem('thanpos-theme', theme);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'light' ? '#eef3fb' : '#071022');
  }, [theme]);

  const value = useMemo(() => ({
    theme,
    toggle: () => setTheme((current) => (current === 'dark' ? 'light' : 'dark')),
    set: setTheme,
  }), [theme]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) throw new Error('useTheme debe usarse dentro de ThemeProvider');
  return context;
}

export function applyBrandColor(color: string | null | undefined) {
  if (!color) return;
  const safe = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(color) ? color : '#2F80FF';
  const root = document.documentElement;
  root.style.setProperty('--primary', safe);
  root.style.setProperty('--primary-strong', `color-mix(in srgb, ${safe} 78%, #000)`);
  root.style.setProperty('--primary-soft', `color-mix(in srgb, ${safe} 15%, transparent)`);
  root.style.setProperty('--ring', `color-mix(in srgb, ${safe} 45%, transparent)`);
}
