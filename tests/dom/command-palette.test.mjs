import test from 'node:test';
import assert from 'node:assert/strict';
import {setupDom} from './setup.mjs';

setupDom();
const {createCommandPalette}=await import('../../ui/command-palette.js');

test('command palette builds, filters and runs a command',()=>{
 let openedAnnual=0;
 const palette=createCommandPalette({
  $:id=>document.getElementById(id),
  openAnnualReview:()=>openedAnnual++,
  openTrips:()=>{},
  openSettings:()=>{},
  toggleNight:()=>{},
  applyTheme:()=>{},
  setTimeRange:()=>{},
  expandTimeline:()=>{},
  setEntityFilter:()=>{},
  getYears:()=>[2024,2025],
  getPlaces:()=>['上海'],
  getThemes:()=>[['green','苔绿']],
  clearFilters:()=>{},
  focusSearch:()=>{},
  notify:()=>{},
 });

 palette.open();
 const root=document.querySelector('.command-palette');
 assert.ok(root,'palette root exists');
 assert.equal(root.hidden,false,'palette visible after open');

 const input=document.querySelector('.cp-input');
 input.value='年度';
 input.dispatchEvent(new Event('input',{bubbles:true}));
 const labels=[...document.querySelectorAll('.cp-list li')].map(li=>li.textContent);
 assert.ok(labels.some(label=>label.includes('年度回顾')),'query filters to annual command');

 input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
 assert.equal(openedAnnual,1,'Enter runs the selected command');
 assert.equal(root.hidden,true,'palette closes after running');
});
