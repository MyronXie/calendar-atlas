// Lightweight transient message component. Writes to the single #app-toast live region.
export function createToast({ $ }) {
 const el = $('app-toast');
 let timer = 0,
  last = '';
 function clear() {
  clearTimeout(timer);
  timer = 0;
  last = '';
  if (el && el.parentElement !== document.body && el.parentElement?.tagName === 'DIALOG')
   document.body.append(el);
  if (el) {
   el.textContent = '';
   el.removeAttribute('data-tone');
  }
 }
 function show(message, { tone = 'default', undo, duration = undo ? 5500 : 3200 } = {}) {
  if (!el) return;
  if (!message) {
   return;
  }
  if (!undo && message === last) return;
  clear();
  const modal = document.querySelector?.('dialog[open]:modal');
  if (modal?.append && el.nodeType) {
   modal.append(el);
   modal.addEventListener(
    'close',
    () => {
     if (el.parentElement === modal) clear();
    },
    { once: true },
   );
  }
  last = message;
  el.textContent = message;
  if (undo && el.append) {
   const button = document.createElement('button');
   button.type = 'button';
   button.textContent = '撤销';
   button.onclick = () => {
    clear();
    undo();
   };
   el.append(button);
  }
  if (tone === 'error') el.setAttribute('data-tone', 'error');
  else el.removeAttribute('data-tone');
  clearTimeout(timer);
  timer = setTimeout(clear, duration);
 }
 return { show, clear };
}
