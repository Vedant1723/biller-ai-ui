// Applies the saved colour theme before the page draws, so a light theme never flashes dark.
// A separate file because the content security policy does not allow inline scripts. See src/app/core/theme.ts.
try {
  document.documentElement.dataset.theme = localStorage.getItem('biller-ai.theme') === 'light' ? 'light' : 'dark';
} catch (e) {
  document.documentElement.dataset.theme = 'dark';
}
