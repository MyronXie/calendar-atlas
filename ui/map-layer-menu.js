// Leaflet "图层" control builder. Returns a factory so the default redraw stays injectable.
export function createLayerMenuFactory({ getDraw }) {
 return function createMapLayerMenu(className, options, isChecked, onChange, redraw) {
  redraw = redraw || getDraw();
  const control = L.DomUtil.create('details', 'leaflet-control map-layer-control ' + className);
  control.hidden = true;
  control.innerHTML =
   '<summary>图层</summary><div>' +
   options
    .map(
     ([key, label, group]) =>
      '<label><input type="' +
      (group ? 'radio' : 'checkbox') +
      '" name="' +
      (group || key) +
      '"' +
      (group ? ' value="' + key + '"' : '') +
      '> ' +
      label +
      '</label>',
    )
    .join('') +
   '</div>';
  const optionKey = (input) => (input.type === 'radio' ? input.value : input.name);
  for (const input of control.querySelectorAll('input')) input.checked = isChecked(optionKey(input));
  control.addEventListener('change', (event) => {
   if (event.target.tagName === 'SELECT') return;
   onChange(optionKey(event.target), event.target.checked);
   redraw();
  });
  control.addEventListener('keydown', (event) => {
   if (event.key !== 'Escape' || !control.open) return;
   event.stopPropagation();
   control.open = false;
   control.querySelector('summary').focus();
  });
  L.DomEvent.disableClickPropagation(control);
  L.DomEvent.disableScrollPropagation(control);
  return control;
 };
}
