import { dateBucket } from './timeline.js';
import { search as norm } from './place-name.js';
const searchKeyMemo = new Map(),
 noteMemo = new Map();
const searchKey = (s) => {
 const key = String(s ?? ''),
  hit = searchKeyMemo.get(key);
 if (hit !== undefined) return hit;
 const value = norm(key)
  .normalize('NFD')
  .replace(/(\p{Script=Latin})\p{Mark}+/gu, '$1');
 if (searchKeyMemo.size >= 50000 && !searchKeyMemo.has(key)) searchKeyMemo.clear();
 searchKeyMemo.set(key, value);
 return value;
};
// Partner identity is exact until an alias merge is confirmed, so Alice and
// alice keep separate rankings/details. Free search still folds case/width.
export const personIdentity = (s) => String(s ?? '').trim();
export function criterionGroup(kind) {
 if (kind === 'time') return 'date';
 return ['place', 'placeGroup', 'placeType', 'businessArea'].includes(kind) ? 'place' : 'event';
}
export function criterion(kind, value, extra = {}) {
 const c = { kind, value, ...extra };
 c.id = JSON.stringify([
  kind,
  extra.scope || '',
  kind === 'person' ? personIdentity(value) : norm(value),
  extra.values ? [...extra.values].sort() : null,
  Boolean(extra.partial),
  Boolean(extra.folded),
 ]);
 return c;
}
export function toggleCriterion(list, c) {
 const i = list.findIndex((x) => x.id === c.id);
 return i < 0 ? [...list, c] : list.filter((x) => x.id !== c.id);
}
export function eventParts(title) {
 const raw = String(title || '');
 const m = raw.match(/^\s*[\[【]([^\]】]+)[\]】]\s*(.*)$/);
 return m ? { group: m[1].trim(), name: m[2].trim() } : { group: '', name: raw.trim() };
}
export function eventCriteria(list, title) {
 const parts = eventParts(title),
  next = [...list];
 for (const [kind, value] of [
  ['group', parts.group],
  ['event', parts.name],
 ])
  if (value) {
   const c = criterion(kind, value);
   if (!next.some((x) => x.id === c.id)) next.push(c);
  }
 return next;
}
export function searchCriterion(scope, value, events) {
 if (!['event', 'place', 'person'].includes(scope)) return criterion('keyword', value, { scope });
 const key = searchKey(value),
  exact = new Map();
 for (const event of events) {
  const values =
   scope === 'event' ? [eventParts(event.title).name] : scope === 'place' ? event.places : event.partners;
  for (const name of values) {
   if (searchKey(name) !== key) continue;
   const identity = scope === 'person' ? personIdentity(name) : norm(name);
   if (scope === 'person' || !exact.has(identity)) exact.set(identity, name);
  }
  if (scope === 'person')
   for (const [raw, canonical] of Object.entries(event.partnerOriginMap || {})) {
    if (raw === canonical || searchKey(raw) !== key) continue;
    const identity = personIdentity(canonical);
    if (!exact.has(identity)) exact.set(identity, canonical);
   }
 }
 if (exact.size === 1) return criterion(scope, [...exact.values()][0]);
 if (exact.size > 1) return criterion(scope, value, { folded: true });
 return criterion(scope, value, { partial: true });
}
let fuzzyMatcher = null;
export function setFuzzyMatcher(fn) {
 fuzzyMatcher = typeof fn === 'function' ? fn : null;
}
function fuzzyMatches(c, kind, value) {
 return fuzzyMatcher ? Boolean(fuzzyMatcher(kind, value, c)) : false;
}
export function matchesCriterionText(c, kind, value) {
 if (!value) return false;
 if (c.kind === kind) {
  const exact = c.partial
   ? searchKey(value).includes(searchKey(c.value))
   : c.folded
     ? searchKey(value) === searchKey(c.value)
     : kind === 'person'
       ? personIdentity(value) === personIdentity(c.value)
       : norm(value) === norm(c.value);
  return exact || Boolean(c.partial && fuzzyMatches(c, kind, value));
 }
 if (
  c.kind === 'keyword' &&
  (!c.scope || c.scope === 'all' || c.scope === kind || (c.scope === 'event' && kind === 'group'))
 ) {
  return searchKey(value).includes(searchKey(c.value)) || fuzzyMatches(c, kind, value);
 }
 if (c.kind === 'placeGroup' && kind === 'place')
  return c.matchPlace ? c.matchPlace(value) : c.values.some((name) => norm(name) === norm(value));
 return false;
}
export function searchableEventNote(note) {
 const key = String(note ?? '');
 if (!key) return '';
 const hit = noteMemo.get(key);
 if (hit !== undefined) return hit;
 const value = key
  .split(/\r?\n/)
  .filter((line) => !/^\s*(Partner|Place)\s*[:：]/i.test(line))
  .join('\n')
  .trim();
 if (noteMemo.size >= 20000 && !noteMemo.has(key)) noteMemo.clear();
 noteMemo.set(key, value);
 return value;
}
export function matchesFilters(event, list, placeType) {
 return createEventMatcher(list, placeType)(event);
}
export function createEventMatcher(list, placeType, rankValues) {
 const names = list.filter((c) => c.kind === 'event');
 const groups = list.filter((c) => c.kind === 'group');
 const dates = new Map();
 const others = [];
 for (const criterion of list) {
  if (criterion.kind === 'time') {
   if (!dates.has(criterion.scope)) dates.set(criterion.scope, []);
   dates.get(criterion.scope).push(criterion);
  } else if (criterion.kind !== 'event' && criterion.kind !== 'group') others.push(criterion);
 }
 return (event, places = event.places) => {
  if (names.length || groups.length) {
   const { name, group } = eventParts(event.title);
   if (names.length && !names.some((c) => matchesCriterionText(c, 'event', name))) return false;
   if (groups.length && !groups.some((c) => matchesCriterionText(c, 'group', group))) return false;
  }
  for (const conditions of dates.values()) {
   if (!conditions.some((c) => matchesCriterionDate(c, event.start, event.allDay))) return false;
  }
  let note;
  return others.every((c) => {
   if (c.kind === 'activity' || c.kind === 'businessArea') {
    return (rankValues?.(event, c.kind, places) ?? []).some((value) => norm(value) === norm(c.value));
   }
   if (c.kind === 'placeType') return places.some((name) => placeType?.(name) === c.value);
   if (c.kind === 'place' || c.kind === 'placeGroup')
    return places.some((name) => matchesCriterionText(c, 'place', name));
   if (c.kind === 'person')
    return (
     event.partners.some((name) => matchesCriterionText(c, 'person', name)) ||
     (event.partnerOrigins || []).some((name) => matchesCriterionText(c, 'person', name))
    );
   return (
    matchesCriterionText(c, 'event', event.title) ||
    places.some((name) => matchesCriterionText(c, 'place', name)) ||
    event.partners.some((name) => matchesCriterionText(c, 'person', name)) ||
    (event.partnerOrigins || []).some((name) => matchesCriterionText(c, 'person', name)) ||
    matchesCriterionText(c, 'note', (note ??= searchableEventNote(event.note)))
   );
  });
 };
}
export function matchesCriterionDate(criterion, date, allDay = false) {
 return (
  criterion.kind === 'time' &&
  !(criterion.scope === 'hour' && allDay) &&
  dateBucket(date, criterion.scope) === Number(criterion.value)
 );
}
export function criterionDisplay(c) {
 const [label, icon] = {
  event: ['事件', 'event'],
  group: ['组别', 'group'],
  place: ['地点', 'place'],
  person: ['同伴', 'person'],
  placeType: ['地点类型'],
  placeGroup: ['区域', 'place'],
  businessArea: ['商圈', 'place'],
  activity: ['活动', 'event'],
  time: ['日期', 'event'],
  eventDay: ['日期', 'calendar-day'],
  keyword: [c.scope === 'note' ? '备注关键词' : '关键词', 'search'],
 }[c.kind];
 return { label, icon, value: c.label ?? (c.kind === 'eventDay' ? c.value.replaceAll('-', '/') : c.value) };
}
export function rankSections(rows, hidden = []) {
 const keys = new Set(hidden);
 return {
  visible: rows.filter(([name]) => !keys.has(norm(name))),
  hidden: rows.filter(([name]) => keys.has(norm(name))),
 };
}
export function toggleRankHidden(hidden, name) {
 const key = norm(name);
 return hidden.includes(key) ? hidden.filter((n) => n !== key) : [...hidden, key];
}
