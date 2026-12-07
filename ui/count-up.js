// Animate integer text counters in place, without changing server-rendered markup.
// Skips elements that contain child markup (e.g. a <small> suffix) and honours reduced motion.
export function countUpAll(root, selector = '[data-count-up]', { duration = 480 } = {}) {
 if (!root || typeof root.querySelectorAll !== 'function') return;
 const reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
 const raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : null;
 if (reduced || !raf) return;
 for (const el of root.querySelectorAll(selector)) {
  if (el.children && el.children.length) continue;
  const text = (el.textContent || '').trim();
  if (!/^\d+$/.test(text)) continue;
  const target = Number(text);
  if (!Number.isFinite(target) || target <= 0) continue;
  const start = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const tick = (now) => {
   // rAF timestamps can be slightly earlier than the captured start; clamp to avoid negative frames.
   const t = Math.min(1, Math.max(0, (now - start) / duration));
   const eased = 1 - Math.pow(1 - t, 3);
   el.textContent = String(Math.round(target * eased));
   if (t < 1) raf(tick);
   else el.textContent = String(target);
  };
  el.textContent = '0';
  raf(tick);
 }
}

// Animate a labelled counter such as "事件 · 128" / "地点 · 37".
export function countUpLabel(el, prefix, target, suffix = '', { duration = 480 } = {}) {
 if (!el) return;
 const value = Math.max(0, Math.round(Number(target) || 0));
 const reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
 const raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : null;
 const set = (v) => {
  el.textContent = prefix + v + suffix;
 };
 if (reduced || !raf) {
  set(value);
  return;
 }
 const start = typeof performance !== 'undefined' ? performance.now() : Date.now();
 set(0);
 const tick = (now) => {
  const t = Math.min(1, Math.max(0, (now - start) / duration));
  const eased = 1 - Math.pow(1 - t, 3);
  set(Math.round(value * eased));
  if (t < 1) raf(tick);
  else set(value);
 };
 raf(tick);
}
