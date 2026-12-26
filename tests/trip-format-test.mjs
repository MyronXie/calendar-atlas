import assert from 'node:assert/strict';
import {tripColors,tripDayLabel,tripTabLabel,tripDayColor,tripDayBadge,tripDayKey} from '../ui/trip-format.js';

assert.equal(tripColors.length,6,'six trip colours');
assert.equal(tripDayLabel({number:null,label:'未分配'}),'未分配');
assert.equal(tripDayLabel({number:1,label:'2024-05-03'}),'第 1 天 · 5 月 3 日（周五）');
assert.equal(tripDayLabel({number:12,label:'2024-01-09'}),'第 12 天 · 1 月 9 日（周二）');
assert.equal(tripTabLabel({number:null,label:'未分配'}),'未分配');
assert.match(tripTabLabel({number:2,label:'2024-05-04'}),/5月4日/);
assert.equal(tripDayColor({number:null}),'#6b6761');
assert.equal(tripDayColor({number:1}),tripColors[0]);
assert.equal(tripDayColor({number:7}),tripColors[0]);
assert.equal(tripDayBadge(null),'?');
assert.equal(tripDayBadge(1),'①');
assert.equal(tripDayBadge(51),'(51)');
assert.equal(tripDayKey({number:3,label:'x'}),'#3');
assert.equal(tripDayKey({number:null,label:'x'}),'x');
console.log('Trip formatting: passed');
