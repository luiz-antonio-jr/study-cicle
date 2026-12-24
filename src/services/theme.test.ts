import { describe, expect, it } from 'vitest';
import { applyThemeToDocument, resolveTheme } from './theme';

describe('theme service', () => {
  it('prefers explicit user theme over OS preference', () => {
    expect(resolveTheme('dark', false)).toBe('dark');
    expect(resolveTheme('light', true)).toBe('light');
  });

  it('falls back to OS preference when preference is null', () => {
    expect(resolveTheme(null, true)).toBe('dark');
    expect(resolveTheme(null, false)).toBe('light');
  });

  it('applies resolved theme to documentElement data-theme attribute', () => {
    applyThemeToDocument(document, 'dark');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');

    applyThemeToDocument(document, 'light');
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
  });
});
