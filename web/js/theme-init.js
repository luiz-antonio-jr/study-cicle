(function () {
  'use strict';
  try {
    var raw = localStorage.getItem('study-cycle-mvp:v1');
    var saved = raw ? JSON.parse(raw).theme : null;
    var theme = saved === 'dark' || saved === 'light'
      ? saved
      : (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    document.documentElement.setAttribute('data-theme', theme);
  } catch (_err) {
    document.documentElement.setAttribute('data-theme', 'light');
  }
})();
