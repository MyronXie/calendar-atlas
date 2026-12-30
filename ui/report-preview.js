// Report/PNG preview dialog: renders a canvas, shows it, then saves as PNG.
// Extracted from app.js; createReportPreview() owns its own request state.
import { encodePng, safeFilename, downloadPng } from './share-export.js';

export function createReportPreview({ $, clearTripExportMap }) {
 const reportPreviewDialog = $('report-preview-dialog'),
  reportPreviewImage = $('report-preview-image');
 const reportPreviewSave = $('report-preview-save'),
  reportPreviewStatus = $('report-preview-status');
 const layout = $('report-preview-layout');
 const share = $('report-share');
 const position = $('report-preview-position');
 const navigation = $('report-preview-nav');
 const hidePartners = $('report-hide-partners'),
  hidePlaces = $('report-hide-places'),
  hidePartnersOption = $('report-hide-partners-option'),
  hidePlacesOption = $('report-hide-places-option');
 const privacyOptions = () => ({
  hidePartners: Boolean(hidePartners?.checked),
  hidePlaces: Boolean(hidePlaces?.checked),
 });
 function resetPrivacyOptions() {
  if (hidePartners) hidePartners.checked = false;
  if (hidePlaces) hidePlaces.checked = false;
 }
 function syncShareOptionVisibility(trip) {
  const fieldset = $('trip-share-options');
  const hasPrivacy = Boolean(hidePartners && hidePlaces);
  if (fieldset) fieldset.hidden = !trip && !hasPrivacy;
  for (const id of ['trip-share-people', 'trip-share-places', 'trip-share-lines', 'trip-share-map']) {
   const label = $(id)?.closest?.('label');
   if (label) label.hidden = !trip;
  }
  if (hidePartnersOption) hidePartnersOption.hidden = trip;
  if (hidePlacesOption) hidePlacesOption.hidden = trip;
 }
 $('report-preview-prev').onclick = () => step(-1);
 $('report-preview-next').onclick = () => step(1);
 navigation.addEventListener('keydown', (event) => {
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
  event.preventDefault();
  step(event.key === 'ArrowLeft' ? -1 : 1);
 });
 const ANNUAL_LAYOUTS = [
  ['card', '数据洞察'],
  ['national', '全国足迹'],
  ['shanghai', '上海足迹'],
 ];
 const TRIP_LAYOUTS = [
  ['full', '完整'],
  ['card', '4:5'],
 ];
 const GRID_MIN_CARD = 300;
 const GRID_GAP = 12;
 const GRID_MAX_WIDTH = 1540;
 let annualPreview = false;
 let tripPreview = false;
 let annualIndex = 0;
 let gridMode = false;
 let preparedSlides = [];
 let previewRender = null;
 let gesture = null;
 let suppressClick = false;
 let pointerSlide = null;
 let resizeTimer = 0;
 let shareVersion = 0;
 let shareAttempt = 0;
 const pngEncodes = new WeakMap();
 function previewPng(canvas) {
  if (!pngEncodes.has(canvas)) {
   pngEncodes.set(
    canvas,
    encodePng(canvas).catch((error) => {
     pngEncodes.delete(canvas);
     throw error;
    }),
   );
  }
  return pngEncodes.get(canvas);
 }
 function setLayoutOptions(options, selected) {
  layout.innerHTML = options
   .map(([value, label]) => '<option value="' + value + '">' + label + '</option>')
   .join('');
  layout.value = selected;
 }
 function canShowGrid() {
  if (!annualPreview || typeof window === 'undefined') return false;
  const viewport =
   Number(globalThis.document?.documentElement?.clientWidth) || Number(window.innerWidth) || 0;
  if (!viewport) return false;
  const padding = viewport <= 650 ? 24 : 40;
  const available = Math.min(viewport * 0.97, GRID_MAX_WIDTH) - padding;
  return available >= GRID_MIN_CARD * ANNUAL_LAYOUTS.length + GRID_GAP * (ANNUAL_LAYOUTS.length - 1);
 }
 function updatePosition() {
  if (!annualPreview) return;
  const name = ANNUAL_LAYOUTS[annualIndex]?.[1] || '';
  position.textContent = (name ? name + ' ' : '') + (annualIndex + 1) + '/' + ANNUAL_LAYOUTS.length;
 }
 function failedSlide(layoutKey, error) {
  const label = ANNUAL_LAYOUTS.find(([key]) => key === layoutKey)?.[1] || '图片';
  const reason = String(error?.message || '地图加载失败，无法生成该图。');
  return {
   failed: true,
   layout: layoutKey,
   label,
   filename: label,
   canvas: null,
   notice: reason.includes(label) ? reason : label + '：' + reason,
  };
 }
 function downloadName() {
  if (annualPreview) return ANNUAL_LAYOUTS[annualIndex]?.[1] || '图片';
  if (tripPreview) return TRIP_LAYOUTS.find(([value]) => value === layout.value)?.[1] || '行程';
  return '图片';
 }
 function updateDownloadLabel() {
  const name = downloadName();
  const label = '下载' + name + ' PNG';
  reportPreviewSave.setAttribute('aria-label', label);
  reportPreviewSave.title = label;
  const text = reportPreviewSave.querySelector?.('.report-download-label');
  if (text) text.textContent = '下载' + name + ' PNG';
 }
 function resetDownloadLabel() {
  reportPreviewSave.setAttribute('aria-label', '下载 PNG');
  reportPreviewSave.title = '下载 PNG';
  const text = reportPreviewSave.querySelector?.('.report-download-label');
  if (text) text.textContent = '下载';
 }
 function applyActiveSlide() {
  if (!gridMode || preparedSlides.length !== ANNUAL_LAYOUTS.length) return;
  for (const card of reportPreviewImage.querySelectorAll('[data-slide]')) {
   card.setAttribute('aria-pressed', String(Number(card.dataset.slide) === annualIndex));
  }
  const result = preparedSlides[annualIndex];
  preparedReport = result;
  reportPreviewSave.disabled = !result || Boolean(result.failed);
  updateDownloadLabel();
  updatePosition();
  resetShare();
  reportPreviewStatus.textContent = result ? result.notice || '' : '正在生成预览…';
  if (!result || result.failed) return;
  void prepareShare(
   result,
   () =>
    reportPreviewDialog.open &&
    gridMode &&
    preparedReport === result &&
    preparedSlides[annualIndex] === result,
   ANNUAL_LAYOUTS[annualIndex][0],
  );
 }
 function selectAnnualSlide(index) {
  if (!annualPreview || !reportPreviewDialog.open) return;
  const next = ((index % ANNUAL_LAYOUTS.length) + ANNUAL_LAYOUTS.length) % ANNUAL_LAYOUTS.length;
  if (next === annualIndex) return;
  annualIndex = next;
  if (gridMode && preparedSlides.length === ANNUAL_LAYOUTS.length) {
   applyActiveSlide();
   return;
  }
  updatePosition();
  if (previewRender) void previewRender();
 }
 function step(delta) {
  selectAnnualSlide(annualIndex + delta);
 }
 reportPreviewImage.addEventListener('keydown', (event) => {
  if (!annualPreview || !reportPreviewDialog.open) return;
  const card = event.target?.closest?.('[data-slide]');
  if (event.key === 'ArrowLeft') {
   event.preventDefault();
   step(-1);
  } else if (event.key === 'ArrowRight') {
   event.preventDefault();
   step(1);
  } else if (event.key === 'Home') {
   event.preventDefault();
   selectAnnualSlide(0);
  } else if (event.key === 'End') {
   event.preventDefault();
   selectAnnualSlide(ANNUAL_LAYOUTS.length - 1);
  } else if ((event.key === 'Enter' || event.key === ' ') && !gridMode) {
   event.preventDefault();
   step(1);
  } else return;
  if (card) reportPreviewImage.querySelector('[data-slide="' + annualIndex + '"]')?.focus();
 });
 reportPreviewImage.addEventListener('pointerdown', (event) => {
  if (!annualPreview || !event.isPrimary || event.button !== 0) {
   gesture = null;
   return;
  }
  suppressClick = false;
  const slideTarget = event.target?.closest?.('[data-slide]');
  pointerSlide = slideTarget ? Number(slideTarget.dataset.slide) : null;
  gesture = { id: event.pointerId, x: event.clientX, y: event.clientY };
  reportPreviewImage.setPointerCapture?.(event.pointerId);
 });
 reportPreviewImage.addEventListener('pointermove', (event) => {
  if (gesture?.id !== event.pointerId) return;
  const dy = Math.abs(event.clientY - gesture.y);
  if (dy > 12 && dy > Math.abs(event.clientX - gesture.x)) {
   suppressClick = true;
   gesture = null;
  }
 });
 reportPreviewImage.addEventListener('pointercancel', () => {
  gesture = null;
 });
 reportPreviewImage.addEventListener('pointerup', (event) => {
  if (gesture?.id !== event.pointerId) return;
  const dx = event.clientX - gesture.x,
   dy = event.clientY - gesture.y;
  gesture = null;
  suppressClick = Math.max(Math.abs(dx), Math.abs(dy)) > 12;
  if (Math.abs(dx) >= 40 && Math.abs(dx) > Math.abs(dy) * 1.5) {
   step(dx < 0 ? 1 : -1);
  } else if (!suppressClick && event.pointerType === 'touch') {
   // A tap immediately after a swipe can end without a click.
   suppressClick = true;
   activateAt(event);
  }
 });
 reportPreviewImage.addEventListener('click', (event) => {
  if (!annualPreview || !reportPreviewDialog.open) return;
  // The synthetic click can arrive well after pointerup. A fresh pointerdown resets this.
  if (suppressClick) {
   suppressClick = false;
   if (event.detail || event.clientX || !gridMode) return;
  }
  activateAt(event);
 });
 function activateAt(event) {
  const card = event.target?.closest?.('[data-slide]');
  if (gridMode) {
   const slide = card ? Number(card.dataset.slide) : pointerSlide;
   if (Number.isFinite(slide)) selectAnnualSlide(slide);
   return;
  }
  const rect = reportPreviewImage.getBoundingClientRect?.() || { left: 0, width: 0 };
  const leftHalf =
   rect.width > 0 && typeof event.clientX === 'number' && event.clientX < rect.left + rect.width / 2;
  step(leftHalf ? -1 : 1);
 }
 function resetShare() {
  shareVersion++;
  shareAttempt++;
  share.hidden = true;
  share.onclick = null;
 }
 async function prepareShare(result, current, layoutKey) {
  share.hidden = true;
  share.onclick = null;
  // Data insights shares the download path only; map cards and trips keep native sharing.
  if (!result || (annualPreview && layoutKey === 'card')) return;
  if (!navigator.share || !navigator.canShare || !globalThis.isSecureContext) return;
  const version = ++shareVersion;
  try {
   const png = await previewPng(result.canvas);
   if (version !== shareVersion || !current()) return;
   const files = [new File([png], safeFilename(result.filename) + '.png', { type: 'image/png' })];
   if (!navigator.canShare({ files })) return;
   share.hidden = false;
   share.onclick = async () => {
    if (version !== shareVersion || !current()) return;
    const attempt = ++shareAttempt;
    reportPreviewStatus.textContent = result.notice || '';
    try {
     await navigator.share({ files });
     if (attempt !== shareAttempt || version !== shareVersion || !current()) return;
     reportPreviewStatus.textContent = result.notice || '';
    } catch (error) {
     if (attempt !== shareAttempt || version !== shareVersion || !current()) return;
     reportPreviewStatus.textContent =
      error?.name === 'AbortError' ? result.notice || '' : '分享不可用，请下载 PNG。';
    }
   };
  } catch {
   /* Download remains available without native file sharing. */
  }
 }
 let reportPreviewRequest = 0,
  preparedReport;
 function openReportPreview(title, trip, renderPreview) {
  $('report-preview-title').textContent = title;
  syncShareOptionVisibility(trip);
  resetPrivacyOptions();
  annualPreview = !trip;
  tripPreview = trip;
  previewRender = renderPreview;
  annualIndex = 0;
  gridMode = false;
  preparedSlides = [];
  gesture = null;
  suppressClick = false;
  pointerSlide = null;
  resetShare();
  reportPreviewDialog.classList.remove('annual-grid');
  reportPreviewDialog.classList.remove('is-docked-right');
  reportPreviewDialog.style.removeProperty('--dock-left');
  reportPreviewDialog.style.removeProperty('--dock-top');
  reportPreviewImage.classList.remove('annual-grid');
  if (trip) reportPreviewImage.removeAttribute('aria-describedby');
  else reportPreviewImage.setAttribute('aria-describedby', 'report-preview-position');
  navigation.hidden = trip || ANNUAL_LAYOUTS.length < 2;
  position.textContent = '';
  reportPreviewImage.classList.toggle('annual-slides', annualPreview);
  reportPreviewImage.hidden = false;
  if (trip) {
   layout.hidden = false;
   setLayoutOptions(TRIP_LAYOUTS, 'full');
   layout.onchange = () => renderPreview();
  } else {
   layout.hidden = true;
   layout.innerHTML = '';
   layout.onchange = null;
  }
  updateDownloadLabel();
  reportPreviewSave.disabled = true;
  reportPreviewStatus.textContent = '';
  reportPreviewDialog.showModal();
  return renderPreview();
 }
 function updateGridCard(button, result, index) {
  button.classList.toggle('is-failed', Boolean(result?.failed));
  button.replaceChildren();
  if (!result) {
   button.setAttribute('aria-label', ANNUAL_LAYOUTS[index][1] + '，正在生成');
   return;
  }
  if (result.failed) {
   button.setAttribute('aria-label', ANNUAL_LAYOUTS[index][1] + '，生成失败');
   const state = document.createElement('span');
   state.className = 'annual-slide-failed';
   state.setAttribute('role', 'alert');
   const title = document.createElement('strong');
   title.textContent = ANNUAL_LAYOUTS[index][1];
   const detail = document.createElement('span');
   detail.textContent = result.notice;
   state.append(title, detail);
   button.append(state);
  } else {
   button.setAttribute('aria-label', ANNUAL_LAYOUTS[index][1] + '，选择此图');
   const canvas = result.canvas;
   canvas.setAttribute('aria-hidden', 'true');
   canvas.removeAttribute?.('role');
   canvas.removeAttribute?.('aria-label');
   button.append(canvas);
  }
 }
 async function renderSlide(render, current, key) {
  try {
   return await render(current, key, privacyOptions());
  } catch (error) {
   return failedSlide(key, error);
  }
 }
 async function prepareReportPreview(render, errorMessage, changedLayout) {
  const changedIndex = ANNUAL_LAYOUTS.findIndex(([key]) => key === changedLayout);
  if (changedIndex >= 0) {
   if (!canShowGrid() && !gridMode && annualIndex !== changedIndex) return;
   const button = reportPreviewImage.querySelector('[data-slide="' + changedIndex + '"]');
   if (gridMode && canShowGrid() && button && preparedSlides.length === ANNUAL_LAYOUTS.length) {
    const request = ++reportPreviewRequest;
    const current = () => reportPreviewDialog.open && request === reportPreviewRequest;
    preparedSlides[changedIndex] = null;
    updateGridCard(button, null, changedIndex);
    if (annualIndex === changedIndex) applyActiveSlide();
    const result = await renderSlide(render, current, changedLayout);
    if (!current()) return;
    preparedSlides[changedIndex] = result;
    updateGridCard(button, result, changedIndex);
    if (annualIndex === changedIndex) applyActiveSlide();
    return;
   }
  }
  const request = ++reportPreviewRequest;
  const current = () => reportPreviewDialog.open && request === reportPreviewRequest;
  preparedReport = null;
  preparedSlides = [];
  resetShare();
  reportPreviewSave.disabled = true;
  resetDownloadLabel();
  reportPreviewStatus.textContent = '正在生成预览…';
  reportPreviewImage.setAttribute('aria-busy', 'true');
  if (
   !reportPreviewImage.querySelector('canvas') &&
   !reportPreviewImage.querySelector('.preview-failed-card')
  ) {
   reportPreviewImage.innerHTML =
    '<div class="loading-placeholder preview-placeholder" aria-hidden="true"></div>';
  }
  try {
   if (typeof requestAnimationFrame === 'function')
    await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
   if (!current()) return;
   gridMode = canShowGrid();
   reportPreviewDialog.classList.toggle('annual-grid', gridMode);
   reportPreviewImage.classList.toggle('annual-grid', gridMode);
   if (annualPreview && gridMode) {
    const results = [];
    for (const [key] of ANNUAL_LAYOUTS) {
     const result = await renderSlide(render, current, key);
     if (!current()) return;
     results.push(result);
    }
    preparedSlides = results;
    const nodes = results.map((result, index) => {
     const button = document.createElement('button');
     button.type = 'button';
     button.className = 'annual-slide-card';
     button.dataset.slide = String(index);
     updateGridCard(button, result, index);
     return button;
    });
    reportPreviewImage.replaceChildren(...nodes);
    reportPreviewImage.scrollTop = 0;
    reportPreviewImage.hidden = false;
    applyActiveSlide();
    reportPreviewStatus.textContent = preparedReport?.notice || '';
   } else {
    const selected = tripPreview ? layout.value : ANNUAL_LAYOUTS[annualIndex][0];
    const result = await renderSlide(render, current, selected);
    if (!current()) return;
    if (result.failed) {
     const failure = document.createElement('div');
     failure.className = 'preview-failed-card';
     failure.setAttribute('role', 'alert');
     const title = document.createElement('strong');
     title.textContent = result.label;
     const detail = document.createElement('span');
     detail.textContent = result.notice;
     failure.append(title, detail);
     reportPreviewImage.replaceChildren(failure);
     reportPreviewImage.scrollTop = 0;
     reportPreviewImage.hidden = false;
     preparedSlides = [result];
     preparedReport = result;
     updateDownloadLabel();
     if (annualPreview) updatePosition();
     resetShare();
     reportPreviewSave.disabled = true;
     reportPreviewStatus.textContent = result.notice;
    } else {
     result.canvas.setAttribute('role', 'img');
     result.canvas.setAttribute('aria-label', result.label);
     reportPreviewImage.replaceChildren(result.canvas);
     reportPreviewImage.scrollTop = 0;
     reportPreviewImage.hidden = false;
     preparedSlides = [result];
     preparedReport = result;
     updateDownloadLabel();
     if (annualPreview) updatePosition();
     void prepareShare(result, current, selected);
     reportPreviewSave.disabled = false;
     reportPreviewStatus.textContent = result.notice || '';
    }
   }
  } catch {
   if (!current()) return;
   reportPreviewImage.replaceChildren();
   reportPreviewImage.hidden = true;
   reportPreviewDialog.classList.remove('annual-grid');
   reportPreviewImage.classList.remove('annual-grid');
   preparedReport = null;
   updatePosition();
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
  preparedSlides = [];
  resetShare();
  layout.onchange = null;
  annualPreview = false;
  tripPreview = false;
  gridMode = false;
  annualIndex = 0;
  previewRender = null;
  gesture = null;
  clearTimeout(resizeTimer);
  navigation.hidden = true;
  position.textContent = '';
  reportPreviewDialog.classList.remove('annual-grid');
  reportPreviewDialog.classList.remove('is-docked-right');
  reportPreviewDialog.style.removeProperty('--dock-left');
  reportPreviewDialog.style.removeProperty('--dock-top');
  reportPreviewImage.classList.remove('annual-grid');
  reportPreviewImage.classList.remove('annual-slides');
  clearTripExportMap();
  reportPreviewImage.replaceChildren();
  reportPreviewImage.hidden = true;
  reportPreviewImage.setAttribute('aria-busy', 'false');
  reportPreviewSave.disabled = true;
  resetDownloadLabel();
  reportPreviewStatus.textContent = '';
 };
 reportPreviewSave.onclick = async () => {
  const prepared = preparedReport;
  if (!prepared || prepared.failed || !prepared.canvas) return;
  const version = shareVersion;
  const current = () => reportPreviewDialog.open && preparedReport === prepared && shareVersion === version;
  shareAttempt++;
  reportPreviewSave.disabled = true;
  reportPreviewStatus.textContent = '正在生成 PNG…';
  try {
   const png = await previewPng(prepared.canvas);
   if (!current()) return;
   downloadPng(png, prepared.filename, reportPreviewDialog);
   reportPreviewStatus.textContent = '已生成 PNG，请到浏览器下载列表查看。';
  } catch {
   if (current())
    reportPreviewStatus.textContent = '浏览器未能保存 PNG。请关闭其他页面后重试，或用桌面浏览器导出。';
  } finally {
   if (current()) reportPreviewSave.disabled = false;
  }
 };
 async function rerenderForPrivacy() {
  if (!annualPreview || !reportPreviewDialog.open || !previewRender) return;
  ++reportPreviewRequest;
  preparedReport = null;
  preparedSlides = [];
  resetShare();
  reportPreviewSave.disabled = true;
  reportPreviewStatus.textContent = '正在重新生成预览…';
  reportPreviewImage.setAttribute('aria-busy', 'true');
  reportPreviewImage.replaceChildren();
  reportPreviewImage.hidden = false;
  await previewRender();
 }
 for (const input of [hidePartners, hidePlaces])
  if (input) input.addEventListener?.('change', () => void rerenderForPrivacy());
 if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('resize', () => {
   if (!annualPreview || !reportPreviewDialog.open) return;
   clearTimeout(resizeTimer);
   resizeTimer = setTimeout(() => {
    if (!annualPreview || !reportPreviewDialog.open || !previewRender) return;
    if (canShowGrid() !== gridMode) void previewRender();
   }, 120);
  });
 }
 function refreshAnnualPreview(changedLayout) {
  if (!annualPreview || !reportPreviewDialog.open || !previewRender) return;
  if (changedLayout === 'national' && hidePlaces?.checked) return;
  // Reuse the selected slide and invalidate pending encodes before painting new data.
  const focused = document.activeElement;
  const slide = focused?.dataset?.slide;
  const scroll = reportPreviewImage.scrollTop;
  const pending = previewRender(changedLayout);
  const request = reportPreviewRequest;
  void pending.then(() => {
   if (!reportPreviewDialog.open || request !== reportPreviewRequest) return;
   reportPreviewImage.scrollTop = scroll;
   if (document.activeElement !== document.body) return;
   const target = slide != null ? reportPreviewImage.querySelector('[data-slide="' + slide + '"]') : focused;
   target?.focus({ preventScroll: true });
  });
 }
 return { openReportPreview, prepareReportPreview, refreshAnnualPreview };
}
