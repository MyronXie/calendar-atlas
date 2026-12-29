import test from 'node:test';
import assert from 'node:assert/strict';
import { createTripHost } from '../../ui/trip-host.js';

test('trip host pushes/rewrites history and closes child dialogs before the overlay', () => {
 const pushed = [];
 const replaced = [];
 let backCalls = 0;
 const history = {
  state: null,
  pushState(state) {
   this.state = state;
   pushed.push(state);
  },
  replaceState(state) {
   this.state = state;
   replaced.push(state);
  },
  back() {
   backCalls++;
  },
 };
 const makeDialog = (open = true) => ({
  open,
  close() {
   this.open = false;
  },
 });
 const els = {
  'trip-dialog': makeDialog(),
  'annual-review': makeDialog(false),
  'event-detail-dialog': makeDialog(),
 };
 const order = [els['event-detail-dialog'], els['trip-dialog']];
 const host = createTripHost({
  $: (id) => els[id] || null,
  history,
  isMobile: () => true,
  getOpenOrder: () => order,
 });
 host.setTripReturnSource({ type: 'place', pane: 'places' });
 host.ensureTripHistory();
 assert.equal(history.state.atlasTrip, true);
 assert.equal(history.state.atlasTripSource, 'place');
 assert.equal(history.state.atlasTripPane, 'places');
 host.ensureAnnualHistory();
 assert.equal(history.state.atlasAnnual, true);
 assert.equal(history.state.atlasTrip, undefined);
 host.setTripReturnSource({ type: 'page', pane: 'home' });
 host.ensureTripHistory();
 assert.equal(history.state.atlasTrip, true);
 assert.equal(history.state.atlasAnnual, undefined);
 host.withoutHistorySync(() => host.syncTripHistoryOnClose());
 assert.equal(backCalls, 0, 'switching overlays does not call history.back');

 history.state = null;
 host.handlePopState();
 assert.equal(els['event-detail-dialog'].open, false, 'back closes the child dialog first');
 assert.equal(els['trip-dialog'].open, true, 'trip remains open while in preview history');
 assert.equal(history.state.atlasTrip, true, 'history reservation is restored after child close');
 history.state = null;
 host.handlePopState();
 assert.equal(els['trip-dialog'].open, false, 'next back closes the trip dialog');
});
