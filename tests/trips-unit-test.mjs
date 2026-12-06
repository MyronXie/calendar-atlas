import assert from 'node:assert/strict';
import {createTrips} from '../ui/trips.js';

// Minimal DOM stubs: enough for module init and the "no trips" path (no Leaflet needed).
function makeElement(){
 return {
  innerHTML:'',textContent:'',hidden:false,disabled:false,value:'',open:false,dataset:{},attributes:{},
  setAttribute(k,v){this.attributes[k]=String(v);},
  removeAttribute(k){delete this.attributes[k];},
  querySelector(){return null;},
  querySelectorAll(){return [];},
  addEventListener(){},
  showModal(){this.open=true;},
  close(){this.open=false;},
  getBoundingClientRect(){return {left:0,top:0,right:0,bottom:0,width:0,height:0};},
 };
}
const els=new Map();
const $=id=>{if(!els.has(id))els.set(id,makeElement());return els.get(id);};
const noop=()=>{};

const trips=createTrips({
 $,E:v=>String(v??''),entityIcon:()=>'',basemapOptions:'',basemaps:{},store:{get:()=>null,set(){}},
 L:{},pos:()=>null,validCoord:()=>false,showMapHint:noop,isMapTouch:()=>false,stopVisitEvent:noop,
 createMapLayerMenu:()=>makeElement(),setupSlidingTabs:noop,ensureTimeline:noop,loadChina:async()=>{},
 eventKey:()=>'',rememberFootprintPosition:noop,restoreFootprintPosition:noop,
 openReportPreview:noop,prepareReportPreview:async()=>{},getPalette:()=>({}),getTimelineEvents:()=>[],getChina:()=>null,
});

await trips.openTrips();
assert.equal($('trip-dialog').open,true,'trip dialog opens');
assert.ok($('trip-status').textContent.includes('没有识别到'),'no-trip status');
assert.equal($('trip-locations').innerHTML,'','empty trip list');
assert.equal($('trip-share').hidden,true,'share hidden without event');

trips.renderTrip(undefined);
assert.equal($('trip-title').textContent,'旅游行程');
assert.ok($('trip-status').textContent.includes('没有识别到'),'no-trip message');

trips.clearTripExportMap();
assert.equal(trips.clearTripExportMap(),undefined);
console.log('Trip module empty-state: passed');
