import test from 'node:test';
import assert from 'node:assert/strict';
import {setupDom} from './setup.mjs';

const ids=['trip-prev','trip-next','trip-share','trip-share-people','trip-share-lines','trip-share-places','trip-share-map','trip-share-options',
 'report-preview-dialog','trips','trip-choice','trip-choice-title','trip-close','trip-dialog','trip-title','trip-summary','trip-day-tabs',
 'trip-day-nav','trip-locations','trip-status','trip-map','trip-point-hint','trip-export-map'];
const html=ids.map(id=>'<div id="'+id+'"></div>').join('');
setupDom(html);

const dialog=document.getElementById('trip-dialog');
dialog.showModal=function(){this.open=true;};
dialog.close=function(){this.open=false;};
const window=globalThis.window;
const {createTrips}=await import('../../ui/trips.js');

const noop=()=>{};
const trips=createTrips({
 $:id=>document.getElementById(id),
 E:value=>String(value??''),
 entityIcon:()=>'',
 basemapOptions:'',basemaps:{},
 store:{get:()=>null,set(){}},
 L:{},pos:()=>null,validCoord:()=>false,
 showMapHint:noop,isMapTouch:()=>false,stopVisitEvent:noop,
 createMapLayerMenu:()=>document.createElement('div'),
 setupSlidingTabs:noop,ensureTimeline:noop,loadChina:async()=>{},
 eventKey:()=>'',rememberFootprintPosition:noop,restoreFootprintPosition:noop,
 openReportPreview:noop,prepareReportPreview:async()=>{},
 getPalette:()=>({}),getTimelineEvents:()=>[],getChina:()=>null,
});

test('trips dialog opens and renders the no-trip state',async()=>{
 await trips.openTrips();
 assert.equal(document.getElementById('trip-dialog').open,true,'dialog opens');
 assert.ok(document.getElementById('trip-status').textContent.includes('没有识别到'),'no-trip message');
 assert.equal(document.getElementById('trip-locations').innerHTML,'','empty list');
 assert.equal(document.getElementById('trip-share').hidden,true,'share hidden without event');

 for(const id of ['trip-prev','trip-next']) assert.equal(document.getElementById(id).disabled,true);
 trips.renderTrip(undefined);
 assert.equal(document.getElementById('trip-title').textContent,'旅游行程');
 assert.equal(trips.clearTripExportMap(),undefined);
});
