// Shared modal-dialog helpers: focus capture/restore and small open/close
// wrappers. Nested dialogs keep working because callers decide which trigger
// should receive focus when a dialog closes.
export function restoreFocus(target) {
 if (!target?.isConnected) return false;
 target.focus?.({ preventScroll: true });
 return true;
}

export function openDialog(dialog, { focus = null } = {}) {
 if (!dialog) return false;
 const wasOpen = Boolean(dialog.open);
 if (!wasOpen) {
  if (typeof dialog.showModal === 'function') dialog.showModal();
  else dialog.setAttribute?.('open', '');
 }
 focus?.focus?.({ preventScroll: true });
 return !wasOpen;
}

export function closeDialog(dialog) {
 if (!dialog?.open) return false;
 if (typeof dialog.close === 'function') dialog.close();
 else dialog.removeAttribute?.('open');
 return true;
}

export function bindBackdropClose(dialog) {
 dialog?.addEventListener?.('click', (event) => {
  if (event.target === dialog) closeDialog(dialog);
 });
}

export function createFocusReturn(doc = globalThis.document) {
 let previous = null;
 return {
  capture(target) {
   previous = target !== undefined ? target : doc?.activeElement || null;
   return previous;
  },
  restore({ clear = true } = {}) {
   const target = previous;
   if (clear) previous = null;
   return restoreFocus(target);
  },
  clear() {
   previous = null;
  },
  get target() {
   return previous;
  },
 };
}
