// Shared Leaflet control mounting and resize helpers used by the main maps and
// the trip map. The menu DOM itself stays in ui/map-layer-menu.js.
import { createLayerMenuFactory } from './map-layer-menu.js';

export { createLayerMenuFactory };

export function addMapLayerMenu(
 L,
 map,
 createMenu,
 { className, options, checked, onChange, redraw, onCreate = null },
) {
 const holder = L.control({ position: 'topright' });
 holder.onAdd = () => {
  const menu = createMenu(className, options, checked, onChange, redraw);
  onCreate?.(menu);
  return menu;
 };
 holder.addTo(map);
 return holder;
}

export function bindMapResize(
 map,
 element,
 { invalidate = true, options = { animate: false }, onResize = null } = {},
) {
 if (typeof ResizeObserver !== 'function' || !map || !element) return null;
 const observer = new ResizeObserver((entries) => {
  if (onResize) {
   onResize(entries);
   return;
  }
  if (!invalidate) return;
  const rect = entries?.[0]?.contentRect;
  if (rect && (!rect.width || !rect.height)) return;
  map.invalidateSize?.(options);
 });
 observer.observe(element);
 return observer;
}
