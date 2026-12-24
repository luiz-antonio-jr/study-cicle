import type { ThemeMode, ThemePreference } from '../domain/types';

export function resolveTheme(preference: ThemePreference, prefersDark: boolean): ThemeMode {
  if (preference === 'dark' || preference === 'light') {
    return preference;
  }
  return prefersDark ? 'dark' : 'light';
}

export function systemPrefersDark(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches
  );
}

export function applyThemeToDocument(doc: Document, theme: ThemeMode): void {
  doc.documentElement.setAttribute('data-theme', theme);
}
