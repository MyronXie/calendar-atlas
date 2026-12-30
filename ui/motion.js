// Shared motion helpers. Durations and easing come from CSS custom properties;
// reduced-motion and quick tab/view switches share the same cancellation path.
export function prefersReducedMotion() {
 return Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
}

export function scrollBehavior() {
 return prefersReducedMotion() ? 'instant' : 'smooth';
}

export function setPressed(button, active, className = 'active') {
 button?.classList?.toggle(className, active);
 button?.setAttribute?.('aria-pressed', String(Boolean(active)));
}

export function motionTiming(element, token) {
 if (!element?.animate || element.hidden || prefersReducedMotion()) return null;
 const styles = getComputedStyle(element);
 const duration = parseFloat(styles.getPropertyValue(token));
 return duration > 0 ? { duration, easing: styles.getPropertyValue('--ease-out').trim() } : null;
}

export function slideView(panel, offset, previous) {
 previous?.cancel();
 const timing = motionTiming(panel, '--motion-panel');
 if (!timing) return undefined;
 return panel.animate(
  [
   { transform: 'translateX(' + offset + 'px)', opacity: 0.78 },
   { transform: 'translateX(0)', opacity: 1 },
  ],
  timing,
 );
}

// Shared disclosure open/close motion for page sections and review modules.
// Cancels the previous animation so a rapid reverse toggle starts from the
// current visual height; reduced motion and non-browser DOMs switch at once.
const disclosureAnimations = new WeakMap();

export function animateDisclosure(panel, expanding, { onBeforeMeasure, onFinish } = {}) {
 if (!panel) return;
 const previous = disclosureAnimations.get(panel);
 const wasHidden = Boolean(panel.hidden);
 const currentHeight = previous
  ? panel.getBoundingClientRect?.().height || 0
  : wasHidden
    ? 0
    : panel.getBoundingClientRect?.().height || 0;
 previous?.animation?.cancel();
 disclosureAnimations.delete(panel);
 const finish = () => {
  panel.style?.removeProperty?.('height');
  panel.style?.removeProperty?.('overflow');
  panel.hidden = !expanding;
  onFinish?.();
 };
 if (expanding) {
  panel.hidden = false;
  onBeforeMeasure?.();
 }
 const timing = motionTiming(panel, '--motion-panel');
 if (!timing || typeof panel.animate !== 'function') {
  finish();
  return;
 }
 const natural = Number(panel.scrollHeight) || 0;
 const from = expanding ? (previous ? Math.min(currentHeight, natural) : 0) : currentHeight || natural;
 const to = expanding ? natural : 0;
 if (!Number.isFinite(from) || !Number.isFinite(to) || Math.abs(from - to) < 1) {
  finish();
  return;
 }
 if (panel.style) panel.style.overflow = 'hidden';
 if (panel.style) panel.style.height = from + 'px';
 const animation = panel.animate([{ height: from + 'px' }, { height: to + 'px' }], timing);
 const entry = { animation };
 disclosureAnimations.set(panel, entry);
 animation.finished
  .then(() => {
   if (disclosureAnimations.get(panel) !== entry) return;
   disclosureAnimations.delete(panel);
   finish();
  })
  .catch(() => {});
}

export function setupSlidingTabs(controls, onSelect, toggle = setPressed) {
 const buttons = [...controls];
 const nav = buttons[0]?.parentElement;
 nav?.style.setProperty('--tab-count', String(buttons.length));
 const indicate = (index) => nav?.style.setProperty('--active-tab', String(index));
 let activeIndex = Math.max(
  0,
  buttons.findIndex((button) => button.classList.contains?.('active')),
 );
 let animation;
 buttons.forEach((button, index) => button.setAttribute('aria-pressed', String(index === activeIndex)));
 indicate(activeIndex);
 buttons.forEach(
  (button, index) =>
   (button.onclick = () => {
    for (const item of buttons) toggle(item, item === button);
    indicate(index);
    const panel = onSelect(button, index);
    if (index !== activeIndex) animation = slideView(panel, Math.sign(index - activeIndex) * 10, animation);
    activeIndex = index;
   }),
 );
}
