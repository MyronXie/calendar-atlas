// App boot helpers shared by the entry module.
export function setupDialogDocking({ $, openOrder, isMobile = () => false }) {
 if (typeof document === 'undefined' || typeof MutationObserver !== 'function' || !document.body) return;
 const mainIds = new Set(['trip-dialog', 'annual-review']);
 const overlayIds = new Set(['report-preview-dialog']);
 const isDockable = (dialog) =>
  Boolean(
   dialog?.tagName === 'DIALOG' &&
   dialog.classList?.contains('atlas-dialog') &&
   !mainIds.has(dialog.id) &&
   !overlayIds.has(dialog.id) &&
   !dialog.classList.contains('report-preview-dialog'),
  );
 const clearDialog = (dialog) => {
  dialog.classList.remove('is-docked-right');
  dialog.style.removeProperty('--dock-left');
  dialog.style.removeProperty('--dock-top');
 };
 const clearAll = () => {
  for (const dialog of document.querySelectorAll('dialog.atlas-dialog.is-docked-right')) clearDialog(dialog);
 };
 const mainDialog = () => {
  const annual = $('annual-review');
  if (annual?.open) return annual;
  const trip = $('trip-dialog');
  return trip?.open ? trip : null;
 };
 let frame = 0;
 const layout = () => {
  frame = 0;
  for (let index = openOrder.length - 1; index >= 0; index--) {
   const dialog = openOrder[index];
   if (!dialog?.open || !dialog.isConnected) {
    openOrder.splice(index, 1);
    if (dialog) clearDialog(dialog);
   }
  }
  for (const dialog of document.querySelectorAll('dialog.atlas-dialog.is-docked-right')) {
   if (!dialog.open || !isDockable(dialog)) clearDialog(dialog);
  }
  const main = mainDialog();
  if (!main || isMobile() || !openOrder.length) {
   clearAll();
   return;
  }
  clearAll();
  const mainRect = main.getBoundingClientRect();
  const gap = 12;
  const margin = 12;
  const left = Math.round(mainRect.right + gap);
  const availableWidth = window.innerWidth - left - margin;
  const top = Math.max(margin, Math.round(mainRect.top));
  const availableHeight = window.innerHeight - top - margin;
  if (availableWidth <= 0 || availableHeight <= 0) return;
  const measured = [];
  let usedHeight = 0;
  let fits = true;
  for (const dialog of openOrder) {
   if (!isDockable(dialog)) continue;
   const rect = dialog.getBoundingClientRect();
   if (!rect.width || !rect.height) continue;
   if (rect.width > availableWidth) fits = false;
   usedHeight += rect.height + (measured.length ? gap : 0);
   measured.push({ dialog, height: rect.height });
  }
  if (!measured.length || !fits || usedHeight > availableHeight) return;
  let y = top;
  for (const { dialog, height } of measured) {
   dialog.classList.add('is-docked-right');
   dialog.style.setProperty('--dock-left', left + 'px');
   dialog.style.setProperty('--dock-top', Math.round(y) + 'px');
   y += height + gap;
  }
 };
 const schedule = () => {
  if (frame) return;
  frame = typeof requestAnimationFrame === 'function' ? requestAnimationFrame(layout) : setTimeout(layout, 0);
 };
 const syncOrder = (dialog) => {
  if (!dialog || dialog.tagName !== 'DIALOG') return;
  const index = openOrder.indexOf(dialog);
  if (index >= 0) openOrder.splice(index, 1);
  if (dialog.open) openOrder.push(dialog);
  if (!dialog.open || !isDockable(dialog)) clearDialog(dialog);
  schedule();
 };
 for (const dialog of document.querySelectorAll('dialog.atlas-dialog')) {
  if (dialog.open) syncOrder(dialog);
 }
 const observer = new MutationObserver((mutations) => {
  let changed = false;
  for (const mutation of mutations) {
   if (
    mutation.type === 'attributes' &&
    mutation.attributeName === 'open' &&
    mutation.target?.tagName === 'DIALOG'
   ) {
    syncOrder(mutation.target);
    changed = true;
   } else if (mutation.type === 'childList') {
    for (const node of mutation.addedNodes || []) {
     if (node?.nodeType !== 1) continue;
     if (node.tagName === 'DIALOG' && node.open) {
      syncOrder(node);
      changed = true;
     } else if (node.querySelectorAll) {
      for (const dialog of node.querySelectorAll('dialog.atlas-dialog')) {
       if (dialog.open) {
        syncOrder(dialog);
        changed = true;
       }
      }
     }
    }
   }
  }
  if (changed) schedule();
 });
 observer.observe(document.body, {
  subtree: true,
  attributes: true,
  attributeFilter: ['open'],
  childList: true,
 });
 globalThis.addEventListener?.('resize', schedule, { passive: true });
 globalThis.visualViewport?.addEventListener?.('resize', schedule, { passive: true });
 if (typeof ResizeObserver === 'function') {
  const resizeObserver = new ResizeObserver(schedule);
  for (const id of mainIds) {
   const dialog = $(id);
   if (dialog) resizeObserver.observe(dialog);
  }
 }
}
