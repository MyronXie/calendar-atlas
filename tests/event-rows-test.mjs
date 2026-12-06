import assert from 'node:assert/strict';
import {createEventRows} from '../ui/event-rows.js';
import {eventParts} from '../lib/filters.js';

const escape=value=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const rows=createEventRows({
 E:escape,
 entityIcon:(kind)=>'<svg data-icon="'+kind+'"></svg>',
 eventParts,
 criterion:(kind,value)=>({id:kind+':'+value}),
 matchesCriterionDate:()=>false,
 filterHighlights:()=>false,
 getAppliedCriteria:()=>[],
});

assert.equal(rows.eventTitleText('【组别】事件名'),'【组别】事件名');
assert.ok(rows.eventTitleText('<x>').includes('&lt;x&gt;'),'escapes title');
assert.ok(rows.filterChip('data-remove-filter="0"','移除地点筛选：','上海').includes('aria-label="移除地点筛选："'));
assert.ok(rows.filterChip('data-x','label','值').includes('<strong>值</strong>'));
assert.equal(rows.highlightNote('abc',['b']),'a<mark class="filter-highlight">b</mark>c');
assert.equal(rows.highlightNote('a<b',[]),'a&lt;b');
assert.ok(rows.eventEntities(['上海'],'place',0,true).includes('data-filter-place="上海"'));
assert.equal(rows.dateField(new Date('2024-05-03T00:00:00'),'year','2024'),'2024');
const heading=rows.eventDayHeading('2024-05-03',true);
assert.ok(heading.includes('data-event-day="2024-05-03"'));
assert.ok(heading.includes('is-filtered'));
assert.ok(heading.includes('2024'));
console.log('Event row builders: passed');
