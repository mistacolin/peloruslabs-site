// Page theme, set on <html> before first paint (loaded in <head>, not deferred).
// data-theme is light or dark and always follows the visitor's system setting,
// the same way aelos.app does it. For screenshots, ?theme=light|dark forces it.
(function () {
  var PAGE = { light: '#eef1f3', dark: '#080b0f' }; // browser chrome colour per theme
  var root = document.documentElement;
  var system = matchMedia('(prefers-color-scheme: light)');
  var forced = new URLSearchParams(location.search).get('theme');
  if (!PAGE[forced]) forced = null;

  function apply() {
    var theme = forced || (system.matches ? 'light' : 'dark');
    root.dataset.theme = theme;
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = PAGE[theme];
  }

  apply();
  system.addEventListener('change', apply);
  document.addEventListener('DOMContentLoaded', apply);
})();
