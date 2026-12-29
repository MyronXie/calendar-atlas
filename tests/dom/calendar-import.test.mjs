import test from 'node:test';
import assert from 'node:assert/strict';
import {setupDom} from './setup.mjs';
import {calendarImportDetailLines,calendarImportSummary,showCalendarImportDialog} from '../../ui/calendar-import.js';

const window=setupDom('<button id="launch">替换</button>');
if(window.HTMLDialogElement&&typeof window.HTMLDialogElement.prototype.showModal!=='function'){
 window.HTMLDialogElement.prototype.showModal=function(){this.setAttribute('open','');};
 window.HTMLDialogElement.prototype.close=function(){this.removeAttribute('open');};
}
const malicious='<img src=x onerror="window.__xss=1">恶意标题';
const makeDiff=()=>({
 added:Array.from({length:7},(_,index)=>({title:index===0?malicious:'新增'+index,start:'2026-04-05T10:00:00'})),
 changed:[{title:'变更事件',start:'2026-04-06T10:00:00'}],
 missing:[{title:'缺失事件',start:'2026-04-07T10:00:00'}],
 unmatched:['未收录甲','未收录乙','未收录丙','未收录丁','未收录戊','未收录己'],
 warnings:[
  {type:'duplicate-uid',uid:'same',count:2,droppedCount:1,keptTitle:malicious},
  {type:'suspected-duplicate',title:malicious,count:2,places:['测试公园']},
 ],
});

test('calendar import preview counts, limits details and renders untrusted text safely',async()=>{
 const diff=makeDiff();
 assert.deepEqual(calendarImportSummary(diff),{added:7,changed:1,missing:1,conflicts:2,unmatched:6});
 assert.ok(calendarImportDetailLines(diff).some(line=>line.includes(malicious)),'detail text keeps raw title data for safe textContent rendering');
 const pending=showCalendarImportDialog(diff);
 const dialog=document.getElementById('calendar-import-dialog');
 assert.ok(dialog,'replacement dialog is created');
 assert.equal(dialog.getAttribute('aria-labelledby'),'calendar-import-title');
 const summary=document.getElementById('calendar-import-summary');
 assert.match(summary.textContent,/新增 7 项 · 变更 1 项 · 缺失 1 项 · 冲突 2 项 · 未收录地点 6 处/);
 const items=[...dialog.querySelectorAll('details li')].map(node=>node.textContent);
 assert.ok(items.some(text=>text.includes(malicious)),'malicious title stays readable as text');
 assert.equal(dialog.querySelector('img'),null,'untrusted HTML is not injected');
 assert.equal(dialog.querySelector('script'),null);
 assert.ok(items.some(text=>text.includes('同 UID 多主事件')&&text.includes('保留首条非例外事件')),'duplicate UID rule is explicit');
 assert.ok(items.some(text=>text.includes('疑似重复，仅提醒')),'cross-UID duplicates are only reminders');
 assert.ok(items.length<=14,'details are limited to a small sample per category');
 const cancel=document.getElementById('calendar-import-cancel');
 cancel.onclick();
 assert.equal(await pending,false,'cancel resolves false');
 assert.equal(document.getElementById('calendar-import-dialog'),null,'cancel closes and removes the dialog');
});

test('calendar import preview confirms only on submit and cancels on native cancel',async()=>{
 const accepted=showCalendarImportDialog(makeDiff());
 let dialog=document.getElementById('calendar-import-dialog');
 dialog.querySelector('form').onsubmit({preventDefault(){}});
 assert.equal(await accepted,true,'confirm submit resolves true');
 assert.equal(document.getElementById('calendar-import-dialog'),null);
 const rejected=showCalendarImportDialog(makeDiff());
 dialog=document.getElementById('calendar-import-dialog');
 dialog.oncancel({preventDefault(){}});
 assert.equal(await rejected,false,'Escape/native cancel resolves false');
 assert.equal(document.getElementById('calendar-import-dialog'),null);
});
