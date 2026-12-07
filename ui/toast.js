// Lightweight transient message component. Writes to the single #app-toast live region.
export function createToast({ $ }) {
 const el = $('app-toast');
 let timer = 0,
  last = '';
 function clear() {
  clearTimeout(timer);
  timer = 0;
  last = '';
  if (el) {
   el.textContent = '';
   el.removeAttribute('data-tone');
  }
 }
 function show(message, { tone = 'default', duration = 3200 } = {}) {
  if (!el) return;
  if (!message) {
   return;
  }
  if (message === last) return;
  last = message;
  el.textContent = message;
  if (tone === 'error') el.setAttribute('data-tone', 'error');
  else el.removeAttribute('data-tone');
  clearTimeout(timer);
  timer = setTimeout(clear, duration);
 }
 return { show, clear };
}
