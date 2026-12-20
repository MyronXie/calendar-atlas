import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {cityKey,drawAnnualImage,drawAnnualMap,drawShanghaiMap,mapAttribution,layoutMapLabels,shanghaiDistricts,shanghaiMapPlaces,shanghaiMetroLayers} from '../lib/annual-review.js';
import {containsPoint,gcjToWgs} from '../lib/geo.js';
import {palettes} from '../lib/appearance.js';
import {createMapGeometry} from '../ui/map-geometry.js';

const rings=[[[0,0],[6,0],[6,6],[0,6],[0,0]],[[2,2],[2,4],[4,4],[4,2],[2,2]]];
const polygon={geometry:{type:'Polygon',coordinates:rings}};
const geometry=createMapGeometry({getChina:()=>null,getCityBoundaries:()=>null});
const anchor=geometry.labelPoint(polygon);
assert.ok(containsPoint([rings],anchor[1],anchor[0]),'label belongs to the polygon, outside its hole');
assert.equal(geometry.labelPoint(polygon),anchor,'label point is cached by feature');


const markerObstacle = {left:66,right:94,top:34,bottom:66};
const closeLabels = layoutMapLabels([
 {name:'preferred',x:64,y:50,w:30,h:16,candidates:[[82,50],[37,50]]},
 {name:'lower priority',x:64,y:50,w:30,h:16,candidates:[[37,50]]},
],{x:0,y:0,width:150,height:100},{obstacles:[markerObstacle]});
assert.deepEqual(closeLabels.map(label=>[label.name,label.x]),[['preferred',37]]);

const {feature}=await import('../vendor/topojson-client.mjs');
const loadMap = async name => {
 const file=name==='city-boundaries'?'city-boundaries.topo.json':name==='china'?'china.topo.json':name+'.json';
 const data=JSON.parse(await readFile(new URL('../data/' + file,import.meta.url),'utf8'));
 return data.type==='Topology'?feature(data,data.objects.boundaries||data.objects.china):data;
};
const [provinces,boundaries,landmarks] = await Promise.all(['china','city-boundaries','shanghai-landmarks'].map(loadMap));
assert.ok(containsPoint(landmarks.waterAreas,121.43344,31.25018),'苏州河内的已知点');
assert.ok(!containsPoint(landmarks.waterAreas,121.43344,31.25118),'苏州河旁的陆地点');
const sharedMetro=shanghaiMetroLayers(landmarks).filter(f=>f.shared);
assert.deepEqual(sharedMetro.map(f=>[f.color,f.dashArray]),[['#FFD100',undefined],['#5F259F',[6,6]]]);
assert.deepEqual(sharedMetro[0].lines,sharedMetro[1].lines);
assert.equal(sharedMetro[0].lines.length,1);
const airportLine=landmarks.metro.find(line=>line.ref==='市域机场线');
assert.equal(airportLine.name,'机场联络线');
assert.equal(airportLine.lines.length,1);
assert.ok(airportLine.lines.some(line=>line.some(([lon,lat])=>lon<121.33&&lat>31.19)));
assert.ok(airportLine.lines.some(line=>line.some(([lon])=>lon>121.79)));
const jinshan=shanghaiMetroLayers(landmarks).filter(line=>line.name==='金山铁路');
assert.deepEqual(jinshan.map(line=>[line.color,line.dashArray]),[['#fff',undefined],['#252525',[6,6]]]);
assert.equal(jinshan[0].lines.length,1);
assert.equal(new Set(landmarks.stations.map(station=>station.name)).size,landmarks.stations.length);
assert.deepEqual(landmarks.stations.find(station=>station.name==='上海南站').platforms.map(p=>p.ref),['1','3','15','金山铁路']);
assert.equal(landmarks.stations.filter(station=>station.platforms.some(p=>p.ref==='金山铁路')).length,9);
for(const [name,crossing] of [['南浦大桥','bridge'],['杨浦大桥','bridge'],['军工路隧道','tunnel'],['上中路隧道','tunnel']]){
  const feature=landmarks.features.find(f=>f.name===name);
  assert.equal(feature?.crossing,crossing,name);
  assert.ok(feature.lines.some(line=>line.slice(1).some(([lon,lat],i)=>{
    const [prevLon,prevLat]=line[i];
    return containsPoint(landmarks.waterAreas,(lon+prevLon)/2,(lat+prevLat)/2);
  })),name+' crosses mapped water');
}
const palette = palettes.green;

function recordingCanvas() {
  const canvas = {images:[],texts:[],rects:[],strokes:[],widths:[],fills:[],pathCount:0,getContext:()=>ctx};
  const ctx = {
    beginPath(){}, moveTo(){canvas.pathCount++;}, lineTo(){}, closePath(){}, fill(){canvas.fills.push(this.fillStyle);},
    stroke(){canvas.strokes.push(this.strokeStyle);canvas.widths.push(this.lineWidth);}, strokeText(){},
    strokeRect(){}, arc(){}, rect(){}, setLineDash(){}, clip(){}, save(){}, restore(){},
    fillRect(x,y,width,height){canvas.rects.push({color:this.fillStyle,x,y,width,height});},
    measureText(text){return {width:String(text).length * 12};},
    fillText(text,x,y){canvas.texts.push({text,x,y,font:this.font});},
    drawImage(image,x,y,width,height){canvas.images.push({image,x,y,width,height});},
  };
  return canvas;
}

const nationalMap = recordingCanvas();
const cityNames=['上海市','北京市','天津市'];
drawAnnualMap(nationalMap,provinces,boundaries,{
  provinces:new Set([...cityNames,'湖北省','云南省']),
  cities:new Set([...cityNames.map(name=>cityKey(name,name)),cityKey('湖北省','神农架林区'),cityKey('云南省','西双版纳傣族自治州')]),
  cityPoints:new Map()
},palette);
const nationalNames=nationalMap.texts.map(({text})=>text);
for(const name of ['北京','天津','上海','神农架','西双版纳'])assert.ok(nationalNames.includes(name),name);
assert.ok(!nationalNames.some(name=>/市$|林区$|自治州$/.test(name)));
const nationalWithoutSouthChinaSea=recordingCanvas();
drawAnnualMap(nationalWithoutSouthChinaSea,provinces,boundaries,{
  provinces:new Set([...cityNames,'湖北省','云南省']),
  cities:new Set([...cityNames.map(name=>cityKey(name,name)),cityKey('湖北省','神农架林区'),cityKey('云南省','西双版纳傣族自治州')]),
  cityPoints:new Map()
},palette,false);
assert.ok(nationalWithoutSouthChinaSea.pathCount<nationalMap.pathCount);
const seaVisits={provinces:new Set(),cities:new Set(),cityPoints:new Map([
  ['海南省|西沙',{lon:112.34,lat:16.83}],['广东省|东沙',{lon:116.72,lat:20.7}],
  ['海南省|海口',{lon:110.3,lat:20.01}]
])};
const seaOn=recordingCanvas(),seaOff=recordingCanvas();
drawAnnualMap(seaOn,provinces,boundaries,seaVisits,palette,true);
drawAnnualMap(seaOff,provinces,boundaries,seaVisits,palette,false);
assert.deepEqual(seaOn.texts.map(t=>t.text),['西沙','东沙','海口']);
assert.deepEqual(seaOff.texts.map(t=>t.text),['海口']);
const visits={provinces:new Set(['上海市']),cities:new Set([cityKey('上海市','上海市')]),cityPoints:new Map()};
const crop=recordingCanvas(),full=recordingCanvas();
drawAnnualMap(full,provinces,boundaries,visits,palette,true,false);
drawAnnualMap(crop,provinces,boundaries,visits,palette,true,true);
assert.deepEqual(crop.texts.map(t=>t.text),['上海']);
assert.equal(crop.pathCount,full.pathCount);
assert.ok(crop.fills.includes(palette.soft));
assert.notDeepEqual(crop.texts,full.texts);
const emptyCrop=recordingCanvas(),emptyFull=recordingCanvas();
const emptyVisits={provinces:new Set(),cities:new Set(),cityPoints:new Map()};
drawAnnualMap(emptyCrop,provinces,boundaries,emptyVisits,palette,true,true);
drawAnnualMap(emptyFull,provinces,boundaries,emptyVisits,palette,true,false);
assert.equal(emptyCrop.pathCount,emptyFull.pathCount);
const shanghaiMap = recordingCanvas();
const chongming=shanghaiDistricts(boundaries).find(f=>f.properties.adcode===310151);
const [lon,lat]=chongming.properties.center;
const [wgsLat,wgsLon]=gcjToWgs(lat,lon);
const places = [
  {name:'中心点位',lon:121.475,lat:31.229},
  {name:'外围点位',lon:121.210,lat:31.389},
  {name:'崇明点位',lon:wgsLon,lat:wgsLat},
  {name:'环外点位',lon:121.375,lat:31.229},
];
const dots = drawShanghaiMap(shanghaiMap,boundaries,landmarks,places);
assert.equal(dots.filter(p=>p.name==='中心点位').length,2);
assert.equal(dots.filter(p=>p.name==='外围点位').length,1);
assert.ok(dots.every(({x,y})=>x>0&&x<shanghaiMap.width&&y>0&&y<shanghaiMap.height));
const clusteredShanghai=recordingCanvas();
const clusters=drawShanghaiMap(clusteredShanghai,boundaries,landmarks,[
 ...places,{name:'附近点位',lon:121.4752,lat:31.2292},
],{aggregate:true});
assert.equal(clusters.filter(marker=>marker.names?.includes('中心点位')&&marker.names.includes('附近点位')).length,2);
assert.ok(clusters.some(marker=>marker.name==='外围点位'));
assert.ok(clusteredShanghai.texts.some(({text})=>text==='2'));
const stackedShanghai=recordingCanvas();
const stackedDots=drawShanghaiMap(stackedShanghai,boundaries,landmarks,places,{stacked:true});
assert.ok(stackedShanghai.height>stackedShanghai.width);
const stackedCenter=stackedDots.filter(p=>p.name==='中心点位');
assert.equal(stackedCenter.length,2);
assert.ok(stackedCenter[0].y<stackedShanghai.height/2&&stackedCenter[1].y>stackedShanghai.height/2);
assert.ok(stackedShanghai.texts.some(({font})=>font.includes('23px')));
assert.ok(shanghaiMap.rects.some(r=>r.color===palette.canvas));
assert.ok(shanghaiMap.fills.includes(palette.soft));
assert.ok(shanghaiMap.fills.includes('#a7bdcc'));
const shanghaiNames=shanghaiMap.texts.map(({text})=>text);
for(const name of ['崇明','静安','浦东'])assert.ok(shanghaiNames.includes(name),name);
for(const hidden of ['全市','中心城区','黄浦江','苏州河','南北高架','延安高架','世纪大道'])assert.ok(!shanghaiNames.includes(hidden),hidden);
assert.ok(!shanghaiNames.some(name=>name.endsWith('区')&&name!=='中心城区'));
assert.ok(shanghaiMap.strokes.includes('#a1a1a1'));
assert.equal(landmarks.metro.length,22);
for(const {color,lines,sharedLines} of landmarks.metro){
  assert.match(color,/^#[0-9a-f]{6}$/i);
  assert.ok(lines.length||sharedLines.length);
  assert.ok(shanghaiMap.strokes.includes(color),color);
}
assert.ok(shanghaiMap.fills.includes(palette.accent));
assert.ok(shanghaiMap.strokes.some((color,i)=>color===landmarks.metro[0].color&&shanghaiMap.widths[i]===2));
const mainlandPlaces=shanghaiMapPlaces(boundaries,places,false);
assert.ok(!mainlandPlaces.some(p=>p.name==='崇明点位'));
const shanghaiWithoutChongming=recordingCanvas();
drawShanghaiMap(shanghaiWithoutChongming,boundaries,landmarks,mainlandPlaces,{includeChongming:false});
assert.ok(!shanghaiWithoutChongming.texts.some(t=>t.text==='崇明'));
const shanghaiInnerRing=recordingCanvas();
const innerDots=drawShanghaiMap(shanghaiInnerRing,boundaries,landmarks,places,{
  innerRing:true,topPlaces:new Set(['中心点位']),palette:palettes.purple,
});
assert.equal(dots.filter(p=>p.name==='环外点位').length,2);
assert.equal(innerDots.filter(p=>p.name==='环外点位').length,1);
assert.equal(innerDots.filter(p=>p.name==='中心点位').length,2);
assert.ok(shanghaiInnerRing.fills.includes(palettes.purple.highlight));
assert.ok(shanghaiInnerRing.fills.includes(palettes.purple.accent));
assert.ok(!shanghaiInnerRing.texts.some(t=>t.text==='中心点位'));
const clusteredDots=drawShanghaiMap(recordingCanvas(),boundaries,landmarks,[
  ...places,...['附近甲','附近乙'].map(name=>({...places.find(p=>p.name==='中心点位'),name})),
],{aggregate:true,topPlaces:new Set(['中心点位'])});
assert.equal(clusteredDots.filter(p=>p.name==='中心点位').length,2);
assert.ok(clusteredDots.some(p=>p.names?.includes('附近甲')&&p.names.includes('附近乙')));
assert.ok(!clusteredDots.some(p=>p.names?.includes('中心点位')));

const poster = recordingCanvas();
const report = {
  heading:'跨年统计', dates:'2025年12月1日 – 2026年2月1日',
  coverage:'1 个省份 · 1 个城市', shanghaiCoverage:'已标注2个地点',monthTitle:'月度分布（按月份汇总）',
  months:[2,...Array(11).fill(0)],
  stats:[['事件',2],['记录天数',2],['到访地点',2],['同伴',1]],
  top:[['中心点位',1],['外围点位',1]],
  highlight:true,
};
drawAnnualImage(poster,report,nationalMap,shanghaiMap,palette);
assert.deepEqual(poster.images.map(entry=>entry.image),[nationalMap,shanghaiMap]);
const stats = poster.rects.filter(r=>r.color===palette.soft&&r.height===80);
assert.equal(stats.length,4);
assert.equal(new Set(stats.map(r=>r.y)).size,1);
const nationalHeading=poster.texts.find(t=>t.text==='全国足迹：');
const coverage=poster.texts.find(t=>t.y===nationalHeading.y&&t.text==='1');
const legend=poster.texts.find(t=>t.text==='到访城市');
assert.ok(nationalHeading.x<coverage.x);
assert.equal(legend,undefined);
assert.match(coverage.font,/^700 /);
assert.ok(poster.texts.some(t=>t.text===report.dates));
const shanghaiHeading=poster.texts.find(t=>t.text==='上海足迹：');
const shanghaiCount=poster.texts.find(t=>t.y===shanghaiHeading.y&&t.text==='2');
const credit=poster.texts.find(t=>t.text===mapAttribution);
assert.ok(shanghaiHeading.x<shanghaiCount.x&&shanghaiCount.x<credit.x);
assert.equal(shanghaiHeading.y,shanghaiCount.y);
assert.ok(credit.y>shanghaiHeading.y);
assert.match(shanghaiCount.font,/^700 /);
assert.ok(poster.fills.includes(palette.highlight));
const chart=poster.texts.find(t=>t.text===report.monthTitle), top=poster.texts.find(t=>t.text==='常去地点 Top 5');
assert.equal(chart.y,top.y);
assert.ok(chart.x<top.x);
assert.match(poster.texts.find(t=>t.text==='中心点位').font,/^600 /);
for (const removed of ['常同行同伴','地点类型','国家/地区','最长连续天数','周末事件','指定事件范围总结','到访地点/新地点','地铁费用（元）','(-1)','(1)']) {
  assert.ok(!poster.texts.some(t=>t.text===removed));
}
assert.ok(poster.texts.every(t=>t.y<poster.height-20),'The final ranking rows must fit in the exported image');

// A numeric parenthetical addendum must not leak into the shared image over the
// four primary numbers (the review keeps those details in the live UI only).
const posterWithAddenda = recordingCanvas();
drawAnnualImage(posterWithAddenda,{
 ...report,
 stats:[['事件',5,'(+3)','较上年事件数变化'],['记录天数',4],['到访地点',3,'(2)','新到访地点'],['同伴',2]],
},nationalMap,shanghaiMap,palette);
assert.equal(posterWithAddenda.rects.filter(r=>r.color===palette.soft&&r.height===80).length,4);
for(const addendum of ['(+3)','(2)','较上年事件数变化','新到访地点']){
 assert.ok(!posterWithAddenda.texts.some(t=>t.text===addendum),addendum);
}
assert.ok(['5','4','3','2'].every(value=>posterWithAddenda.texts.some(t=>t.text===value)));

// ---------- Aggregation: same-period vs whole-year deltas (synthetic data) ----------
const {createAnnualData}=await import('../ui/annual-data.js');
const day=(year,month,date)=>new Date(year,month-1,date);
const mkEvent=(year,month,date,places=[],partners=[])=>({
 start:day(year,month,date),end:day(year,month,date+1),places,partners,title:'合成事件',
});
function annualHarness(events,{yearMin,yearMax,now,split=false,merge=false}){
 const flags={'split-trip-days':split,'merge-same-day':merge};
 const $=id=>({checked:Boolean(flags[id]),value:''});
 return createAnnualData({
  $,
  ensureTimelineYears(){},
  ensureTimeline(){},
  expand(){throw new Error('unexpected expand outside timeline range');},
  applyRules(list){return {events:list};},
  getSource(){return [];},
  getTimelineEvents(){return events;},
  getYearBounds(){return {yearMin,yearMax};},
  getRules(){return {};},
  getChina(){return null;},
  getCityBoundaries(){return null;},
  getBaseCoords(){return new Map();},
  pos(){return null;},
  getAvailableYears(){return [];},
  activityStats(evs,rows,places){
   return [
    ['事件',evs.length],
    ['天数',new Set(rows.map(row=>row.day)).size],
    ['地点',places.size],
    ['同伴',new Set(rows.flatMap(row=>row.event.partners)).size],
   ];
  },
  getNow:()=>now,
 });
}

// Unfinished current year without future events: compare with the previous
// year's same cutoff, not with the whole previous year.
{
 const now=day(2025,6,15);
 const events=[
  mkEvent(2023,5,1,['甲']),
  mkEvent(2024,1,10,['甲']),
  mkEvent(2024,3,5,['甲']),
  mkEvent(2024,12,20,['甲']), // after the same-period cutoff, must be ignored
  mkEvent(2025,1,10,['甲']),
  mkEvent(2025,3,5,['甲']),
  mkEvent(2025,6,1,['甲']),
  mkEvent(2025,6,15,['甲']), // today still counts, it is not a future event
 ];
 const data=annualHarness(events,{yearMin:2023,yearMax:2025,now});
 const period=data.reviewPeriod('2025-01-01','2025-12-31',false);
 const report=data.annualStats(period,false);
 assert.equal(report.stats.find(([label])=>label==='事件')[1],4,'current-year events are not truncated');
 assert.equal(report.deltaBasis,'same-period');
 assert.equal(report.delta,2,'4 this year vs 2 before the same cutoff last year');
}

// A finished year still compares with the whole previous year.
{
 const now=day(2025,6,15);
 const events=[
  mkEvent(2022,5,1,['甲']),
  mkEvent(2023,1,1,['甲']),
  mkEvent(2023,6,1,['甲']),
  mkEvent(2024,1,1,['甲']),
  mkEvent(2024,6,1,['甲']),
  mkEvent(2024,12,20,['甲']),
 ];
 const data=annualHarness(events,{yearMin:2022,yearMax:2025,now});
 const report=data.annualStats(data.reviewPeriod('2024-01-01','2024-12-31',false),false);
 assert.equal(report.stats.find(([label])=>label==='事件')[1],3);
 assert.equal(report.deltaBasis,'year');
 assert.equal(report.delta,1,'3 whole-year events vs 2 the year before');
}

// A current year with a scheduled future event is not compared at all, so it can
// never be mixed with future data.
{
 const now=day(2025,6,15);
 const events=[
  mkEvent(2023,5,1,['甲']),
  mkEvent(2024,1,10,['甲']),
  mkEvent(2025,1,10,['乙']), // a genuinely new place
  mkEvent(2025,7,1,['乙']), // future
 ];
 const data=annualHarness(events,{yearMin:2023,yearMax:2025,now});
 const report=data.annualStats(data.reviewPeriod('2025-01-01','2025-12-31',false),false);
 assert.equal(report.delta,null);
 assert.equal(report.deltaBasis,null);
 assert.equal(report.newPlaces.length,1,'new places are still reported');
}

// Cross-year custom periods never compare with another period.
{
 const now=day(2025,6,15);
 const events=[mkEvent(2024,6,1,['甲']),mkEvent(2024,12,1,['乙'])];
 const data=annualHarness(events,{yearMin:2024,yearMax:2025,now});
 const report=data.annualStats(data.reviewPeriod('2024-06-01','2024-08-01',true),false);
 assert.equal(report.delta,null);
 assert.equal(report.deltaBasis,null);
 assert.deepEqual(report.newPlaces,[]);
}

// Insufficient history (data only starts after the previous year begins) hides
// the comparison instead of reporting a misleading jump.
{
 const now=day(2025,6,15);
 const events=[
  mkEvent(2024,2,1,['甲']), // earliest data is already inside the previous year
  mkEvent(2025,1,10,['甲']),
 ];
 const data=annualHarness(events,{yearMin:2024,yearMax:2025,now});
 const report=data.annualStats(data.reviewPeriod('2025-01-01','2025-12-31',false),false);
 assert.equal(report.delta,null);
 assert.equal(report.deltaBasis,null);
}

// Split-by-day: a cross-year trip is counted once from its valid in-range rows,
// anchored to its first valid month, while a cross-boundary non-trip is ignored.
const crossYearTrip={
 title:'跨年之旅',start:day(2025,12,31),end:day(2026,1,3),
 places:['丙地','甲地','乙地'],partners:['同伴'],
 note:'【12/31】\nPlace：丙地\n【1/1】\nPlace：甲地\n【1/2】\nPlace：乙地',
};
const crossYearStray={
 title:'跨界普通事件',start:day(2025,12,31),end:day(2026,1,3),places:['辛地'],partners:['路人'],
};
{
 const now=day(2026,6,15);
 const data=annualHarness([crossYearTrip,crossYearStray],{yearMin:2025,yearMax:2026,now,split:true});
 const report=data.annualStats(data.reviewPeriod('2026-01-01','2026-12-31',false),false);
 assert.equal(
  report.stats.find(([label])=>label==='事件')[1],
  1,
  'the cross-year trip counts as one event and the non-trip is ignored',
 );
 assert.deepEqual(report.details.categories,[['旅行',1]],'the cross-in trip still ranks under its category');
 assert.deepEqual(report.months.slice(0,3),[1,0,0],'the cross-in event is anchored to January');
 assert.equal(report.stats.find(([label])=>label==='天数')[1],2,'only the two January days count');
 assert.equal(report.stats.find(([label])=>label==='地点')[1],2,'the two January places count');
 assert.equal(report.stats.find(([label])=>label==='同伴')[1],1);
 const custom=data.annualStats(data.reviewPeriod('2026-01-01','2026-03-31',true),false);
 assert.equal(custom.stats.find(([label])=>label==='事件')[1],1,'custom ranges use the same口径');
 assert.deepEqual(custom.months.slice(0,3),[1,0,0]);
 // Without splitting, the trip follows its start date and belongs to 2025.
 const off=annualHarness([crossYearTrip,crossYearStray],{yearMin:2025,yearMax:2026,now,split:false});
 const offReport=off.annualStats(off.reviewPeriod('2026-01-01','2026-12-31',false),false);
 assert.equal(offReport.stats.find(([label])=>label==='事件')[1],0,'without splitting the trip is filed under its start year');
}

// Year-over-year uses the same rows-based口径, so a trip crossing into the
// previous year is counted once there too.
{
 const now=day(2027,6,15);
 const previousTrip={
  title:'跨年之旅',start:day(2024,12,31),end:day(2025,1,3),places:['戊地'],partners:['同伴'],note:'',
 };
 const currentTrip={
  title:'跨年之旅',start:day(2025,12,31),end:day(2026,1,3),places:['己地'],partners:['同伴'],note:'',
 };
 const data=annualHarness([previousTrip,currentTrip],{yearMin:2024,yearMax:2026,now,split:true});
 const report=data.annualStats(data.reviewPeriod('2026-01-01','2026-12-31',false),false);
 assert.equal(report.stats.find(([label])=>label==='事件')[1],1);
 assert.equal(report.deltaBasis,'year');
 assert.equal(report.delta,-1,'the previous year counts its own cross-in trip with the same口径');
}

// New-place first dates are derived from the same occurrence rows, so the
// dialog does not need a second scan, and the counts stay unchanged.
{
 const now=day(2025,6,15);
 const events=[
  mkEvent(2023,5,1,['甲']),
  mkEvent(2024,1,10,['甲']),
  mkEvent(2025,2,1,['丙']),
  mkEvent(2025,3,5,['乙']),
  mkEvent(2025,6,1,['甲']),
 ];
 const data=annualHarness(events,{yearMin:2023,yearMax:2025,now});
 const report=data.annualStats(data.reviewPeriod('2025-01-01','2025-12-31',false),false);
 assert.deepEqual(new Set(report.newPlaces),new Set(['乙','丙']));
 assert.equal(report.newPlaceFirst.get('丙'),Date.UTC(2025,1,1));
 assert.equal(report.newPlaceFirst.get('乙'),Date.UTC(2025,2,5));
 assert.ok(!report.newPlaceFirst.has('甲'),'existing place is not a new-place entry');
}

// ---------- Structured breakdown behind the inline summary (synthetic data) ----------
const withNote=(event,note)=>({...event,note});
{
 const now=day(2025,12,31);
 const events=[
  mkEvent(2025,1,5,['甲','乙'],['小赵']),
  withNote(mkEvent(2025,1,20,['甲'],['小赵']),'活动：桌游'),
  withNote(mkEvent(2025,2,2,['丙'],['小钱']),'活动：桌游'),
  withNote(mkEvent(2025,2,3,['甲'],['小赵','小钱']),'活动：看电影'),
 ];
 const data=annualHarness(events,{yearMin:2024,yearMax:2025,now});
 const report=data.annualStats(data.reviewPeriod('2025-01-01','2025-12-31',false),false);
 assert.deepEqual(report.details.categories,[['桌游',2],['电影',1]],'categories count events and reuse the activity classifier');
 assert.equal(report.details.days.total,4,'active days are deduplicated across the period');
 assert.deepEqual(report.details.days.months.slice(0,3),[2,2,0],'active days are grouped by calendar month');
 assert.equal(report.details.places.top[0][0],'甲');
 assert.equal(report.details.places.top[0][1],3);
 assert.equal(report.details.places.newCount,3,'every place first recorded this year is new');
 assert.deepEqual(report.details.places.newSamples.map(({name})=>name),['丙','甲','乙'],'new-place samples are newest first');
 assert.equal(report.details.places.newSamples[0].first,Date.UTC(2025,1,2));
 assert.deepEqual(report.details.partners,[['小赵',3],['小钱',2]],'partners are tallied per occurrence row');
 assert.doesNotThrow(()=>JSON.stringify(report.details),'the structured summary is JSON serialisable for a future PNG');
}

// Custom periods keep the same breakdown but never compare or list new places.
{
 const now=day(2025,12,31);
 const events=[mkEvent(2025,1,5,['甲'],['小赵']),mkEvent(2025,3,8,['乙'],['小钱'])];
 const data=annualHarness(events,{yearMin:2024,yearMax:2025,now});
 const report=data.annualStats(data.reviewPeriod('2025-01-01','2025-03-31',true),false);
 assert.equal(report.details.places.newCount,0);
 assert.deepEqual(report.details.places.newSamples,[]);
 assert.equal(report.details.days.total,2);
 assert.deepEqual(report.details.days.months.slice(0,4),[1,0,1,0],'custom ranges map rows to calendar months');
 assert.deepEqual(report.details.partners,[['小赵',1],['小钱',1]]);
}

// An empty period still exposes the same shape so the UI can render empty states.
{
 const data=annualHarness([],{yearMin:2024,yearMax:2025,now:day(2025,1,1)});
 const report=data.annualStats(data.reviewPeriod('2025-01-01','2025-12-31',false),false);
 assert.deepEqual(report.details.categories,[]);
 assert.equal(report.details.days.total,0);
 assert.deepEqual(report.details.places.top,[]);
 assert.equal(report.details.places.newCount,0);
 assert.deepEqual(report.details.places.newSamples,[]);
 assert.deepEqual(report.details.partners,[]);
}
