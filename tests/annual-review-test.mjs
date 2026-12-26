import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {cityKey,drawAnnualMap,drawNationalFootprintMap,drawShanghaiMap,mapAttribution,layoutMapLabels,shanghaiDistricts,shanghaiMapPlaces,shanghaiMetroLayers} from '../lib/annual-review.js';
import {formatVisitMonths,formatVisitDay,footprintEntryText,footprintIndexEntries,footprintIndexLayout,annualPalette,annualV3Palette,drawShanghaiLegend} from '../lib/map-shared.js';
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
 const canvas = {images:[],texts:[],rects:[],strokes:[],widths:[],alphas:[],fills:[],gradients:[],pathCount:0,getContext:()=>ctx};
  const ctx = {
    globalAlpha:1,
    scale(){},
    beginPath(){}, moveTo(){canvas.pathCount++;}, lineTo(){}, closePath(){}, fill(){canvas.fills.push(this.fillStyle);},
    stroke(){canvas.strokes.push(this.strokeStyle);canvas.widths.push(this.lineWidth);canvas.alphas.push(this.globalAlpha??1);}, strokeText(){},
    strokeRect(){}, arc(){}, rect(){}, setLineDash(){}, clip(){}, save(){}, restore(){},
  fillRect(x,y,width,height){canvas.rects.push({color:this.fillStyle,x,y,width,height});},
  createRadialGradient(){
   const gradient={stops:[],addColorStop(offset,color){this.stops.push([offset,color]);}};
   canvas.gradients.push(gradient);
   return gradient;
  },
    measureText(text){return {width:String(text).length * 12};},
    fillText(text,x,y){canvas.texts.push({text,x,y,font:this.font,color:this.fillStyle,align:this.textAlign});},
    drawImage(image,...args){
      if(args.length>=8){
        const [sx,sy,sw,sh,x,y,width,height]=args;
        canvas.images.push({image,sx,sy,sw,sh,x,y,width,height});
      }else{
        const [x,y,width,height]=args;
        canvas.images.push({image,x,y,width,height});
      }
    },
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

// ---------- month formatting and footprint index helpers ----------
assert.equal(formatVisitMonths([]), '');
assert.equal(formatVisitMonths([{year:2026,month:1},{year:2026,month:3},{year:2026,month:4},{year:2026,month:12}]), '1、3–4、12月');
assert.equal(formatVisitMonths([{year:2025,month:12},{year:2026,month:1},{year:2026,month:2},{year:2026,month:5}]), '2025.12–2026.2、2026.5');
assert.equal(formatVisitMonths([{year:2026,month:2},{year:2026,month:1},{year:2026,month:1}]), '1–2月');
assert.equal(formatVisitMonths([{year:2026,month:1},{year:2026,month:3}]), '1、3月','gaps are never filled as a range');
assert.equal(formatVisitMonths([{year:2026,month:1}],{includeYear:true}), '2026.1');
assert.equal(formatVisitMonths([{year:2026,month:13},{year:'x',month:1}]), '','invalid month entries are ignored');
assert.equal(formatVisitDay(Date.UTC(2026,0,3)), '1月3日');
assert.equal(formatVisitDay(Date.UTC(2025,11,20),{includeYear:true}), '2025.12.20');
assert.equal(formatVisitDay(null), '');
const crossEntries=footprintIndexEntries({
 start:new Date(2025,11,1),end:new Date(2026,1,28),custom:true,
 footprints:{
  overseas:[{country:'日本',name:'东京都',months:[{year:2025,month:12},{year:2026,month:1}],days:2,events:2,firstDay:Date.UTC(2025,11,20)}],
  unlocatedCities:[{name:'某地',months:[{year:2026,month:2}],days:1,events:1,firstDay:Date.UTC(2026,1,10)}],
 },
},{
 index:[
  {number:2,name:'杭州',months:[{year:2026,month:1}],days:2,events:2,firstDay:Date.UTC(2026,0,15)},
  {number:1,name:'上海',months:[{year:2026,month:1}],days:3,events:2,firstDay:Date.UTC(2026,0,5)},
 ],
});
assert.deepEqual(crossEntries.map(footprintEntryText),[
 '境外 · 日本·东京都 · 2025.12–2026.1 · 2 天',
 '上海 · 2026.1 · 3 天',
 '杭州 · 2026.1 · 2 天',
 '未定位 · 某地 · 2026.2 · 1 天',
]);
assert.deepEqual(crossEntries.map(entry=>entry.firstDayText),[
 '2025.12.20','2026.1.5','2026.1.15','2026.2.10',
],'time index sorts all entries by first visit date and keeps cross-year days');
const narrowLayout=footprintIndexLayout(crossEntries,{width:332,maxHeight:740});
assert.equal(narrowLayout.cols,1);
assert.equal(narrowLayout.twoLine,true);
assert.ok(narrowLayout.panelHeight<=740);

// ---------- Shanghai single-view, quiet base and high-resolution options ----------
const centerOnly=recordingCanvas();
const centerMarkers=drawShanghaiMap(centerOnly,boundaries,landmarks,places,{
 view:'center',showLabels:false,quietBase:true,pixelRatio:2,
});
assert.equal(centerOnly.width,1104);
assert.equal(centerOnly.height,1094);
assert.ok(centerMarkers.some(p=>p.name==='中心点位'));
assert.ok(centerMarkers.some(p=>p.name==='环外点位'));
assert.ok(!centerMarkers.some(p=>p.name==='外围点位'));
assert.equal(centerOnly.texts.length,0,'centre-only quiet map hides labels');
assert.ok(!centerOnly.strokes.includes('#a1a1a1'),'quiet base drops dark road strokes');
assert.ok(!centerOnly.strokes.includes('#f7f7f7'),'quiet base drops white road casings');
assert.ok(centerOnly.fills.includes('#d7e3ea'),'quiet base still paints water');
const insetMarkers=drawShanghaiMap(recordingCanvas(),boundaries,landmarks,[
 ...Array.from({length:7},(_,i)=>({...places[0],name:'合成'+i})),places[2],
],{view:'city',v3:true,showLabels:false});
assert.equal(insetMarkers.length,8,'locator preserves coincident points without aggregation');
assert.ok(insetMarkers.every(p=>p.radius===7 && p.name));
const inset = points => drawShanghaiMap(recordingCanvas(),boundaries,landmarks,points,{view:'city',v3:true,showLabels:false});
assert.deepEqual(inset([]),[]);
assert.deepEqual(inset([{name:'无效',lon:NaN,lat:0},{name:'占位',lon:0,lat:0}]),[]);
for (const p of inset([places[0],places[0]])) {
 assert.ok(Math.abs(p.x-276)<0.01 && Math.abs(p.y-273.5)<0.01);
}
assert.equal(inset([places[0]]).length,1);
assert.ok(insetMarkers.every(p=>p.x>=41 && p.x<=511 && p.y>=41 && p.y<=506));
const locatorCanvas=recordingCanvas();
const locatorPalette=annualV3Palette('shanghai');
const locatorMarkers=drawShanghaiMap(locatorCanvas,boundaries,landmarks,places,{
 view:'city',v3:true,showLabels:false,palette:locatorPalette,
});
assert.ok(locatorMarkers.length>0,'locator draws its valid points');
assert.equal(locatorCanvas.gradients.length,locatorMarkers.length,'density heat stays behind every locator point');
assert.ok(locatorCanvas.gradients.every(gradient=>gradient.stops.length===4));
const locatorDotStrokes=locatorCanvas.strokes.slice(-locatorMarkers.length);
assert.ok(locatorDotStrokes.every(color=>color===locatorPalette.dark),'every locator dot uses the dark theme outline');
const locatorRiverIndex=locatorCanvas.strokes.indexOf(locatorPalette.river);
assert.ok(locatorRiverIndex>=0,'locator draws the Huangpu River with the same city projection');
assert.ok(locatorCanvas.widths[locatorRiverIndex]>=4,'locator river stays visible at small size');
const locatorMetroIndex=locatorCanvas.strokes.findIndex(
 (color,index)=>landmarks.metro.some(layer=>layer.color===color)&&locatorCanvas.alphas[index]>=0.5,
);
assert.ok(locatorMetroIndex>=0,'locator draws metro lines with enhanced visibility');
assert.equal(locatorCanvas.widths[locatorMetroIndex],3.2,'locator metro lines are 1px wider without changing the main map');
assert.ok(locatorMetroIndex<locatorRiverIndex+2||locatorCanvas.strokes.indexOf(locatorPalette.dark)>locatorMetroIndex,
 'locator reference lines are drawn beneath the exact dots and heat');
const cityOnly=recordingCanvas();
const cityMarkers=drawShanghaiMap(cityOnly,boundaries,landmarks,places,{view:'city'});
assert.equal(cityOnly.width,552);
assert.equal(cityOnly.height,547);
assert.ok(cityMarkers.some(p=>p.name==='崇明点位')&&cityMarkers.some(p=>p.name==='外围点位'));
assert.ok(cityOnly.texts.some(t=>t.text==='崇明'));
assert.ok(!cityOnly.texts.some(t=>t.text==='黄浦'),'city locator leaves core labels to the centre map');
const quietMetroIndex=centerOnly.strokes.findIndex(color=>landmarks.metro.some(layer=>layer.color===color));
assert.ok(quietMetroIndex>=0,'quiet base still draws metro lines');
assert.ok(centerOnly.alphas[quietMetroIndex]>=0.34&&centerOnly.alphas[quietMetroIndex]<=0.45,'quiet base restores moderate metro colour');
assert.ok(centerOnly.widths[quietMetroIndex]>=1.4,'quiet base metro strokes are readable but subordinate');

// Visit-frequency sizing and the compact map legend
const weightedCanvas=recordingCanvas();
const weightedMarkers=drawShanghaiMap(weightedCanvas,boundaries,landmarks,[
 {name:'中心点位',lon:121.475,lat:31.229,count:1},
 {name:'环外点位',lon:121.375,lat:31.229,count:5},
 {name:'边缘点位',lon:121.52,lat:31.24,count:3},
],{view:'center'});
const singleVisit=weightedMarkers.find(p=>p.name==='中心点位');
const mediumVisit=weightedMarkers.find(p=>p.name==='边缘点位');
const manyVisits=weightedMarkers.find(p=>p.name==='环外点位');
assert.equal(singleVisit.count,1);
assert.equal(manyVisits.count,5);
assert.ok(singleVisit.radius<mediumVisit.radius&&mediumVisit.radius<manyVisits.radius,'dot radius follows visit-frequency tiers');
const topWeightedCanvas=recordingCanvas();
const topWeightedMarkers=drawShanghaiMap(topWeightedCanvas,boundaries,landmarks,[
 {name:'中心点位',lon:121.475,lat:31.229,count:1},
 {name:'环外点位',lon:121.375,lat:31.229,count:1},
],{view:'center',topPlaces:new Set(['中心点位'])});
assert.ok(topWeightedMarkers.find(p=>p.name==='中心点位').radius>topWeightedMarkers.find(p=>p.name==='环外点位').radius,'Top 5 places stay slightly larger even at one visit');
const legendCanvas=recordingCanvas();
const legend=drawShanghaiLegend(legendCanvas.getContext(),{x:52,y:100,colors:annualPalette(palette),showFrequency:true,showTop:true,showMetro:true});
assert.ok(legend.width>0&&legend.height>=24);
const legendTexts=legendCanvas.texts.map(t=>t.text);
for(const expected of ['到访频次','1次','2–3次','4次+','常去地点','地铁']){
 assert.ok(legendTexts.includes(expected),'Shanghai legend label: '+expected);
}
const metroOnlyCanvas=recordingCanvas();
drawShanghaiLegend(metroOnlyCanvas.getContext(),{colors:annualPalette(palette),showFrequency:false});
assert.ok(!metroOnlyCanvas.texts.some(t=>t.text==='到访频次'));
assert.ok(metroOnlyCanvas.texts.some(t=>t.text==='地铁'));
assert.equal(legendCanvas.strokes.filter(color=>['#E4002B','#FFD100','#5F259F'].includes(color)).length,3,'legend shows a compact metro colour sample');

// ---------- National footprint map: direct city + months, no numbering, cross-year, empty ----------
const provinceCenter=(name)=>provinces.features.find(f=>f.properties.name===name).properties.center;
const cityCenter=(name)=>boundaries.features.find(f=>f.properties.level==='city'&&f.properties.name===name).properties.center;
const footprintCities=[
 {key:cityKey('上海市','上海市'),province:'上海市',city:'上海市',name:'上海',lon:provinceCenter('上海市')[0],lat:provinceCenter('上海市')[1],months:[{year:2026,month:1},{year:2026,month:3},{year:2026,month:4}],days:8,events:5,firstDay:Date.UTC(2026,0,3)},
 {key:cityKey('浙江省','杭州市'),province:'浙江省',city:'杭州市',name:'杭州',lon:cityCenter('杭州市')[0],lat:cityCenter('杭州市')[1],months:[{year:2026,month:3}],days:2,events:2,firstDay:Date.UTC(2026,2,5)},
 {key:cityKey('四川省','成都市'),province:'四川省',city:'成都市',name:'成都',lon:cityCenter('成都市')[0],lat:cityCenter('成都市')[1],months:[{year:2026,month:11}],days:3,events:3,firstDay:Date.UTC(2026,10,11)},
];
const footprintVisits={
 provinces:new Set(footprintCities.map(c=>c.province)),
 cities:new Set(footprintCities.map(c=>c.key)),
 cityPoints:new Map(),
};
const footprintReport={
 visits:footprintVisits,
 footprints:{
  cities:footprintCities,
  overseas:[{country:'日本',name:'东京都',label:'日本·东京都',months:[{year:2026,month:7}],days:1,events:1,firstDay:Date.UTC(2026,6,18)}],
  unlocatedCities:[],
 },
 start:new Date(2026,0,1),end:new Date(2026,11,31),
};
const footprintCanvas=recordingCanvas();
const footprintInfo=drawNationalFootprintMap(footprintCanvas,provinces,boundaries,footprintReport,palette,{
 width:976,height:550,focusVisitedCities:true,
});
assert.equal(footprintCanvas.width,976);
assert.equal(footprintCanvas.height,550);
assert.equal(footprintInfo.labels.length,3);
assert.ok(footprintCanvas.texts.some(t=>t.text==='上海'&&Number.isFinite(t.y)));
assert.equal(footprintInfo.index.length,0);
assert.equal(footprintInfo.labels.find(d=>d.name==='上海').secondLine,'1、3–4月');
const nanchang=drawNationalFootprintMap(recordingCanvas(),provinces,boundaries,{
 ...footprintReport,footprints:{cities:[{...footprintCities[1],name:'南昌',lon:cityCenter('南昌市')[0],lat:cityCenter('南昌市')[1]}]},
},palette,{width:976,height:550});
assert.equal(nanchang.labels[0].secondLine,'3月');
assert.equal(footprintInfo.labels.find(d=>d.name==='杭州').secondLine,'3月 · 2 天');
assert.equal(footprintInfo.labels.find(d=>d.name==='成都').secondLine,'11月 · 3 天');
for(const {box} of footprintInfo.labels){
 assert.ok(box.left>=0&&box.right<=976&&box.top>=0&&box.bottom<=550);
}
const crossFootprint=recordingCanvas();
const crossFootprintInfo=drawNationalFootprintMap(crossFootprint,provinces,boundaries,{
 visits:footprintVisits,
 footprints:{
  cities:[{...footprintCities[1],months:[{year:2025,month:12},{year:2026,month:1},{year:2026,month:3}],days:4,firstDay:Date.UTC(2025,11,20)}],
  overseas:[],unlocatedCities:[],
 },
 start:new Date(2025,11,1),end:new Date(2026,1,28),custom:true,
},palette,{width:976,height:550,focusVisitedCities:true,maxDirect:4});
assert.equal(crossFootprintInfo.labels[0].secondLine,'2025.12–2026.1、2026.3 · 4 天');
assert.ok(crossFootprint.texts.some(t=>t.text.includes('2025.12–2026.1')));
const emptyFootprint=recordingCanvas();
const emptyFootprintInfo=drawNationalFootprintMap(emptyFootprint,provinces,boundaries,{
 visits:{provinces:new Set(),cities:new Set(),cityPoints:new Map()},
 footprints:{cities:[],overseas:[],unlocatedCities:[]},
},palette,{width:976,height:550,focusVisitedCities:false});
assert.equal(emptyFootprintInfo.direct.length,0);
assert.equal(emptyFootprintInfo.index.length,0);
assert.equal(emptyFootprint.texts.length,0);
// Overseas footprints: a local world-data inset replaces the plain text key,
// draws only visited foreign countries (never China) and falls back cleanly.
{
 const box=(w,s,e,n)=>[[[w,s],[e,s],[e,n],[w,n],[w,s]]];
 const worldFeature=(name,iso,rings)=>({
  type:'Feature',properties:{name,'ISO3166-1-Alpha-2':iso},
  geometry:{type:'MultiPolygon',coordinates:rings},
 });
 const world={features:[
  worldFeature('China','CN',[box(73,18,135,53)]),
  worldFeature('Japan','JP',[box(129,31,146,46)]),
  worldFeature('Thailand','TH',[box(97,5,106,21)]),
 ]};
 const nationalPalette=annualV3Palette('national');
 const singleReport={
  ...footprintReport,
  footprints:{...footprintReport.footprints,overseas:[footprintReport.footprints.overseas[0]]},
 };
 const singleCanvas=recordingCanvas();
 const single=drawNationalFootprintMap(singleCanvas,provinces,boundaries,singleReport,nationalPalette,{
  width:976,height:550,focusVisitedCities:true,world,
 });
 assert.equal(single.overseas.overview,true,'overseas world overview is drawn');
 assert.deepEqual(single.overseas.countries,['日本'],'only the visited foreign country is shown');
 assert.ok(singleCanvas.texts.some(t=>t.text==='境外足迹'));
 assert.ok(singleCanvas.texts.some(t=>t.text.includes('日本')));
 assert.ok(!singleCanvas.texts.some(t=>t.text.includes('中国')),'the overseas inset never draws China');
 assert.equal(singleCanvas._overseasDrawn,true);
 assert.equal(singleCanvas._overseasOverview,true);
 const multiCanvas=recordingCanvas();
 const multi=drawNationalFootprintMap(multiCanvas,provinces,boundaries,{
  ...footprintReport,
  footprints:{...footprintReport.footprints,overseas:[
   ...footprintReport.footprints.overseas,
   {country:'泰国',name:'曼谷',label:'泰国·曼谷',months:[{year:2026,month:8}],days:2,events:1,firstDay:Date.UTC(2026,7,1)},
  ]},
 },nationalPalette,{width:976,height:550,focusVisitedCities:true,world});
 assert.deepEqual(multi.overseas.countries,['日本','泰国'],'multi-country overview keeps all visited countries');
 assert.equal(multi.overseas.cells.length,2,'multi-country locator uses separate cells');
 assert.ok(multiCanvas.texts.some(t=>t.text==='各国独立比例'),'multi-country cells label their independent scale');
 assert.ok(multiCanvas.texts.some(t=>t.text.includes('日本')),'multi-country caption lists Japan');
 assert.ok(multiCanvas.texts.some(t=>t.text.includes('泰国')),'multi-country caption keeps Thailand whole');
 const o=multi.overseas.box;
 for(const {box:labelBox} of multi.labels){
  assert.ok(labelBox.right<=o.left||labelBox.left>=o.right||labelBox.bottom<=o.top||labelBox.top>=o.bottom,
   'domestic city labels avoid the overseas inset');
 }
 const fallbackCanvas=recordingCanvas();
 const fallback=drawNationalFootprintMap(fallbackCanvas,provinces,boundaries,singleReport,nationalPalette,{
  width:976,height:550,focusVisitedCities:true,world:null,
 });
 assert.equal(fallback.overseas.overview,false,'missing world data falls back to the text key');
 assert.ok(fallbackCanvas.texts.some(t=>t.text.includes('境外：')),'fallback keeps the overseas text');
 assert.equal(fallbackCanvas._overseasOverview,false);
 assert.equal(crossFootprintInfo.overseas,null,'no overseas records draw no locator');
 const remoteWorld={features:[worldFeature('日本','JP',[box(130,31,142,45),box(150,24,154,26)])]};
 const remoteCanvas=recordingCanvas();
 const remote=drawNationalFootprintMap(remoteCanvas,provinces,boundaries,singleReport,nationalPalette,{
  width:976,height:550,focusVisitedCities:true,world:remoteWorld,
 });
 assert.equal(remote.overseas.cells.length,1);
 assert.ok(remote.overseas.cells[0].bounds[2]<148,'compact fit drops a remote outlying island from bounds');
 const northwest=boundaries.features.find(feature=>{
  const center=feature.properties.center||feature.properties.centroid;
  return feature.properties.level==='city'&&center&&center[0]<95&&center[1]>35;
 });
 assert.ok(northwest,'synthetic northwest city exists');
 const northwestCenter=northwest.properties.center||northwest.properties.centroid;
 const northwestKey=cityKey(northwest.properties.province,northwest.properties.name);
 const cornerReport={
  visits:{
   provinces:new Set([northwest.properties.province]),
   cities:new Set([northwestKey]),
   cityPoints:new Map(),
  },
  footprints:{
   cities:[{
    key:northwestKey,province:northwest.properties.province,city:northwest.properties.name,
    name:'西北角',lon:northwestCenter[0],lat:northwestCenter[1],
    months:[{year:2026,month:5}],days:1,events:1,firstDay:Date.UTC(2026,4,1),
   }],
   overseas:[footprintReport.footprints.overseas[0]],
   unlocatedCities:[],
  },
  start:new Date(2026,0,1),end:new Date(2026,11,31),
 };
 const cornerCanvas=recordingCanvas();
 const crowded=drawNationalFootprintMap(cornerCanvas,provinces,boundaries,cornerReport,nationalPalette,{
  width:976,height:550,focusVisitedCities:false,world,
 });
 assert.equal(crowded.overseas.overview,true);
 assert.notEqual(crowded.overseas.corner,'top-left','a crowded top-left corner is avoided automatically');
 const cornerBox=crowded.overseas.box;
 for(const {box:labelBox} of crowded.labels){
  assert.ok(labelBox.right<=cornerBox.left||labelBox.left>=cornerBox.right||labelBox.bottom<=cornerBox.top||labelBox.top>=cornerBox.bottom,
   'labels follow the automatically chosen locator corner');
 }
 const pageCanvas=recordingCanvas();
 const pageMap=drawAnnualMap(pageCanvas,provinces,boundaries,cornerReport.visits,nationalPalette,true,false,{
  width:1120,height:810,fontSize:20,overseas:{report:cornerReport,world},
 });
 assert.equal(pageMap.overseas?.overview,true,'annual page national map also draws the compact overseas inset');
 assert.notEqual(pageMap.overseas.corner,'top-left','annual page map avoids the crowded corner');
 assert.ok(pageCanvas.texts.some(t=>t.text==='境外足迹'));
 assert.ok(pageCanvas.texts.some(t=>t.text.includes('日本')));
 assert.ok(!pageCanvas.texts.some(t=>t.text==='中国'),'annual page inset never labels China');
}
const seaFootprint=recordingCanvas(),noSeaFootprint=recordingCanvas();
drawNationalFootprintMap(seaFootprint,provinces,boundaries,footprintReport,palette,{width:976,height:550,includeSouthChinaSea:true});
drawNationalFootprintMap(noSeaFootprint,provinces,boundaries,footprintReport,palette,{width:976,height:550,includeSouthChinaSea:false});
assert.ok(noSeaFootprint.pathCount<seaFootprint.pathCount,'南海诸岛层选项仍生效');
const hiFootprint=recordingCanvas();
drawNationalFootprintMap(hiFootprint,provinces,boundaries,footprintReport,palette,{width:976,height:550,pixelRatio:2});
assert.equal(hiFootprint.width,1952);
assert.equal(hiFootprint.height,1100);

// ---------- Aggregation: same-period vs whole-year deltas (synthetic data) ----------
const {createAnnualData}=await import('../ui/annual-data.js');
const day=(year,month,date)=>new Date(year,month-1,date);
const mkEvent=(year,month,date,places=[],partners=[])=>({
 start:day(year,month,date),end:day(year,month,date+1),places,partners,title:'合成事件',
});
function annualHarness(events,{
 yearMin,yearMax,now,split=false,merge=false,
 china=null,boundaries:mapBoundaries=null,baseCoords=new Map(),positions=new Map(),
}={}){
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
  getChina(){return china;},
  getCityBoundaries(){return mapBoundaries;},
  getBaseCoords(){return baseCoords;},
  pos(name){return positions.get(name)||null;},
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

// Annual highlights merge mahjong into board games without changing the shared
// activity classifier or other breakdown statistics.
{
 const now=day(2025,12,31);
 const events=[
  withNote(mkEvent(2025,1,5,['甲']),'活动：桌游'),
  withNote(mkEvent(2025,1,6,['乙']),'活动：打麻将'),
  withNote(mkEvent(2025,1,7,['丙']),'活动：看电影'),
 ];
 const data=annualHarness(events,{yearMin:2024,yearMax:2025,now});
 const report=data.annualStats(data.reviewPeriod('2025-01-01','2025-12-31',false),false);
 assert.deepEqual(report.details.categories,[['桌游',2],['电影',1]],'mahjong folds into board games in annual highlights');
 assert.equal(report.details.days.total,3,'unrelated day totals stay unchanged');
 const {classifyActivity}=await import('../lib/activity.js');
 assert.equal(classifyActivity(events[1],()=>null).label,'打麻将','the shared classifier keeps its original label');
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

// ---------- Top-level insights: revisits, weekend days, shared months ----------
// A revisit needs a different date *and* a different event for the same main
// name; a place first recorded this period can also be a new revisit; weekend
// days are the deduplicated Sat/Sun active days; shared months count distinct
// year-months per partner, descending.
{
 const now=day(2025,12,31);
 const events=[
  mkEvent(2024,6,1,['老地方']), // history makes 老地方 old, but not a new place
  mkEvent(2025,1,4,['老地方','新聚点'],['小赵']), // Sat
  mkEvent(2025,1,5,['新聚点'],['小赵','小钱']), // Sun
  mkEvent(2025,1,10,['老地方'],['小钱']), // Fri
  mkEvent(2025,2,1,['老地方'],['小赵']), // Sat
 ];
 const data=annualHarness(events,{yearMin:2024,yearMax:2025,now});
 const report=data.annualStats(data.reviewPeriod('2025-01-01','2025-12-31',false),false);
 assert.deepEqual(new Set(report.insights.revisits),new Set(['老地方','新聚点']));
 assert.equal(report.insights.weekendDays,3,'Jan 4, Jan 5 and Feb 1 are the only deduplicated weekend active days');
 assert.deepEqual(report.insights.sharedMonths,[['小赵',2],['小钱',1]],'partners rank by distinct shared year-months');
 assert.equal(report.insights.newRevisits,1,'新聚点 is both a new place and a revisit, 老地方 is old');
}

// A multi-day trip is one event spread over several dates, so it is not a
// revisit; two events on the same day are also not a revisit (needs both).
{
 const now=day(2025,12,31);
 const trip={
  title:'丁地之旅',start:day(2025,3,8),end:day(2025,3,10),places:['丁地'],partners:[],
  note:'【3/8】\nPlace：丁地\n【3/9】\nPlace：丁地',
 };
 const data=annualHarness([
  trip,
  mkEvent(2025,4,5,['同日地']),
  mkEvent(2025,4,5,['同日地']),
 ],{yearMin:2024,yearMax:2025,now,split:true});
 const report=data.annualStats(data.reviewPeriod('2025-01-01','2025-12-31',false),false);
 assert.ok(!report.insights.revisits.includes('丁地'),'a multi-day trip stays one event');
 assert.ok(!report.insights.revisits.includes('同日地'),'two same-day events do not revisit');
 assert.deepEqual(report.insights.revisits,[]);
}

// Custom periods still compute revisits but never derive new revisits.
{
 const now=day(2025,12,31);
 const data=annualHarness([
  mkEvent(2025,1,4,['甲地']),
  mkEvent(2025,2,8,['甲地']),
 ],{yearMin:2024,yearMax:2025,now});
 const report=data.annualStats(data.reviewPeriod('2025-01-01','2025-03-31',true),false);
 assert.deepEqual(report.insights.revisits,['甲地']);
 assert.equal(report.insights.newRevisits,null,'custom periods never compute new revisits');
}

// Shared months distinguish the same calendar month across different years.
{
 const now=day(2026,6,15);
 const data=annualHarness([
  mkEvent(2025,12,20,['戊地'],['小周']),
  mkEvent(2026,1,20,['戊地'],['小周']),
 ],{yearMin:2025,yearMax:2026,now});
 const report=data.annualStats(data.reviewPeriod('2025-12-01','2026-01-31',true),false);
assert.deepEqual(report.insights.sharedMonths,[['小周',2]],'2025-12 and 2026-01 are separate months');
}

// ---------- Footprints + Shanghai district statistics from real occurrence rows ----------
{
 const {reviewMapOptions}=await import('../ui/state.js');
 const districtPosition=(name)=>{
  const feature=boundaries.features.find(f=>f.properties.province==='上海市'&&f.properties.name===name);
  const [lon,lat]=feature.properties.center;
  const [wgsLat,wgsLon]=gcjToWgs(lat,lon);
  return {precision:'exact',lat:wgsLat,lon:wgsLon};
 };
 const baseCoords=new Map([
  ['黄浦点',{country:'中国',province:'上海市',city:'上海市',address:'上海市黄浦区合成路1号'}],
  ['徐汇点',{country:'中国',province:'上海市',city:'上海市',address:'上海市徐汇区合成路2号'}],
  ['浦东点',{country:'中国',province:'上海市',city:'上海市',address:'上海市浦东新区合成路3号'}],
  ['崇明点',{country:'中国',province:'上海市',city:'上海市',address:'上海市崇明区合成路4号'}],
  ['兜底点',{country:'中国',province:'上海市',city:'上海市',address:'上海市黄浦区兜底路5号'}],
  ['杭州点',{country:'中国',province:'浙江省',city:'杭州市',address:'浙江省杭州市合成路6号'}],
  ['东京点',{country:'日本',province:'东京都',city:'东京都',address:'日本东京都涩谷区合成街7号'}],
 ]);
 const positions=new Map([
  ['黄浦点',districtPosition('黄浦区')],
  ['徐汇点',districtPosition('徐汇区')],
  ['浦东点',districtPosition('浦东新区')],
  ['崇明点',districtPosition('崇明区')],
  ['兜底点',{precision:'exact',lat:0,lon:0}],
  ['杭州点',{precision:'exact',lat:30.2741,lon:120.1551}],
  ['东京点',{precision:'exact',lat:35.6762,lon:139.6503}],
 ]);
 const events=[
  mkEvent(2025,12,20,['黄浦点']), // earlier baseline only
  mkEvent(2026,1,10,['黄浦点','徐汇点']),
  mkEvent(2026,3,5,['徐汇点','杭州点']),
  mkEvent(2026,4,20,['浦东点','杭州点']),
  mkEvent(2026,7,15,['东京点']),
  mkEvent(2026,9,9,['兜底点','崇明点']),
 ];
 const now=day(2026,12,25);
 const options={yearMin:2025,yearMax:2026,now,china:provinces,boundaries,baseCoords,positions};
 const data=annualHarness(events,options);
 const annual=data.annualStats(data.reviewPeriod('2026-01-01','2026-12-31',false),true);
 const shanghai=annual.footprints.cities.find(city=>city.name==='上海');
 const hangzhou=annual.footprints.cities.find(city=>city.name==='杭州');
 assert.ok(shanghai&&hangzhou,'cities are resolved from the real boundary centres');
 assert.deepEqual(shanghai.months.map(item=>[item.year,item.month]),[[2026,1],[2026,3],[2026,4],[2026,9]],'months come only from in-period rows');
 assert.equal(shanghai.days,4);
 assert.equal(hangzhou.days,2);
 assert.equal(shanghai.firstDay,Date.UTC(2026,0,10),'first visited day comes from the first in-period occurrence row');
 assert.equal(shanghai.lastDay,Date.UTC(2026,8,9));
 assert.equal(hangzhou.firstDay,Date.UTC(2026,2,5));
 assert.ok(Number.isFinite(shanghai.lon)&&Number.isFinite(shanghai.lat));
 assert.equal(annual.footprints.overseas.length,1);
 assert.equal(annual.footprints.overseas[0].label,'日本·东京都','overseas place is kept out of domestic map points');
 assert.deepEqual(annual.footprints.overseas[0].months.map(item=>item.month),[7]);
 assert.equal(annual.footprints.overseas[0].firstDay,Date.UTC(2026,6,15));
 assert.equal(annual.shanghaiPoints.find(point=>point.name==='徐汇点').count,2,'place frequency follows the visit count');
 assert.equal(annual.shanghaiPoints.find(point=>point.name==='黄浦点').count,1);
 assert.equal(annual.shanghaiStats.total,5);
 assert.equal(annual.shanghaiStats.unclassified,0);
 assert.deepEqual(
  Object.fromEntries(annual.shanghaiStats.districts.map(item=>[item.name,item.count])),
  {黄浦:2,徐汇:1,浦东:1,崇明:1},
  'district counts use point-in-polygon with an address fallback',
 );
 // The includeChongming layer option removes Chongming from the card's stats.
 const previous=reviewMapOptions.includeChongming;
 try{
  reviewMapOptions.includeChongming=false;
  const mainland=data.annualStats(data.reviewPeriod('2026-01-01','2026-12-31',false),true);
  assert.equal(mainland.shanghaiStats.total,4);
  assert.ok(!mainland.shanghaiStats.districts.some(item=>item.name==='崇明'));
  assert.equal(mainland.footprints.cities.find(city=>city.name==='上海').months.length,4,'footprints stay independent of map visibility');
 }finally{
  reviewMapOptions.includeChongming=previous;
 }
 // Cross-year custom period keeps both years on the same city's months.
 const crossEvents=[
  mkEvent(2025,12,20,['黄浦点']),
  mkEvent(2026,1,10,['黄浦点']),
  mkEvent(2026,1,20,['杭州点']),
 ];
 const crossData=annualHarness(crossEvents,options);
 const crossReport=crossData.annualStats(crossData.reviewPeriod('2025-12-01','2026-01-31',true),true);
 const crossShanghai=crossReport.footprints.cities.find(city=>city.name==='上海');
 assert.deepEqual(crossShanghai.months.map(item=>[item.year,item.month]),[[2025,12],[2026,1]]);
 assert.equal(crossShanghai.firstDay,Date.UTC(2025,11,20));
 assert.equal(crossShanghai.lastDay,Date.UTC(2026,0,10));
 assert.equal(formatVisitMonths(crossShanghai.months,{includeYear:true}),'2025.12–2026.1');
 // Unknown places never invent coordinates or districts.
 const unknownData=annualHarness([mkEvent(2026,5,1,['未知地'])],options);
 const unknownReport=unknownData.annualStats(unknownData.reviewPeriod('2026-01-01','2026-12-31',false),true);
 assert.equal(unknownReport.footprints.cities.length,0);
 assert.equal(unknownReport.footprints.overseas.length,0);
 assert.equal(unknownReport.footprints.unknownPlaces,1);
 assert.equal(unknownReport.shanghaiStats.total,0);
 const emptyData=annualHarness([],options);
 const emptyReport=emptyData.annualStats(emptyData.reviewPeriod('2026-01-01','2026-12-31',false),true);
 assert.deepEqual(emptyReport.footprints,{cities:[],unlocatedCities:[],overseas:[],unknownPlaces:0});
 assert.deepEqual(emptyReport.shanghaiStats,{total:0,districts:[],unclassified:0,unlocated:0});
}

// Historical provinces: real records before the period start paint a pale
// middle fill, future plans never count, and current-period visits win.
{
 const baseCoords=new Map([
  ['沪点',{country:'中国',province:'上海市',city:'上海市'}],
  ['京点',{country:'中国',province:'北京市',city:'北京市'}],
  ['川点',{country:'中国',province:'四川省',city:'成都市'}],
  ['浙点',{country:'中国',province:'浙江省',city:'杭州市'}],
 ]);
 const positions=new Map([
  ['沪点',{precision:'exact',lat:31.23,lon:121.47}],
  ['京点',{precision:'exact',lat:39.9,lon:116.4}],
  ['川点',{precision:'exact',lat:30.67,lon:104.07}],
  ['浙点',{precision:'exact',lat:30.27,lon:120.15}],
 ]);
 const now=day(2026,12,25);
 const events=[
  mkEvent(2026,6,1,['川点']),
  mkEvent(2026,12,24,['京点']),
  mkEvent(2026,12,26,['浙点']), // future plan after today, before 2027 start
  mkEvent(2027,1,10,['川点']),
  mkEvent(2027,2,1,['沪点']),
 ];
 const data=annualHarness(events,{yearMin:2026,yearMax:2027,now,china:provinces,boundaries,baseCoords,positions});
 const report=data.annualStats(data.reviewPeriod('2027-01-01','2027-12-31',false),true);
 assert.deepEqual(report.visits.provinces,new Set(['四川省','上海市']),'current period statistics stay unchanged');
 assert.deepEqual(report.visits.historyProvinces,new Set(['北京市']),'history excludes future plans and current-period provinces');
 const historyCanvas=recordingCanvas();
 const nationalPalette=annualV3Palette('national');
 drawAnnualMap(historyCanvas,provinces,boundaries,report.visits,nationalPalette,true,false);
 assert.equal(historyCanvas.fills.filter(color=>color===nationalPalette.history).length,1,'only the historical non-current province uses the pale history fill');
 assert.ok(historyCanvas.fills.includes(nationalPalette.mid),'current visited province stays highlighted');
 assert.ok(historyCanvas.fills.includes(nationalPalette.accent),'current visited city stays the deepest fill');
 assert.ok(historyCanvas.fills.includes(nationalPalette.soft),'never-visited provinces keep the base fill');
 const priorityCanvas=recordingCanvas();
 drawAnnualMap(priorityCanvas,provinces,boundaries,{
  ...report.visits,historyProvinces:new Set(['四川省','北京市']),
 },nationalPalette,true,false);
 assert.equal(priorityCanvas.fills.filter(color=>color===nationalPalette.history).length,1,'current province overrides history fill');
}

// The memory day counts distinct valid places per daily occurrence row:
// repeated names on several events count once, days without places are ignored,
// and a tie resolves to the earliest date.
{
 const data=annualHarness([
  mkEvent(2025,6,9,['甲']),
  mkEvent(2025,6,9,['甲','乙']), // 2 distinct places
  mkEvent(2025,6,10,['丙','丁','戊']), // 3 distinct places
  mkEvent(2025,6,10,['丙']), // duplicate place does not add to the day
  mkEvent(2025,6,11,[]), // no-place day never becomes the memory day
  mkEvent(2025,6,13,['丁','戊','丙']), // ties at 3, later date loses
 ],{yearMin:2025,yearMax:2025,now:day(2025,6,11)});
 const report=data.annualStats(data.reviewPeriod('2025-06-09','2025-06-15',true),false);
 assert.deepEqual(report.mostPlacesDay,{day:Date.UTC(2025,5,10),count:3});
 assert.equal(report.monthDetails[5].places,5);
}

{
 const events=[mkEvent(2026,1,1,['甲','乙']),mkEvent(2026,1,2,['甲','丙'])];
 const positions=new Map([['甲',{precision:'exact',lat:0,lon:0}],['乙',{precision:'exact',lat:0,lon:1}],['丙',{precision:'exact',lat:99,lon:0}]]);
 const data=annualHarness(events,{yearMin:2026,yearMax:2026,now:day(2026,12,25),china:provinces,boundaries,positions});
 const run=()=>data.annualStats(data.reviewPeriod('2026-01-01','2026-12-31',false),true);
 const far=run().farthestPlace;
 assert.equal(far.name,'乙');
 assert.ok(Math.abs(far.km-111.195)<0.001);
 positions.delete('甲');
 assert.equal(run().farthestPlace,null);
}

// Normalised spelling variants of one place dedupe inside a day; ties pick the
// earliest day in the selected period; periods without any place return null.
{
 const events=[
  mkEvent(2026,4,9,['甲','甲 ','Ａ']),
  mkEvent(2026,4,9,['a']),
  mkEvent(2026,4,6,['甲','乙']),
  mkEvent(2026,4,7,[]),
 ];
 const data=annualHarness(events,{yearMin:2026,yearMax:2026,now:day(2026,12,25)});
 const run=(a,b)=>data.annualStats(data.reviewPeriod(a,b,true),false).mostPlacesDay;
 assert.deepEqual(run('2026-04-01','2026-04-30'),{day:Date.UTC(2026,3,6),count:2});
 assert.deepEqual(run('2026-04-07','2026-04-30'),{day:Date.UTC(2026,3,9),count:2});
 assert.equal(run('2026-05-01','2026-05-31'),null);
}

// Split-trip daily rows feed the same distinct-place count as ordinary days.
{
 const trip={
  title:'丁地之旅',start:day(2026,5,1),end:day(2026,5,3),places:['甲','乙','丙'],partners:[],
  note:'【5/1】\nPlace：甲\n【5/2】\nPlace：乙；丙',
 };
 const data=annualHarness([trip,mkEvent(2026,5,1,['甲','丁'])],{
  yearMin:2026,yearMax:2026,now:day(2026,12,25),split:true,
 });
 const report=data.annualStats(data.reviewPeriod('2026-05-01','2026-05-31',true),false);
 assert.deepEqual(report.mostPlacesDay,{day:Date.UTC(2026,4,1),count:2});
}
