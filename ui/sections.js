// Collapsible top-level sections (map / timeline / event list).
import { collapsedSections } from './state.js';

export function createSections({
 $,
 map,
 getPickMode,
 finishPlacePick,
 getHintOwner,
 hideFloatingHint,
 scheduleSectionTools,
 loadMainMap,
 renderTimePanel,
 applySearchVisibility,
}) {
 function collapseSection(key) {
  const closed = Boolean(collapsedSections[key]);
  $(key + '-body').hidden = closed;
  $('collapse-' + key).setAttribute('aria-expanded', String(!closed));
  if (key === 'timeline') $('timeline-controls').hidden = closed;
  if (key === 'eventlist') {
   $('event-display-options').hidden = closed;
   if (closed) $('event-filters').hidden = true;
   else applySearchVisibility();
  }
  if (key === 'map') {
   $('map-tools').hidden = closed;
   if (!closed) map.invalidateSize({ pan: false });
   else if (!$('map-title').textContent) $('map-title').textContent = '地点';
  }
 }
 function setSectionCollapsed(key, closed) {
  if (key === 'map' && closed && getPickMode()) finishPlacePick();
  if (key === 'timeline' && closed && getHintOwner()?.dataset.timelineHint) hideFloatingHint();
  collapsedSections[key] = closed;
  collapseSection(key);
  if (key === 'map' && !closed) {
   scheduleSectionTools();
   return loadMainMap();
  }
  if (key === 'timeline' && !closed) {
   renderTimePanel();
   scheduleSectionTools();
  }
 }
 for (const key of ['map', 'timeline', 'eventlist']) {
  $('collapse-' + key).onclick = () => setSectionCollapsed(key, !collapsedSections[key]);
  collapseSection(key);
 }
 return { collapseSection, setSectionCollapsed };
}
