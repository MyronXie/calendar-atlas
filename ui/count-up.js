// Animate integer text counters in place, without changing server-rendered markup.
// Skips elements that contain child markup (e.g. a <small> suffix) and honours reduced motion.
import { prefersReducedMotion } from './motion.js';

const previousAll = new WeakMap();
const previousLabels = new WeakMap();
const animations = new WeakMap();
function motionCountDuration() {
 try {
  // CSS minification can rewrite 480ms as .48s. Animation frames use milliseconds.
  const raw = getComputedStyle(document.documentElement).getPropertyValue('--motion-count').trim();
  const value = parseFloat(raw);
  if (!Number.isFinite(value)) return 480;
  return /^[-+.\d]+s$/i.test(raw) ? value * 1000 : value;
 } catch {
  return 480;
 }
}
function animateCount(el, from, target, duration, set) {
 const animation = {};
 animations.set(el, animation);
 const reduced = prefersReducedMotion();
 if (reduced || duration <= 0 || typeof requestAnimationFrame !== 'function' || from === target) {
  set(target);
  return;
 }
 const start = performance.now();
 set(from);
 const tick = (now) => {
  if (animations.get(el) !== animation || el.isConnected === false) return;
  const t = Math.min(1, Math.max(0, (now - start) / duration));
  set(Math.round(from + (target - from) * (1 - Math.pow(1 - t, 3))));
  if (t < 1) requestAnimationFrame(tick);
 };
 requestAnimationFrame(tick);
}
export function countUpAll(root, selector, { duration = motionCountDuration() } = {}) {
 if (!root || typeof root.querySelectorAll !== 'function') return;
 for (const el of root.querySelectorAll(selector)) {
  if (el.children && el.children.length) continue;
  const text = (el.textContent || '').trim();
  if (!/^\d+$/.test(text)) continue;
  const target = Number(text);
  if (!Number.isFinite(target)) continue;
  const from = previousAll.get(el) ?? 0;
  previousAll.set(el, target);
  animateCount(el, from, target, duration, (number) => {
   el.textContent = String(number);
  });
 }
}

// Animate a labelled counter such as "事件 · 128" / "地点 · 37".
export function countUpLabel(el, prefix, target, suffix = '', { duration = motionCountDuration() } = {}) {
 if (!el) return;
 const value = Math.max(0, Math.round(Number(target) || 0));
 const set = (v) => {
  el.textContent = prefix + v + suffix;
 };
 const shown = String(el.textContent || '');
 const match = shown.startsWith(prefix) && shown.slice(prefix.length).match(/^\d+/);
 const from = match ? Number(match[0]) : (previousLabels.get(el) ?? 0);
 previousLabels.set(el, value);
 animateCount(el, from, value, duration, set);
}
