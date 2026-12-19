// Runs before first paint so the page never flashes the wrong theme.
// A separate file because the Content-Security-Policy blocks inline scripts.
(function () {
  var saved = null;
  try { saved = localStorage.getItem('securellm-theme'); } catch (e) { /* storage unavailable */ }
  var theme = saved === 'light' || saved === 'dark'
    ? saved
    : window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  document.documentElement.dataset.theme = theme;
})();
