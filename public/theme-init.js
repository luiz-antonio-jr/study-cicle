(() => {
  try {
    const raw = localStorage.getItem('study-cycle-mvp:v1');
    const saved = raw ? JSON.parse(raw).theme : null;
    const theme =
      saved === 'dark' || saved === 'light'
        ? saved
        : window.matchMedia?.('(prefers-color-scheme: dark)').matches
          ? 'dark'
          : 'light';
    document.documentElement.setAttribute('data-theme', theme);
  } catch {
    document.documentElement.setAttribute('data-theme', 'light');
  }
})();
