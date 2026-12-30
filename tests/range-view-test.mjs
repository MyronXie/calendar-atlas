import assert from 'node:assert/strict';
import { createRangeView, overviewPeriodRange } from '../ui/range-view.js';
import { createEventMatcher, criterion } from '../lib/filters.js';

const dateInputValue = (date) =>
 date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0');
const day = (year, month, date, hour = 10) => new Date(year, month - 1, date, hour);
const event = (title, start, end, places = []) => ({ title, start, end, allDay: false, places });

assert.deepEqual(overviewPeriodRange('year', 2024), ['2024-01-01', '2024-12-31']);
assert.deepEqual(overviewPeriodRange('month', 2024 * 12 + 1), ['2024-02-01', '2024-02-29'], 'leap February end');
assert.deepEqual(overviewPeriodRange('month', 2023 * 12 + 1), ['2023-02-01', '2023-02-28'], 'plain February end');
assert.deepEqual(overviewPeriodRange('month', 2024 * 12 + 11), ['2024-12-01', '2024-12-31']);

const buildView = ({events, onRange = () => {}, searchCriterion}) => {
 const calls = [];
 const rangeEvents = (from, to) => {
  calls.push([from, to]);
  onRange(from, to);
  return { events, errors: 0, capped: false };
 };
 const view = createRangeView({
  rangeEvents,
  formatRangeLabel: (start, end) => start + '~' + end,
  searchEventCriterion: searchCriterion || ((value) => criterion('event', value)),
  createEventMatcher,
  getPlaceType: () => 'other',
  rankValues: () => [],
  dateInputValue,
 });
 return { view, calls };
};

{
 const alpha = event('Alpha', day(2024, 2, 10, 9), day(2024, 2, 12, 10), ['P1']);
 const beta = event('Beta', day(2024, 2, 11, 9), day(2024, 2, 11, 10), ['P2']);
 const events = [alpha, beta];
 const { view, calls } = buildView({ events });
 const criteria = Object.freeze([]);
 const selectedRange = Object.freeze(['2024-02-10', '2024-02-12']);
 const result = view.derive({ selectedRange, activeCriteria: criteria, query: '' });
 assert.equal(calls.length, 1);
 assert.equal(calls[0][0].getTime(), day(2024, 2, 10, 0).getTime());
 assert.equal(calls[0][1].getTime(), new Date(2024, 1, 12, 23, 59, 59, 999).getTime());
 assert.equal(result.rangeLabel, '2024-02-10~2024-02-12');
 assert.equal(result.result.events, events);
 assert.equal(result.activeCriteria, criteria, 'derive does not mutate or clone unchanged criteria');
 assert.deepEqual(
  result.eventRows.map((row) => dateInputValue(row.day)),
  ['2024-02-12', '2024-02-11', '2024-02-11', '2024-02-10'],
 );
 assert.equal(result.eventRows.filter((row) => row.event === alpha).every((row) => row.places === alpha.places), true);
 assert.equal(result.filtered.length, 2);
 assert.equal(result.filteredView.events, events);
 assert.equal(result.filteredView.matched, null);
 assert.equal(result.filteredView.scoped, null);
 assert.equal(result.matchedDays.size, 0);
 const firstRows = view.cachedEventListDays(alpha, calls[0][0], calls[0][1]);
 assert.equal(firstRows, view.cachedEventListDays(alpha, calls[0][0], calls[0][1]), 'day rows cache per event/range');
 assert.notEqual(
  firstRows,
  view.cachedEventListDays(alpha, calls[0][0], new Date(2024, 1, 13)),
  'range change invalidates day rows',
 );
}

{
 const alpha = event('Alpha', day(2024, 2, 10, 9), day(2024, 2, 12, 10), ['P1']);
 const beta = event('Beta', day(2024, 2, 11, 9), day(2024, 2, 11, 10), ['P2']);
 const events = [alpha, beta];
 const { view } = buildView({ events });
 const criteria = Object.freeze([criterion('eventDay', '2024-02-11'), criterion('event', 'Alpha')]);
 const result = view.derive({
  selectedRange: ['2024-02-10', '2024-02-12'],
  activeCriteria: criteria,
  query: '',
 });
 assert.deepEqual([...result.selectedDays], ['2024-02-11']);
 assert.equal(result.dayFilter, true);
 assert.equal(result.eventRows.length, 1);
 assert.equal(result.eventRows[0].event, alpha);
 assert.equal(result.matchedDays.size, 1);
 assert.deepEqual([...result.matchedDays.keys()], [alpha]);
 assert.deepEqual(result.filtered, [alpha]);
 assert.equal(result.filteredView.matched, result.filtered);
 assert.equal(result.filteredView.scoped, null);
 assert.deepEqual(result.appliedCriteria, criteria);
}

{
 const alpha = event('Alpha', day(2024, 2, 10, 9), day(2024, 2, 12, 10), ['P1']);
 const beta = event('Beta', day(2024, 2, 11, 9), day(2024, 2, 11, 10), ['P2']);
 const events = [alpha, beta];
 const { view } = buildView({ events });
 const active = Object.freeze([criterion('time', 2024, { scope: 'year' })]);
 const result = view.derive({
  selectedRange: ['2024-01-01', '2024-12-31'],
  activeCriteria: active,
  query: '',
 });
 assert.deepEqual(result.activeCriteria, [], 'covered year condition is pruned without mutating input');
 assert.equal(active.length, 1);
 assert.equal(result.dates.length, 0);
 assert.equal(result.filteredView.scoped, null);
 assert.equal(result.eventRows.length, 4);
 assert.equal(result.filtered.length, 2);

 const withNextYear = event('Next', day(2025, 1, 1), day(2025, 1, 1, 11), ['P3']);
 const kept = buildView({ events: [...events, withNextYear] }).view.derive({
  selectedRange: ['2024-01-01', '2024-12-31'],
  activeCriteria: active,
  query: '',
 });
 assert.equal(kept.activeCriteria.length, 1, 'partial year coverage keeps the time criterion');
 const dateMatcher = kept.dates;
 assert.equal(dateMatcher.length, 1);
}

{
 const alpha = event('Alpha', day(2024, 2, 10, 9), day(2024, 2, 12, 10), ['P1']);
 const events = [alpha];
 const { view, calls } = buildView({ events });
 const preview = 2024 * 12 + 1;
 const active = Object.freeze([
  { ...criterion('time', 2024, { scope: 'year' }), overviewMonth: preview },
  { ...criterion('time', 2, { scope: 'month' }), overviewMonth: preview },
 ]);
 const result = view.derive({
  selectedRange: ['2024-03-05', '2024-03-20'],
  activeCriteria: active,
  query: '',
 });
 assert.equal(calls[0][0].getTime(), day(2024, 2, 1, 0).getTime());
 assert.equal(calls[0][1].getTime(), new Date(2024, 1, 29, 23, 59, 59, 999).getTime());
 assert.equal(result.rangeLabel, '2024-03-05~2024-03-20', 'range label still uses the selected range');
 assert.equal(result.activeCriteria.length, 2, 'month preview keeps year/month criteria intact');
 assert.equal(result.activeCriteria, active);
 assert.equal(result.dates.length, 2);
 assert.ok(result.filteredView.scoped);
}

{
 const alpha = event('Alpha', day(2024, 2, 11, 9), day(2024, 2, 11, 10), ['P1']);
 const beta = event('Beta', day(2024, 2, 11, 9), day(2024, 2, 11, 10), ['P2']);
 const events = [alpha, beta];
 const { view } = buildView({ events });
 const draft = view.derive({ selectedRange: ['2024-02-10', '2024-02-12'], activeCriteria: [], query: 'Beta' });
 assert.equal(draft.draftCriterion.kind, 'event');
 assert.equal(draft.appliedCriteria.length, 1);
 assert.deepEqual(draft.filtered, [beta]);
 assert.equal(draft.filteredView.matched, draft.filtered);
 assert.equal(draft.matchedDays.size, 0);

 const duplicate = view.derive({
  selectedRange: ['2024-02-10', '2024-02-12'],
  activeCriteria: [criterion('event', 'Beta')],
  query: 'Beta',
 });
 assert.equal(duplicate.appliedCriteria.length, 1, 'draft is not duplicated when already applied');
}

{
 const trip = {
  title: '合成之旅',
  start: day(2024, 2, 10, 9),
  end: day(2024, 2, 11, 10),
  allDay: false,
  places: ['TripPlace'],
  note: '',
 };
 const { view } = buildView({ events: [trip] });
 const result = view.derive({
  selectedRange: ['2024-02-10', '2024-02-11'],
  activeCriteria: [],
  query: '',
 });
 const rows = result.eventRows.filter((row) => row.event === trip);
 assert.equal(rows.length, 2);
 const byDay = new Map(rows.map((row) => [dateInputValue(row.day), row.places]));
 assert.deepEqual(byDay.get('2024-02-10'), ['TripPlace'], 'undated trip place attaches to the first day');
 assert.deepEqual(byDay.get('2024-02-11'), [], 'later trip days do not inherit undated places');
}

console.log('range view derivations ok');
