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
  const dialogs = [...(document.querySelectorAll?.('dialog[open]') || [])].filter((dialog) => dialog.open);
  const modal = dialogs[dialogs.length - 1];
  // The alias dialog closes immediately after saving, so its undo toast must
  // stay in the underlying persistent dialog instead of being removed with it.
  const host = modal?.id === 'partner-alias-dialog' ? dialogs[dialogs.length - 2] || document.body : modal;
  if (host?.append && el.nodeType) {
   host.append(el);
   if (host.tagName === 'DIALOG') {
    host.addEventListener(
     'close',
     () => {
      if (el.parentElement === host) clear();
     },
     { once: true },
    );
   }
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
