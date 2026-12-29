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
