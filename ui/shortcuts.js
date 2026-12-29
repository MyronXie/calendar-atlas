export function shiftRangeMonth([from, to], offset) {
 const endOfMonth = (year, month) => new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
 const [y, m, d] = to.split('-').map(Number);
 const whole = from === to.slice(0, 8) + '01' && d === endOfMonth(y, m - 1);
 return [from, to].map((value, index) => {
  const [year, month, day] = value.split('-').map(Number);
  const target = month - 1 + offset;
  const last = endOfMonth(year, target);
  return new Date(Date.UTC(year, target, whole && index ? last : Math.min(day, last)))
   .toISOString()
   .slice(0, 10);
 });
}
// Keyboard shortcut help overlay, opened with "?".
export function setupShortcuts() {
 const items = [
  ['/', '搜索事件'],
  ['Ctrl / Cmd + K', '打开命令面板'],
  ['← / →', '统计范围前移／后移一个月'],
  ['Esc', '关闭抽屉、弹窗或提示'],
  ['?', '显示本帮助'],
 ];
 let dialog = null;
 let previousFocus = null;
 function restoreFocus() {
  if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
  previousFocus = null;
 }
 function isTyping(event) {
  const target = event.target;
  return Boolean(
   target && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)),
  );
 }
 function build() {
  dialog = document.createElement('dialog');
  dialog.className = 'shortcuts-dialog';
  dialog.setAttribute('aria-labelledby', 'shortcuts-title');
  dialog.innerHTML =
   '<h2 id="shortcuts-title">键盘快捷键</h2><dl class="shortcuts-list">' +
   items.map(([key, label]) => '<div><dt><kbd>' + key + '</kbd></dt><dd>' + label + '</dd></div>').join('') +
   '</dl><div class="dialog-actions"><button type="button" class="primary" data-shortcuts-close aria-label="关闭">关闭</button></div>';
  document.body.append(dialog);
  dialog.onclose = restoreFocus;
  dialog.addEventListener('click', (event) => {
   if (event.target === dialog) dialog.close();
  });
  dialog.querySelector('[data-shortcuts-close]').onclick = () => dialog.close();
 }
 document.addEventListener?.('keydown', (event) => {
  if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
  if (event.key !== '?' || isTyping(event) || document.querySelector('dialog[open]')) return;
  event.preventDefault();
  previousFocus = document.activeElement;
  if (!dialog) build();
  if (!dialog.open) dialog.showModal();
 });
}
