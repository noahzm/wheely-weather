// Syncs the root background and color scheme before first paint to prevent a
// light/dark flash on reload. Colors mirror WheelyTheme.{light,dark}.background
// in src/constants/theme.ts (verified by scripts/verify-web-export.test.mjs).
(() => {
  try {
    const preference = globalThis.localStorage.getItem('ww_appearance');
    const isDark =
      preference === 'dark' ||
      (preference !== 'light' && globalThis.matchMedia('(prefers-color-scheme: dark)').matches);
    const background = isDark ? '#000000' : '#F4F4F6';
    const root = globalThis.document.documentElement;
    root.style.setProperty('--wheely-background', background);
    root.style.colorScheme = isDark ? 'dark' : 'light';
    root.dataset.theme = isDark ? 'dark' : 'light';
  } catch {
    // Storage or matchMedia unavailable; fall back to CSS prefers-color-scheme.
  }
})();
