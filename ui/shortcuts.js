// Keyboard shortcut help overlay, opened with "?".
export function createShortcuts({ $ }) {
 const items = [
  ['/', '聚焦搜索框'],
  ['Ctrl / Cmd + K', '打开命令面板'],
  ['← / →', '切换到上一 / 下一个统计月份'],
  ['Esc', '关闭抽屉、弹窗或提示'],
  ['?', '显示本帮助'],
 ];
 let dialog = null;
 function isTyping(event) {
  const target = event.target;
  return Boolean(
   target && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)),
  );
 }
 function build() {
  dialog = document.createElement('dialog');
  dialog.className = 'shortcuts-dialog';
  dialog.innerHTML =
   '<h2>键盘快捷键</h2><dl class="shortcuts-list">' +
   items.map(([key, label]) => '<div><dt><kbd>' + key + '</kbd></dt><dd>' + label + '</dd></div>').join('') +
   '</dl><div class="dialog-actions"><button type="button" class="primary" data-shortcuts-close>关闭</button></div>';
  document.body.append(dialog);
  dialog.querySelector('[data-shortcuts-close]').onclick = () => dialog.close();
 }
 document.addEventListener?.('keydown', (event) => {
  if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
  if (event.key !== '?' || isTyping(event) || document.querySelector('dialog[open]')) return;
  event.preventDefault();
  if (!dialog) build();
  if (!dialog.open) dialog.showModal();
 });
 return {
  open: () => {
   if (!dialog) build();
   if (!dialog.open) dialog.showModal();
  },
 };
}
