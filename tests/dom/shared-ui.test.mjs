import test from 'node:test';
import assert from 'node:assert/strict';
import { setupDom } from './setup.mjs';

setupDom(
 '<button id="trigger">打开</button><dialog id="sample"><button id="close">关闭</button></dialog><div id="tabs"><button class="active" data-tab="a">甲</button><button data-tab="b">乙</button></div>',
);

const { entityIcon, roundControlButton } = await import('../../ui/control.js');
const { bindBackdropClose, closeDialog, createFocusReturn, openDialog, restoreFocus } = await import(
 '../../ui/dialog.js'
);
const {
 animateDisclosure,
 motionTiming,
 prefersReducedMotion,
 scrollBehavior,
 setPressed,
 setupSlidingTabs,
 slideView,
} = await import('../../ui/motion.js');
const { matchesSearchText, normalizeSearchText, placeSearchTerms } = await import(
 '../../ui/search-match.js'
);
const { addMapLayerMenu, bindMapResize } = await import('../../ui/map-controls.js');

test('control builders keep accessible names and icon markup', () => {
 assert.match(entityIcon('trash', 'small'), /class="entity-icon small"[^>]*><use href="#icon-trash"\/>/);
 const button = roundControlButton({
  icon: 'filter',
  label: '筛选 "地点"',
  title: '筛选地点',
  attrs: 'data-insight-filter="外滩"',
  pressed: true,
 });
 assert.match(button, /^<button type="button" class="round-control"/);
 assert.match(button, /data-insight-filter="外滩"/);
 assert.match(button, /aria-label="筛选 &quot;地点&quot;"/);
 assert.match(button, /aria-pressed="true"/);
 assert.match(button, /<use href="#icon-filter"\/>/);
 assert.match(roundControlButton({ icon: 'trash', label: '删除', disabled: true }), / disabled>/);
});

test('dialog helpers restore focus and close from the backdrop', () => {
 const trigger = document.getElementById('trigger');
 const dialog = document.getElementById('sample');
 if (typeof dialog.showModal !== 'function')
  dialog.showModal = function () {
   this.setAttribute('open', '');
  };
 if (typeof dialog.close !== 'function')
  dialog.close = function () {
   this.removeAttribute('open');
  };
 trigger.focus();
 const focusReturn = createFocusReturn();
 focusReturn.capture();
 assert.equal(focusReturn.target, trigger);
 assert.equal(openDialog(dialog), true, 'openDialog reports a fresh open');
 assert.equal(dialog.hasAttribute('open'), true);
 assert.equal(closeDialog(dialog), true, 'closeDialog closes an open dialog');
 assert.equal(dialog.hasAttribute('open'), false);
 assert.equal(focusReturn.restore(), true);
 assert.equal(document.activeElement, trigger);
 bindBackdropClose(dialog);
 openDialog(dialog);
 dialog.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
 assert.equal(dialog.hasAttribute('open'), false, 'backdrop click closes the dialog');
 assert.equal(restoreFocus(null), false);
});

test('motion helpers honor reduced motion and cancel previous slide views', () => {
 const originalMatchMedia = globalThis.matchMedia;
 const originalGetComputedStyle = globalThis.getComputedStyle;
 try {
  globalThis.matchMedia = () => ({ matches: true });
  assert.equal(prefersReducedMotion(), true);
  assert.equal(scrollBehavior(), 'instant');

  globalThis.matchMedia = () => ({ matches: false });
  assert.equal(prefersReducedMotion(), false);
  assert.equal(scrollBehavior(), 'smooth');
  globalThis.getComputedStyle = () => ({
   getPropertyValue: (name) => (name === '--motion-panel' ? '175ms' : 'ease-out'),
  });
  const animations = [];
  const panel = {
   animate(frames, timing) {
    animations.push({ frames, timing });
    return { cancel() {} };
   },
  };
  const timing = motionTiming(panel, '--motion-panel');
  assert.deepEqual(timing, { duration: 175, easing: 'ease-out' });
  let cancelled = 0;
  const previous = { cancel: () => cancelled++ };
  slideView(panel, 10, previous);
  assert.equal(cancelled, 1);
  assert.equal(animations.length, 1);
  assert.equal(animations[0].frames[0].transform, 'translateX(10px)');

  const tabs = [...document.querySelectorAll('#tabs button')];
  let selected = '';
  setupSlidingTabs(tabs, (button) => {
   selected = button.dataset.tab;
   return panel;
  });
  tabs[1].onclick();
  assert.equal(selected, 'b');
  assert.equal(tabs[0].getAttribute('aria-pressed'), 'false');
  assert.equal(tabs[1].getAttribute('aria-pressed'), 'true');
  assert.match(animations.at(-1).frames[0].transform, /translateX\(-?10px\)/);
  const pressed = document.createElement('button');
  setPressed(pressed, true);
  assert.equal(pressed.getAttribute('aria-pressed'), 'true');
  assert.equal(pressed.classList.contains('active'), true);
 } finally {
  if (originalMatchMedia === undefined) delete globalThis.matchMedia;
  else globalThis.matchMedia = originalMatchMedia;
  if (originalGetComputedStyle === undefined) delete globalThis.getComputedStyle;
  else globalThis.getComputedStyle = originalGetComputedStyle;
 }
});

test('disclosure motion cancels the previous height animation, reverses from current height and skips reduced motion', async () => {
 const originalMatchMedia = globalThis.matchMedia;
 const originalGetComputedStyle = globalThis.getComputedStyle;
 try {
  globalThis.matchMedia = () => ({ matches: false });
  globalThis.getComputedStyle = () => ({
   getPropertyValue: (name) => (name === '--motion-panel' ? '175ms' : 'ease-out'),
  });
  const calls = [];
  const panel = {
   hidden: true,
   style: {
    removed: [],
    removeProperty(property) {
     this.removed.push(property);
    },
   },
   scrollHeight: 120,
   getBoundingClientRect: () => ({ height: calls.length ? 60 : 0 }),
   animate(frames, timing) {
    const entry = {
     frames,
     timing,
     cancelled: false,
     cancel() {
      this.cancelled = true;
     },
    };
    entry.finished = new Promise((resolve) => {
     entry.resolve = resolve;
    });
    calls.push(entry);
    return entry;
   },
  };
  let measured = 0;
  animateDisclosure(panel, true, { onBeforeMeasure: () => measured++ });
  assert.equal(panel.hidden, false, 'expanding unhides before measuring');
  assert.equal(measured, 1);
  assert.equal(calls[0].frames[0].height, '0px');
  assert.equal(calls[0].frames[1].height, '120px');
  animateDisclosure(panel, false);
  assert.equal(calls[0].cancelled, true, 'rapid reverse cancels the previous animation');
  assert.equal(calls[1].frames[0].height, '60px', 'reverse starts from the current visual height');
  assert.equal(calls[1].frames[1].height, '0px');
  calls[1].resolve();
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(panel.hidden, true, 'collapse hides after the animation finishes');
  assert.deepEqual(panel.style.removed, ['height', 'overflow']);
  globalThis.matchMedia = () => ({ matches: true });
  const before = calls.length;
  panel.hidden = true;
  animateDisclosure(panel, true);
  assert.equal(calls.length, before, 'reduced motion switches without an animation');
  assert.equal(panel.hidden, false);
 } finally {
  if (originalMatchMedia === undefined) delete globalThis.matchMedia;
  else globalThis.matchMedia = originalMatchMedia;
  if (originalGetComputedStyle === undefined) delete globalThis.getComputedStyle;
  else globalThis.getComputedStyle = originalGetComputedStyle;
 }
});

test('search helpers share alias fields, normalization and fuzzy fallback', () => {
 assert.equal(normalizeSearchText('  ＳＨＡＮＧＨＡＩ  '), 'shanghai');
 assert.deepEqual(placeSearchTerms('外滩', { address: '中山东一路', aliases: 'The Bund' }), [
  '外滩',
  '中山东一路',
  'The Bund',
 ]);
 assert.deepEqual(placeSearchTerms('外滩', {}), ['外滩']);
 assert.equal(matchesSearchText('外滩 · 上海', '上海'), true);
 assert.equal(matchesSearchText('外滩', ''), true);
 assert.equal(matchesSearchText('外滩', 'wt'), false);
 assert.equal(
  matchesSearchText('外滩', 'wt', (text, query) => text === '外滩' && query === 'wt'),
  true,
 );
});

test('map helpers mount layer menus and bind guarded resize invalidation', () => {
 const calls = [];
 const menuArgs = [];
 let menu = null;
 const map = { invalidateSize: (options) => calls.push(options) };
 const L = {
  control: ({ position }) => ({
   position,
   addTo(target) {
    this.target = target;
    this.onAdd?.();
    return this;
   },
  }),
 };
 const holder = addMapLayerMenu(
  L,
  map,
  (...args) => {
   menuArgs.push(args);
   return { className: args[0] };
  },
  {
   className: 'sample-layer-control',
   options: [['routes', '连线']],
   checked: () => true,
   onChange() {},
   onCreate(value) {
    menu = value;
   },
  },
 );
 assert.equal(holder.position, 'topright');
 assert.equal(holder.target, map);
 assert.equal(menuArgs[0][0], 'sample-layer-control');
 assert.deepEqual(menu, { className: 'sample-layer-control' });

 const originalResizeObserver = globalThis.ResizeObserver;
 let callback = null;
 let observed = null;
 globalThis.ResizeObserver = class {
  constructor(fn) {
   callback = fn;
  }
  observe(node) {
   observed = node;
  }
  disconnect() {}
 };
 try {
  const element = {};
  const observer = bindMapResize(map, element, { options: { pan: false, animate: false } });
  assert.ok(observer);
  assert.equal(observed, element);
  callback([{ contentRect: { width: 0, height: 0 } }]);
  assert.equal(calls.length, 0, 'zero-size entries are ignored');
  callback([{ contentRect: { width: 400, height: 300 } }]);
  assert.deepEqual(calls, [{ pan: false, animate: false }]);
 } finally {
  if (originalResizeObserver === undefined) delete globalThis.ResizeObserver;
  else globalThis.ResizeObserver = originalResizeObserver;
 }
});
