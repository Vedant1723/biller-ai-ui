// Applies the colour theme before the page draws, so it never flashes in the wrong one. Without a choice it is light, as Control Room is.
// A separate file because the content security policy does not allow inline scripts. See src/app/core/theme.ts.
(function () {
  var saved = null;
  try {
    saved = localStorage.getItem('biller-ai.theme');
  } catch (e) {
    // Private browsing: light.
  }
  document.documentElement.dataset.theme = saved === 'dark' ? 'dark' : 'light';
})();
