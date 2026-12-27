import test from 'node:test';
import assert from 'node:assert/strict';
import {setupDom} from './setup.mjs';
import {countUpAll, countUpLabel} from '../../ui/count-up.js';

setupDom('<span id="eventtitle">事件 · 3</span><div id="root"><b class="num">2</b></div>');

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test('minified seconds and milliseconds produce the same intermediate frame', (t) => {
 let frame;
 t.mock.method(globalThis, 'requestAnimationFrame', callback => {frame=callback;});
 t.mock.method(performance, 'now', () => 100);
 for(const duration of ['480ms',' .48s ']){
  const root=document.createElement('div');
  root.innerHTML='<b>80</b>';
  document.body.append(root);
  const original=globalThis.getComputedStyle;
  try {
   globalThis.getComputedStyle=()=>({getPropertyValue:()=>duration});
   countUpAll(root,'b');
   frame(340);
   assert.equal(root.textContent,'70');
   frame(580);
   assert.equal(root.textContent,'80');
  } finally {
   if(original)globalThis.getComputedStyle=original;
   else delete globalThis.getComputedStyle;
   root.remove();
  }
 }
});

test('countUpLabel rolls from the current displayed value', async () => {
 const label = document.getElementById('eventtitle');
 countUpLabel(label, '事件 · ', 8);
 await wait(20);
 assert.equal(label.textContent, '事件 · 8');
});

test('countUpLabel does not animate when the value is unchanged', () => {
 const label = document.getElementById('eventtitle');
 countUpLabel(label, '事件 · ', 8);
 assert.equal(label.textContent, '事件 · 8');
});

test('count counters honour reduced motion', async () => {
 const original = globalThis.matchMedia;
 globalThis.matchMedia = () => ({ matches: true });
 try {
  const label = document.getElementById('eventtitle');
  countUpLabel(label, '事件 · ', 12);
  assert.equal(label.textContent, '事件 · 12');
  const root = document.getElementById('root');
  root.innerHTML = '<b class="num">2</b>';
  countUpAll(root, '.num');
  assert.equal(root.querySelector('.num').textContent, '2');
 } finally {
  globalThis.matchMedia = original;
 }
});
