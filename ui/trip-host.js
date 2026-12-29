// Trip/annual overlay history host: keeps temporary mobile history entries in
// sync with the trip and review dialogs, and closes the topmost child dialog
// before the overlay itself when the browser back button is pressed.
export function createTripHost({
 $,
 history = globalThis.history,
 isMobile = () => false,
 getOpenOrder = () => [],
 hasAnnualDrilldown = () => false,
 annualDrilldownBack = () => {},
}) {
 let annualHistoryPushed = false;
 let tripHistoryPushed = false;
 let overlayHistoryClosing = null;
 let overlayHistorySwitching = false;
 let tripReturnSource = null;
 const historyBase = () => (history.state && typeof history.state === 'object' ? { ...history.state } : {});

 function setTripReturnSource(source) {
  tripReturnSource = source;
 }
 function clearTripReturnSource() {
  tripReturnSource = null;
 }
 function pushAnnualHistory() {
  if (annualHistoryPushed || !isMobile()) return;
  ensureAnnualHistory();
 }
 function ensureAnnualHistory() {
  if (!isMobile()) return;
  if (history.state?.atlasAnnual) {
   annualHistoryPushed = true;
   return;
  }
  if (history.state?.atlasTrip) {
   const rest = { ...history.state };
   delete rest.atlasTrip;
   delete rest.atlasTripSource;
   delete rest.atlasTripPane;
   history.replaceState({ ...rest, atlasAnnual: true }, '');
   tripHistoryPushed = false;
   annualHistoryPushed = true;
   return;
  }
  history.pushState({ ...historyBase(), atlasAnnual: true }, '');
  annualHistoryPushed = true;
 }
 function ensureTripHistory() {
  if (!isMobile()) return;
  if (history.state?.atlasTrip) {
   tripHistoryPushed = true;
   return;
  }
  const source = tripReturnSource?.type || 'page';
  const pane = tripReturnSource?.pane || document.body.dataset.mobilePane || 'home';
  if (history.state?.atlasAnnual) {
   const rest = { ...history.state };
   delete rest.atlasAnnual;
   history.replaceState({ ...rest, atlasTrip: true, atlasTripSource: source, atlasTripPane: pane }, '');
   annualHistoryPushed = false;
   tripHistoryPushed = true;
   return;
  }
  history.pushState({ ...historyBase(), atlasTrip: true, atlasTripSource: source, atlasTripPane: pane }, '');
  tripHistoryPushed = true;
 }
 function syncAnnualHistoryOnClose() {
  if (overlayHistorySwitching || !annualHistoryPushed) return;
  annualHistoryPushed = false;
  if (history.state?.atlasAnnual) {
   overlayHistoryClosing = 'annual';
   history.back();
  }
 }
 function syncTripHistoryOnClose() {
  if (overlayHistorySwitching || !tripHistoryPushed) return;
  tripHistoryPushed = false;
  if (history.state?.atlasTrip) {
   overlayHistoryClosing = 'trip';
   history.back();
  }
 }
 function closeTripChildDialog() {
  const openOrder = getOpenOrder();
  const parent = openOrder.indexOf($('trip-dialog'));
  if (parent >= 0) {
   for (let i = openOrder.length - 1; i > parent; i--) {
    const dialog = openOrder[i];
    if (!dialog.open || !dialog.isConnected) continue;
    dialog.close();
    return true;
   }
  }
  for (const id of [
   'report-preview-dialog',
   'event-detail-dialog',
   'partner-detail-dialog',
   'place-detail-dialog',
   'editor',
  ]) {
   const dialog = $(id);
   if (dialog?.open) {
    dialog.close();
    return true;
   }
  }
  return false;
 }
 function closeAnnualChildDialog() {
  const openOrder = getOpenOrder();
  const parent = openOrder.indexOf($('annual-review'));
  if (parent < 0) return false;
  for (let i = openOrder.length - 1; i > parent; i--) {
   const dialog = openOrder[i];
   if (!dialog.open || !dialog.isConnected) continue;
   dialog.close();
   return true;
  }
  return false;
 }
 function withoutHistorySync(apply) {
  overlayHistorySwitching = true;
  try {
   apply();
  } finally {
   overlayHistorySwitching = false;
  }
 }
 function handlePopState() {
  if (overlayHistoryClosing) {
   overlayHistoryClosing = null;
   if ($('trip-dialog').open) {
    if (!history.state?.atlasTrip) {
     tripHistoryPushed = false;
     ensureTripHistory();
    }
   } else if ($('annual-review').open) {
    if (!history.state?.atlasAnnual) {
     annualHistoryPushed = false;
     ensureAnnualHistory();
    }
   }
   return;
  }
  const trip = $('trip-dialog');
  if (trip?.open) {
   if (!tripHistoryPushed) {
    if (history.state?.atlasTrip) tripHistoryPushed = true;
    else return;
   }
   if (history.state?.atlasTrip) return;
   const hadChild = closeTripChildDialog();
   if (hadChild) {
    tripHistoryPushed = false;
    ensureTripHistory();
    return;
   }
   tripHistoryPushed = false;
   trip.close();
   return;
  }
  const overlay = $('annual-review');
  if (!overlay?.open) {
   annualHistoryPushed = false;
   return;
  }
  if (!annualHistoryPushed) return;
  if (history.state?.atlasAnnual) return;
  let handled = closeAnnualChildDialog();
  if (!handled && hasAnnualDrilldown()) {
   annualDrilldownBack();
   handled = true;
  }
  if (handled) {
   ensureAnnualHistory();
   return;
  }
  annualHistoryPushed = false;
  overlay.close();
 }

 return {
  pushAnnualHistory,
  ensureAnnualHistory,
  ensureTripHistory,
  syncAnnualHistoryOnClose,
  syncTripHistoryOnClose,
  closeTripChildDialog,
  closeAnnualChildDialog,
  handlePopState,
  withoutHistorySync,
  setTripReturnSource,
  clearTripReturnSource,
 };
}
