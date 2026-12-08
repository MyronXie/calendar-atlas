import test from 'node:test';
import assert from 'node:assert/strict';
import {setupDom} from './setup.mjs';
import {countUpLabel} from '../../ui/count-up.js';

setupDom('<span id="eventtitle">事件 · 3</span><div id="root"><b class="num">2</b></div>');

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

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
