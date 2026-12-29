import assert from 'node:assert/strict';
import {tripColors,tripDayLabel,tripTabLabel,tripDayColor,tripDayBadge,tripDayKey} from '../ui/trip-format.js';
import {tripDetails} from '../lib/travel.js';

assert.equal(tripColors.length,6,'six trip colours');
assert.equal(tripDayLabel({number:null,label:'未分配'}),'未分配');
assert.equal(tripDayLabel({number:1,label:'2024-05-03'}),'第1天 · 5月3日（周五）');
assert.equal(tripDayLabel({number:12,label:'2024-01-09'}),'第12天 · 1月9日（周二）');
assert.equal(tripDayLabel({number:1,label:'2024-05-03'},true),'5月3日（周五）','single-day trips omit the day ordinal');
assert.equal(tripDayLabel({number:12,label:'2024-01-09'},true),'1月9日（周二）');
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
const fiveDays=tripDetails({
 start:new Date(2024,4,1),end:new Date(2024,4,6),places:['甲','乙','丙','丁','戊'],
 note:'Day 1\nPlace: 甲\nDay 2\nPlace: 乙\nDay 3\nPlace: 丙\nDay 4\nPlace: 丁\nDay 5\nPlace: 戊',
});
assert.deepEqual(fiveDays.days.map(day=>[day.number,day.label]),[[1,'2024-05-01'],[2,'2024-05-02'],[3,'2024-05-03'],[4,'2024-05-04'],[5,'2024-05-05']],'one five-day trip keeps ascending day numbers');
const oneDay=tripDetails({start:new Date(2026,4,5),end:new Date(2026,4,6),places:['甲'],note:''});
assert.deepEqual(oneDay.days.map(day=>[day.number,day.label]),[[1,'2026-05-05']],'single-day trip keeps day number 1 internally while the label omits it');
console.log('Trip formatting: passed');
