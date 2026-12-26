// Report/PNG preview dialog: renders a canvas, shows it, then saves as PNG.
// Extracted from app.js; createReportPreview() owns its own request state.
export function createReportPreview({ $, clearTripExportMap }) {
 const reportPreviewDialog = $('report-preview-dialog'),
  reportPreviewImage = $('report-preview-image');
 const reportPreviewSave = $('report-preview-save'),
  reportPreviewStatus = $('report-preview-status');
 const layout = $('report-preview-layout');
 const share = $('report-share');
 const position = $('report-preview-position');
 const ANNUAL_LAYOUTS = [
  ['card', '数据洞察'],
  ['national', '全国足迹'],
  ['shanghai', '上海足迹'],
 ];
 const TRIP_LAYOUTS = [
  ['full', '完整'],
  ['card', '4:5'],
 ];
 let annualPreview = false;
 function setLayoutOptions(options, selected) {
  layout.innerHTML = options
   .map(([value, label]) => '<option value="' + value + '">' + label + '</option>')
   .join('');
  layout.value = selected;
 }
 let gesture = null;
 function step(delta) {
  if (!annualPreview || !reportPreviewDialog.open) return;
  const next = (layout.selectedIndex + delta + ANNUAL_LAYOUTS.length) % ANNUAL_LAYOUTS.length;
  layout.value = ANNUAL_LAYOUTS[next][0];
  return layout.onchange();
 }
 reportPreviewImage.addEventListener('keydown', (event) => {
  if (!annualPreview || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
  event.preventDefault();
  step(event.key === 'ArrowRight' ? 1 : -1);
 });
 reportPreviewImage.addEventListener('pointerdown', (event) => {
  if (!annualPreview || !event.isPrimary || event.button !== 0) {
   gesture = null;
   return;
  }
  gesture = { id: event.pointerId, x: event.clientX, y: event.clientY };
  reportPreviewImage.setPointerCapture?.(event.pointerId);
 });
 reportPreviewImage.addEventListener('pointermove', (event) => {
  if (gesture?.id !== event.pointerId) return;
  const dy = Math.abs(event.clientY - gesture.y);
  if (dy > 12 && dy > Math.abs(event.clientX - gesture.x)) gesture = null;
 });
 reportPreviewImage.addEventListener('pointercancel', () => {
  gesture = null;
 });
 reportPreviewImage.addEventListener('pointerup', (event) => {
  if (gesture?.id !== event.pointerId) return;
  const dx = event.clientX - gesture.x,
   dy = event.clientY - gesture.y;
  gesture = null;
  if (Math.abs(dx) >= 40 && Math.abs(dx) > Math.abs(dy) * 1.5) step(dx < 0 ? 1 : -1);
 });
 function resetShare() {
  share.hidden = true;
  share.onclick = null;
 }
 async function prepareShare(result, current) {
  if (!navigator.share || !navigator.canShare || !globalThis.isSecureContext) return;
  try {
   const png = await encodePng(result.canvas);
   if (!current()) return;
   const files = [new File([png], safeFilename(result.filename) + '.png', { type: 'image/png' })];
   if (!navigator.canShare({ files })) return;
   share.hidden = false;
   share.onclick = async () => {
    if (!current()) return;
    try {
     await navigator.share({ files });
    } catch (error) {
     if (current() && error.name !== 'AbortError')
      reportPreviewStatus.textContent = '分享不可用，请下载 PNG。';
    }
   };
  } catch {
   /* Download remains available without native file sharing. */
  }
 }
 let reportPreviewRequest = 0,
  preparedReport;
 async function encodePng(image) {
  const png = await new Promise((resolve) => image.toBlob(resolve, 'image/png'));
  if (!png) throw Error('PNG 编码失败');
  return png;
 }
 function safeFilename(name) {
  const base = String(name || '')
   .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-')
   .replace(/\s+/g, ' ')
   .trim()
   .slice(0, 120);
  return base || 'atlas-export';
 }
 function downloadImage(png, filename, dialog) {
  const url = URL.createObjectURL(png);
  const link = document.createElement('a');
  link.download = safeFilename(filename) + '.png';
  link.href = url;
  // A native modal makes the surrounding page inert.
  dialog.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
 }
 function openReportPreview(title, trip, renderPreview) {
  $('report-preview-title').textContent = title;
  $('trip-share-options').hidden = !trip;
  annualPreview = !trip;
  gesture = null;
  position.hidden = trip;
  position.textContent = '';
  reportPreviewImage.classList.toggle('annual-slides', annualPreview);
  setLayoutOptions(trip ? TRIP_LAYOUTS : ANNUAL_LAYOUTS, trip ? 'full' : 'card');
  reportPreviewSave.disabled = true;
  layout.onchange = () => renderPreview();
  reportPreviewDialog.showModal();
  return renderPreview();
 }
 async function prepareReportPreview(render, errorMessage) {
  const request = ++reportPreviewRequest;
  const current = () => reportPreviewDialog.open && request === reportPreviewRequest;
  preparedReport = null;
  resetShare();
  reportPreviewSave.disabled = true;
  reportPreviewStatus.textContent = '正在生成预览…';
  reportPreviewImage.setAttribute('aria-busy', 'true');
  if (!reportPreviewImage.querySelector('canvas')) {
   reportPreviewImage.innerHTML =
    '<div class="loading-placeholder preview-placeholder" aria-hidden="true"></div>';
  }
  reportPreviewImage.hidden = false;
  try {
   if (typeof requestAnimationFrame === 'function')
    await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
   if (!current()) return;
   const selected = layout.value;
   const result = await render(current, selected);
   if (!current()) return;
   result.canvas.setAttribute('role', 'img');
   result.canvas.setAttribute('aria-label', result.label);
   reportPreviewImage.replaceChildren(result.canvas);
   reportPreviewImage.scrollTop = 0;
   reportPreviewImage.hidden = false;
   if (annualPreview) {
    const index = ANNUAL_LAYOUTS.findIndex(([key]) => key === selected);
    position.textContent = index + 1 + ' / ' + ANNUAL_LAYOUTS.length + '　左右滑动切换';
   }
   preparedReport = result;
   void prepareShare(result, current);
   reportPreviewSave.disabled = false;
   reportPreviewStatus.textContent = result.notice || '';
  } catch {
   if (!current()) return;
   reportPreviewImage.replaceChildren();
   reportPreviewImage.hidden = true;
   position.textContent = '';
   reportPreviewStatus.textContent = errorMessage();
  } finally {
   if (current()) reportPreviewImage.setAttribute('aria-busy', 'false');
  }
 }
 $('report-preview-close').onclick = () => reportPreviewDialog.close();
 reportPreviewDialog.onclose = () => {
  if (reportPreviewDialog.open) return;
  ++reportPreviewRequest;
  preparedReport = null;
  resetShare();
  layout.onchange = null;
  annualPreview = false;
  gesture = null;
  position.hidden = true;
  position.textContent = '';
  reportPreviewImage.classList.remove('annual-slides');
  clearTripExportMap();
  reportPreviewImage.replaceChildren();
  reportPreviewImage.hidden = true;
  reportPreviewImage.setAttribute('aria-busy', 'false');
  reportPreviewSave.disabled = true;
  reportPreviewStatus.textContent = '';
 };
 reportPreviewSave.onclick = async () => {
  const prepared = preparedReport;
  if (!prepared) return;
  const current = () => reportPreviewDialog.open && preparedReport === prepared;
  reportPreviewSave.disabled = true;
  reportPreviewStatus.textContent = '正在生成 PNG…';
  try {
   const png = await encodePng(prepared.canvas);
   if (!current()) return;
   downloadImage(png, prepared.filename, reportPreviewDialog);
   reportPreviewStatus.textContent = '已生成 PNG。请在浏览器的下载列表查看。';
  } catch {
   if (current())
    reportPreviewStatus.textContent = '浏览器未能保存 PNG。请关闭其他页面后重试，或用桌面浏览器导出。';
  } finally {
   if (current()) reportPreviewSave.disabled = false;
  }
 };
 return { openReportPreview, prepareReportPreview };
}
