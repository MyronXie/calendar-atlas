// Main-map interaction helpers: touch classification, visit binding, hint
// positioning and the temporary touch-action preview. The entry keeps the
// single Leaflet map instance and passes live getters/callbacks callers own.
export function createMapPanelInteractions({
 $,
 getPickMode = () => false,
 finishRegionZoom = () => {},
 openPlace = () => {},
}) {
 let touchedAt = -Infinity,
  touchPreview = null,
  ignoreTouchClickUntil = 0,
  selectedMapPlace;
 const mapPointHint = $('map-point-hint');
 const mapTouchActions = $('map-touch-actions');
 const markerNames = new WeakMap();
 const mapElement = $('map');

 function positionHint(
  hint,
  anchor,
  {
   sides = ['top', 'bottom', 'right', 'left'],
   gap = 8,
   container,
   sideTop = anchor.top,
   glide = false,
  } = {},
 ) {
  const frame = container?.getBoundingClientRect();
  const viewport = window.visualViewport;
  const left = Math.max(frame?.left ?? 0, viewport?.offsetLeft ?? 0) + 6;
  const top = Math.max(frame?.top ?? 0, viewport?.offsetTop ?? 0) + 6;
  const right =
   Math.min(frame?.right ?? Infinity, (viewport?.offsetLeft ?? 0) + (viewport?.width ?? window.innerWidth)) -
   6;
  const bottom =
   Math.min(
    frame?.bottom ?? Infinity,
    (viewport?.offsetTop ?? 0) + (viewport?.height ?? window.innerHeight),
   ) - 6;
  hint.style.maxHeight = Math.max(0, bottom - top) + 'px';
  const { width, height } = hint.getBoundingClientRect();
  const center = (anchor.left + anchor.right - width) / 2;
  const positions = {
   top: [center, anchor.top - gap - height],
   bottom: [center, anchor.bottom + gap],
   right: [anchor.right + gap, sideTop],
   left: [anchor.left - gap - width, sideTop],
  };
  const side = sides.find((side) => {
   const [x, y] = positions[side];
   return side === 'top' || side === 'bottom'
    ? y >= top && y + height <= bottom
    : x >= left && x + width <= right;
  });
  const [x, y] = positions[side ?? sides[0]];
  const dx = Math.max(left, Math.min(right - width, x)) - (frame?.left ?? 0);
  const dy = Math.max(top, Math.min(bottom - height, y)) - (frame?.top ?? 0);
  hint.style.left = (glide ? 0 : dx) + 'px';
  hint.style.top = (glide ? 0 : dy) + 'px';
  if (glide) hint.style.setProperty('--timeline-hint-position', 'translate(' + dx + 'px,' + dy + 'px)');
 }

 const pointerAnchor = (x, y) => ({ left: x, right: x, top: y, bottom: y });

 function recordMapTouch(event) {
  touchedAt = event.type === 'touchstart' || event.pointerType === 'touch' ? Date.now() : -Infinity;
  ignoreTouchClickUntil = 0;
 }
 mapElement.addEventListener('pointerdown', recordMapTouch, true);
 mapElement.addEventListener('touchstart', recordMapTouch, { capture: true, passive: true });

 function isMapTouch(event) {
  if (!event) return false;
  if (event.pointerType) return event.pointerType === 'touch';
  if (typeof event.sourceCapabilities?.firesTouchEvents === 'boolean')
   return event.sourceCapabilities.firesTouchEvents;
  return (event.detail !== 0 || event.type === 'contextmenu') && Date.now() - touchedAt < 2000;
 }

 function stopVisitEvent(original) {
  if (!original) return;
  original._stopped = true;
  original.stopPropagation?.();
 }

 function showMapHint(hint, container, event, label) {
  hint.textContent = label;
  hint.hidden = false;
  positionHint(hint, pointerAnchor(event.clientX, event.clientY), {
   container,
   gap: isMapTouch(event) ? 22 : 8,
  });
 }

 function clearTouchPreview() {
  touchPreview = null;
  mapPointHint.hidden = true;
  mapTouchActions.hidden = true;
 }

 function showTouchMapAction(layer, text, label, action) {
  mapPointHint.hidden = true;
  touchPreview = { layer, action };
  $('map-touch-summary').textContent = text;
  $('map-touch-confirm').textContent = label;
  mapTouchActions.hidden = false;
 }

 $('map-touch-cancel').onclick = () => {
  clearTouchPreview();
  $('map').focus({ preventScroll: true });
 };
 $('map-touch-confirm').onclick = () => {
  const action = touchPreview?.action;
  clearTouchPreview();
  $('map').focus({ preventScroll: true });
  action?.();
 };

 function selectMapPlace(name) {
  selectedMapPlace = name;
  finishRegionZoom();
 }

 function openMapPlace(name) {
  selectMapPlace(name);
  openPlace(name);
 }

 function bindMapVisit(layer, text, action, visit) {
  const label = () =>
   layer.getElement?.()?.setAttribute('aria-label', text + (visit ? '，查看详情' : '，筛选此区域'));
  layer.on('add', label);
  const container = $('map');
  const show = (event, message = text) => {
   const original = event.originalEvent;
   if (original) showMapHint(mapPointHint, container, original, message);
  };
  layer.on('mouseover mousemove', (event) => {
   if (!touchPreview && !isMapTouch(event.originalEvent)) show(event);
  });
  layer.on('mouseout', () => {
   if (!touchPreview) clearTouchPreview();
  });
  layer.on('click', (event) => {
   if (getPickMode()) return;
   const original = event?.originalEvent;
   if (isMapTouch(original)) {
    stopVisitEvent(original);
    if (Date.now() < ignoreTouchClickUntil) return;
    const held = Number.isFinite(touchedAt) && Date.now() - touchedAt >= 500;
    if (touchPreview?.layer !== layer && !held) {
     clearTouchPreview();
     if (visit) selectMapPlace(visit().name);
     showTouchMapAction(
      layer,
      text,
      visit ? '查看详情' : '筛选此区域',
      visit ? () => openMapPlace(visit().name) : action,
     );
     return;
    }
    if (visit) {
     openMapPlace(visit().name);
     clearTouchPreview();
     return;
    }
   }
   clearTouchPreview();
   if (visit) openMapPlace(visit().name);
   else action();
  });
  layer.on('contextmenu', (event) => {
   const original = event.originalEvent;
   if (getPickMode() || !isMapTouch(original)) return;
   stopVisitEvent(original);
   original.preventDefault?.();
   ignoreTouchClickUntil = Date.now() + 750;
   clearTouchPreview();
   if (visit) openMapPlace(visit().name);
   else action();
  });
  layer.on('dblclick', (event) => {
   if (isMapTouch(event.originalEvent)) stopVisitEvent(event.originalEvent);
  });
  return (nextText) => {
   text = nextText;
   label();
  };
 }

 return {
  touchedAt: () => touchedAt,
  getTouchPreview: () => touchPreview,
  getSelectedPlace: () => selectedMapPlace,
  markerNames,
  positionHint,
  pointerAnchor,
  isMapTouch,
  stopVisitEvent,
  showMapHint,
  clearTouchPreview,
  showTouchMapAction,
  selectMapPlace,
  openMapPlace,
  bindMapVisit,
 };
}
