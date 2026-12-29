import assert from 'node:assert/strict';
import {
 createEventRows,
 detailChipButton,
 detailEventRow,
 detailPlaceRow,
 escapeRegExp,
 highlightMatches,
} from '../ui/event-rows.js';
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
assert.equal(escapeRegExp('a.b+c'), 'a\\.b\\+c');
assert.equal(
 highlightMatches('a<b', ['b'], {className: 'filter-highlight', escape}),
 'a&lt;<mark class="filter-highlight">b</mark>',
);
assert.equal(
 highlightMatches('Park park', ['park'], {className: 'place-search-hit', escape}),
 '<mark class="place-search-hit">Park</mark> <mark class="place-search-hit">park</mark>',
 'shared highlight helper keeps the caller colour class',
);
const eventRow=detailEventRow({
 tag:'li',
 rowClass:'annual-month-row',
 timeText:'6月10日',
 datetime:'2024-06-10',
 title:'A & B',
 titleClass:'annual-month-event-title detail-text-action',
 attribute:'data-annual-inline-event',
 value:2,
 ariaLabel:'6月10日，A & B，打开事件详情',
 escape,
});
assert.ok(eventRow.startsWith('<li class="annual-month-row"><time datetime="2024-06-10">6月10日</time><button type="button" class="annual-month-event-title detail-text-action" data-annual-inline-event="2" aria-haspopup="dialog" aria-controls="event-detail-dialog"'));
assert.ok(eventRow.includes('aria-label="6月10日，A &amp; B，打开事件详情"'));
assert.ok(eventRow.includes('>A &amp; B</button></li>'));
const placeRow=detailPlaceRow({
 leadHtml:'<span class="partner-place-count">2 次</span>',
 title:'地点',
 attribute:'data-partner-place',
 value:1,
 ariaLabel:'地点，查看地点详情',
 escape,
});
assert.ok(placeRow.includes('data-partner-place="1"'));
assert.ok(placeRow.includes('aria-controls="place-detail-dialog"'));
assert.ok(placeRow.includes('partner-place-count'));
const chip=detailChipButton({
 attribute:'data-annual-month-place',
 value:0,
 controls:'place-detail-dialog',
 text:'地点',
 ariaLabel:'地点，查看地点详情',
 escape,
});
assert.ok(chip.includes('data-annual-month-place="0"'));
assert.ok(chip.includes('aria-haspopup="dialog" aria-controls="place-detail-dialog"'));
console.log('Event row builders: passed');
