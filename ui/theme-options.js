// Theme picker + day/night preview cards. Owns presentation; the caller supplies
// getters and callbacks so currentTheme/nightPref stay in app.js.
export function createThemeOptions({
 $,
 E,
 entityIcon,
 palettes,
 nightPalettes,
 getTheme,
 onPickTheme,
 getNightMode,
 getNightPref,
 onPickNight,
}) {
 function colorsForMode(key, night = getNightMode()) {
  return (night ? nightPalettes : palettes)[key];
 }
 function renderThemePreview(key) {
  const preview = $('theme-preview');
  const nightPref = getNightPref(),
   nightMode = getNightMode();
  const modes = [
   ['auto', nightMode, 'refresh', '跟随系统'],
   ['day', false, 'sun', '日间配色'],
   ['night', true, 'moon', '夜间配色'],
  ];
  preview.innerHTML = modes
   .map(([mode, night, icon, label]) => {
    const theme = (night ? nightPalettes : palettes)[key];
    const active = mode === 'auto' ? nightPref === 'auto' : nightPref === mode;
    const swatches =
     mode === 'auto'
      ? ''
      : '<span class="theme-swatches" aria-hidden="true">' +
        [theme.canvas, theme.soft, theme.accent, theme.highlight]
         .map((color) => '<i style="background:' + color + '"></i>')
         .join('') +
        '</span>';
    return (
     '<button type="button" class="theme-preview-card' +
     (mode === 'auto' ? ' is-auto' : '') +
     '" data-color-choice="' +
     mode +
     '" title="' +
     label +
     '" aria-label="' +
     label +
     '" aria-pressed="' +
     active +
     '">' +
     entityIcon(icon) +
     swatches +
     '</button>'
    );
   })
   .join('');
  for (const button of preview.querySelectorAll('[data-color-choice]'))
   button.onclick = () => {
    if (button.dataset.colorChoice === nightPref) return;
    onPickNight(button.dataset.colorChoice);
   };
 }
 function renderThemeOptions() {
  const options = $('theme-options');
  const current = getTheme();
  options.innerHTML = Object.keys(palettes)
   .map((key) => {
    const { name, accent } = colorsForMode(key);
    return (
     '<button type="button" data-theme-choice="' +
     key +
     '" aria-pressed="' +
     (key === current) +
     '">' +
     '<span class="theme-main-swatch" style="background:' +
     accent +
     '" aria-hidden="true"></span>' +
     E(name) +
     '</button>'
    );
   })
   .join('');
  for (const button of options.querySelectorAll('[data-theme-choice]'))
   button.onclick = () => {
    onPickTheme(button.dataset.themeChoice);
    for (const option of options.querySelectorAll('[data-theme-choice]')) {
     option.setAttribute('aria-pressed', String(option === button));
    }
    renderThemePreview(getTheme());
   };
  renderThemePreview(current);
 }
 function syncModeUi() {
  for (const choice of $('theme-options').querySelectorAll('[data-theme-choice]')) {
   const swatch = choice.querySelector('.theme-main-swatch');
   if (swatch) swatch.style.background = colorsForMode(choice.dataset.themeChoice).accent;
  }
 }
 return { renderThemeOptions, renderThemePreview, syncModeUi, colorsForMode };
}
