// Applies the colour theme before the page draws, so it never flashes in the wrong one. Without a choice, the computer's setting counts.
// A separate file because the content security policy does not allow inline scripts. See src/app/core/theme.ts.
(function () {
  var saved = null;
  try {
    saved = localStorage.getItem('biller-ai.theme');
  } catch (e) {
    // Private browsing: the computer's setting counts.
  }
  var dark = saved ? saved === 'dark' : window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
})();
