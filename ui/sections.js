// Collapsible top-level sections (map / timeline / event list).
import { collapsedSections } from './state.js';
import { animateDisclosure } from './motion.js';

export function createSections({
 $,
 getMap,
 getPickMode,
 finishPlacePick,
 getHintOwner,
 hideFloatingHint,
 scheduleSectionTools,
 loadMainMap,
 renderTimePanel,
 applySearchVisibility,
}) {
 function syncSectionChrome(key, closed) {
  $('collapse-' + key)?.setAttribute?.('aria-expanded', String(!closed));
  if (key === 'timeline') {
   const controls = $('timeline-controls');
   const mode = $('timeline-mode');
   if (controls) controls.hidden = closed;
   if (mode) mode.hidden = closed;
  }
  if (key === 'eventlist') {
   const options = $('event-display-options');
   const filters = $('event-filters');
   if (options) options.hidden = closed;
   if (closed && filters) filters.hidden = true;
   else applySearchVisibility();
  }
  if (key === 'map') {
   const tools = $('map-tools');
   if (tools) tools.hidden = closed;
  }
 }
 function collapseSection(key, { animate = false } = {}) {
  const closed = Boolean(collapsedSections[key]);
  const body = $(key + '-body');
  const button = $('collapse-' + key);
  if (!body) return;
  syncSectionChrome(key, closed);
  const expanding = !closed;
  if (animate) {
   animateDisclosure(body, expanding, {
    onBeforeMeasure: () => {
     if (key === 'timeline') renderTimePanel();
    },
    onFinish: () => {
     if (key === 'map' && expanding) getMap()?.invalidateSize({ pan: false });
     if (key === 'timeline' && expanding) scheduleSectionTools();
    },
   });
  } else {
   body.hidden = closed;
   if (key === 'map' && expanding) getMap()?.invalidateSize({ pan: false });
  }
  if (closed && typeof document !== 'undefined' && body.contains?.(document.activeElement))
   button?.focus?.({ preventScroll: true });
 }
 function setSectionCollapsed(key, closed) {
  if (key === 'map' && closed && getPickMode()) finishPlacePick();
  if (key === 'timeline' && closed && getHintOwner()?.dataset.timelineHint) hideFloatingHint();
  collapsedSections[key] = closed;
  collapseSection(key, { animate: true });
  if (key === 'map' && !closed) {
   scheduleSectionTools();
   return loadMainMap();
  }
  if (key === 'timeline' && !closed) {
   scheduleSectionTools();
  }
 }
 for (const key of ['map', 'timeline', 'eventlist']) {
  $('collapse-' + key).onclick = () => setSectionCollapsed(key, !collapsedSections[key]);
  collapseSection(key, { animate: false });
 }
 return { collapseSection, setSectionCollapsed };
}
