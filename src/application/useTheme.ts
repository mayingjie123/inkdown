import { useCallback, useEffect, useState } from 'react';
import type { Theme } from '../domain/theme';
import { desktop } from '../infrastructure/desktop';
import { readStorage, STORAGE_KEYS, writeStorage } from '../infrastructure/storage';

const THEME_COLOR = { light: '#f4f4f7', dark: '#1b1b20' } as const;

function readTheme(): Theme {
  const stored = readStorage(STORAGE_KEYS.theme);
  if (stored === 'light' || stored === 'dark') return stored;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function useTheme() {
  const [theme, setTheme] = useState<Theme>(readTheme);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLOR[theme]);
    writeStorage(STORAGE_KEYS.theme, theme);
    desktop?.setTheme(theme);
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((current) => (current === 'light' ? 'dark' : 'light'));
  }, []);

  return { theme, toggleTheme };
}
