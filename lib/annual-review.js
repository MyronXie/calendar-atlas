import {shortRegionName} from './geo.js';
import {highlightLabelColor,palettes} from './appearance.js';
import {cityKey,layoutMapLabels,shanghaiDistricts,shanghaiMetroLayers,projectionY,polygons,project,wgsPoint,projectPolygons,formatVisitMonths,reportCrossesYears,reportIncludeYear,annualV3Palette,nationalKey} from './map-shared.js';
export {cityKey,mapAttribution,layoutMapLabels,shanghaiName,shanghaiDistricts,shanghaiMapPlaces,shanghaiMetroLayers} from './map-shared.js';

const projectedPaths = (feature,convert=project) => projectPolygons(polygons(feature),convert);
const southChinaSeaOutline = feature => feature.properties.adcode==='100000_JD';
const southChinaSeaPoint = (lon,lat) => lat<17.65 || (lon>116.5&&lon<117&&lat>20.5&&lat<21);
const withoutSouthChinaSea = feature => southChinaSeaOutline(feature)?[]:
  polygons(feature).filter(poly=>poly[0].some(([lon,lat])=>!southChinaSeaPoint(lon,lat)));

function mapBounds(shapes) {
  let west = Infinity, south = Infinity, east = -Infinity, north = -Infinity;
  for (const paths of shapes) for (const poly of paths) for (const ring of poly) for (const [x,y] of ring) {
    west = Math.min(west,x);
    east = Math.max(east,x);
    south = Math.min(south,y);
    north = Math.max(north,y);
  }
  return [west,south,east,north];
}

function mapFrame(ctx,[west,south,east,north],{x=0,y=0,width,height,padding=0}) {
  const scale = Math.min((width - 2 * padding) / (east - west), (height - 2 * padding) / (north - south));
  const pixelX = lon => x + width / 2 + (lon - (west + east) / 2) * scale;
  const pixelY = lat => y + height / 2 - (lat - (north + south) / 2) * scale;
  function trace(paths) {
    ctx.beginPath();
    for (const poly of paths) for (const ring of poly) {
      for (let i = 0; i < ring.length; i++) {
        const [x,y] = ring[i];
        const px = pixelX(x), py = pixelY(y);
        if (i === 0) ctx.moveTo(px,py);
        else ctx.lineTo(px,py);
      }
      ctx.closePath();
    }
  }
  function traceLines(lines) {
    ctx.beginPath();
    for (const line of lines) {
      for (let i = 0; i < line.length; i++) {
        const [x,y] = line[i];
        if (i === 0) ctx.moveTo(pixelX(x),pixelY(y));
        else ctx.lineTo(pixelX(x),pixelY(y));
      }
    }
  }
  return {trace,traceLines,pixelX,pixelY,point:(lon,lat)=>[pixelX(lon),pixelY(projectionY(lat))]};
}

const mapFont = 'system-ui,"Microsoft YaHei","PingFang SC","Noto Sans CJK SC",sans-serif';
function drawMapLabels(ctx,labels,view,{fontSize,leaders=false,offset=0,maxShift=100,halo='#fff'}) {
  ctx.font = `600 ${fontSize}px ${mapFont}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const drawn=layoutMapLabels(labels.map(label=>({...label,w:ctx.measureText(label.name).width+9,h:fontSize+5})),view,{offset,maxShift});
  if(leaders)for(const {x,y,anchor:[ax,ay],color} of drawn){
    ctx.beginPath();
    ctx.moveTo(ax,ay);
    ctx.lineTo(x,y);
    ctx.strokeStyle=color;
    ctx.lineWidth=1;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(ax,ay,2.7,0,2*Math.PI);
    ctx.fillStyle=color;
    ctx.fill();
  }
  for (const {name,x,y,color} of drawn) {
    ctx.lineWidth=3;
    ctx.strokeStyle=halo;
    ctx.strokeText(name,x,y);
    ctx.fillStyle=color;
    ctx.fillText(name,x,y);
  }
}

const nationalPaths=new WeakMap();
function annualPaths(feature,includeSouthChinaSea){
  let cached=nationalPaths.get(feature);
  if(!cached){
    cached={};
    nationalPaths.set(feature,cached);
  }
  return cached[includeSouthChinaSea]??=projectPolygons(includeSouthChinaSea?polygons(feature):withoutSouthChinaSea(feature));
}

export function drawAnnualMap(canvas, provinces, boundaries, visits, palette, includeSouthChinaSea=true, focusVisitedCities=false, {
  fontSize=20,width:mapWidth=1120,height:mapHeight=810,padding=24,showLabels=true,showCityPoints=true,pixelRatio=1,borderColor=null,
}={}) {
  const width = mapWidth, height = mapHeight;
  canvas.width = Math.round(width * pixelRatio);
  canvas.height = Math.round(height * pixelRatio);
  const ctx = canvas.getContext('2d');
  if (pixelRatio !== 1 && typeof ctx.scale === 'function') ctx.scale(pixelRatio, pixelRatio);
  const prepared = provinces.features.map(feature => ({
    name: feature.properties.name, center:feature.properties.center||feature.properties.centroid,
    paths:annualPaths(feature,includeSouthChinaSea),
  }));
  const litCities=(boundaries?.features||[]).flatMap(feature=>{
    const {name,province,center,centroid}=feature.properties;
    const key=cityKey(province,name);
    return visits.cities.has(key)?[{
      key,name,center:center||centroid,
      paths:annualPaths(feature,includeSouthChinaSea),
    }]:[];
  });
  const cityPoints=[...visits.cityPoints].filter(([,p])=>includeSouthChinaSea||!southChinaSeaPoint(p.lon,p.lat));
  const historyProvinces=visits.historyProvinces instanceof Set?visits.historyProvinces:new Set();
  const municipalityPaths=prepared.filter(({name})=>visits.cities.has(cityKey(name,name))).map(({paths})=>paths);
  const focus=focusVisitedCities?mapBounds([...municipalityPaths,...litCities.map(({paths})=>paths),
    ...cityPoints.map(([,p])=>[[[project([p.lon,p.lat])]]])]):null;
  const hasFocus=Number.isFinite(focus?.[0]);
  const frameBounds=hasFocus?focus:mapBounds(prepared.map(({paths})=>paths));
  if(hasFocus){
    for(const i of [0,1]){
      const extra=Math.max(0,.25-(frameBounds[i+2]-frameBounds[i]))/2;
      frameBounds[i]-=extra;
      frameBounds[i+2]+=extra;
    }
  }
  const {trace,point,pixelX,pixelY} = mapFrame(ctx,frameBounds,{width,height,padding});
  const labels = new Map();
  function labelCity(key,name,center){
    if(!center||!includeSouthChinaSea&&southChinaSeaPoint(...center))return;
    const [x,y] = point(...center);
    labels.set(key,{name:shortRegionName(name),x,y,color:palette.dark});
  }
  ctx.fillStyle = palette.canvas;
  ctx.fillRect(0,0,width,height);
  ctx.lineJoin = 'round';
  for (const {name,center,paths} of prepared) {
    if (!name) continue;
    trace(paths);
    const key = cityKey(name,name), visited = visits.cities.has(key);
    ctx.fillStyle = visited
      ? palette.accent
      : visits.provinces.has(name)
        ? palette.mid
        : historyProvinces.has(name)
          ? palette.history || palette.soft
          : palette.soft;
    ctx.fill('evenodd');
    if(visited&&showLabels)labelCity(key,name,center);
  }
  for (const {key,name,center,paths} of litCities) {
   trace(paths);
   ctx.fillStyle = palette.accent;
   ctx.fill('evenodd');
   ctx.strokeStyle = borderColor || palette.soft;
   ctx.lineWidth = 1.1;
   ctx.stroke();
   if(showLabels)labelCity(key,name,center);
  }
  ctx.strokeStyle = borderColor || palette.accent;
  ctx.lineWidth = 1.2;
  for (const {paths} of prepared) {
    trace(paths);
    ctx.stroke();
  }
  if (showCityPoints) for (const [key,{lat,lon}] of cityPoints) {
    ctx.beginPath();
    ctx.arc(...point(lon,lat),4,0,2 * Math.PI);
    ctx.fillStyle = palette.accent;
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.stroke();
    if(showLabels)labelCity(key,key.split('|')[1],[lon,lat]);
  }
  if(showLabels)drawMapLabels(ctx,[...labels.values()],{x:0,y:0,width,height},{fontSize,leaders:true,offset:16,maxShift:fontSize>20?306:266,halo:palette.surface});
  const cityBoxes = [];
  if (!showLabels && borderColor) {
   for (const paths of [...municipalityPaths, ...litCities.map(city => city.paths)]) {
    const [w,s,e,n] = mapBounds([paths]);
    cityBoxes.push({left:pixelX(w),right:pixelX(e),top:pixelY(n),bottom:pixelY(s)});
   }
  }
  return {width,height,point,frameBounds,cityBoxes};
}

// National footprint map used by the square card: light
// background, no sidebar or badge numbers, every visited city directly labelled
// with a leader line. The city polygon is the deepest blue, visited provinces
// are light blue and unvisited provinces are very pale.
export function drawNationalFootprintMap(canvas, provinces, boundaries, report, palette = annualV3Palette(), {
 width = 976,
 height = 850,
 includeSouthChinaSea = true,
 focusVisitedCities = true,
 pixelRatio = 1,
 fontSize = 18,
} = {}) {
 const visits = report?.visits || {
  countries: new Set(),
  provinces: new Set(),
  cities: new Set(),
  cityPoints: new Map(),
 };
 const base = drawAnnualMap(canvas, provinces, boundaries, visits, palette, includeSouthChinaSea, focusVisitedCities, {
  fontSize,
  width,
  height,
  padding: 24,
  showLabels: false,
  showCityPoints: false,
  pixelRatio,
  borderColor: palette.line || '#8CBDB0',
 });
 const ctx = canvas.getContext('2d');
 const includeYear = reportCrossesYears(report);
 const cities = Array.isArray(report?.footprints?.cities) ? report.footprints.cities : [];
 const located = [];
 const offMap = [];
 const monthsOnly = new Set(['上海', '南昌']);
 for (const city of cities) {
  if (!Number.isFinite(city?.lon) || !Number.isFinite(city?.lat)) continue;
  const [x, y] = base.point(city.lon, city.lat);
  if (!Number.isFinite(x) || !Number.isFinite(y) || x < 8 || x > width - 8 || y < 8 || y > height - 8) {
   offMap.push(city);
   continue;
  }
  const name = city.name || shortRegionName(city.city || '');
  const monthText = formatVisitMonths(city.months, {
   includeYear: reportIncludeYear(report, city.months) || includeYear,
  });
  const days = Number.isFinite(city.days) ? city.days : null;
  const secondLine = monthsOnly.has(name)
   ? monthText
   : [monthText, days !== null ? days + ' 天' : ''].filter(Boolean).join(' · ');
  located.push({ ...city, name, monthText, days, secondLine, x, y });
 }
 for (const city of located) {
  ctx.beginPath();
  ctx.arc(city.x, city.y, 5.2, 0, 2 * Math.PI);
  ctx.fillStyle = palette.accent;
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.8;
  ctx.stroke();
 }
 const nameFont = `750 34px ${mapFont}`;
 const secondFont = `650 26px ${mapFont}`;
 const nameFontSmall = `750 29px ${mapFont}`;
 const secondFontSmall = `650 22px ${mapFont}`;
 const makeLayout = (city, small = false) => {
  const nf = small ? nameFontSmall : nameFont;
  const sf = small ? secondFontSmall : secondFont;
  const nameSize = small ? 29 : 34;
  const secondSize = small ? 22 : 26;
  ctx.font = nf;
  const nameW = ctx.measureText(city.name).width;
  let secondW = 0;
  if (city.secondLine) {
   ctx.font = sf;
   secondW = ctx.measureText(city.secondLine).width;
  }
  const w = Math.ceil(Math.max(nameW, secondW)) + 22;
  const h = city.secondLine
   ? Math.round(nameSize * 1.2) + Math.round(secondSize * 1.2) + 14
   : Math.round(nameSize * 1.2) + 16;
  return { city, w, h, nameSize, secondSize, small };
 };
 const markerObstacles = located.map((city) => ({
  left: city.x - 10,
  right: city.x + 10,
  top: city.y - 10,
  bottom: city.y + 10,
 }));
 const bounds = { left: 8, top: 8, right: width - 8, bottom: height - 8 };
 const dirs = Array.from({ length: 24 }, (_, index) => {
  const angle = -Math.PI / 2 + (index / 24) * Math.PI * 2;
  return [Math.cos(angle), Math.sin(angle)];
 });
 const radii = [14, 22, 32, 44, 58, 74, 92, 112, 134, 158, 184, 212, 242, 276, 312, 350, 390, 430];
 const overlap = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
 const placed = [];
 const keyBox = nationalKey(ctx, report, { x:0, y:0 }, false);
 const credit = { left: width - 450, right: width, top: height - 44, bottom: height };
 const findSpot = (layout, protectCities = true) => {
  // Fan leaders away from close neighbours before trying other directions.
  const city = layout.city;
  // Reserve the seaward side for Shanghai before placing the Yangtze delta labels.
  if (city.name === '上海') {
   const left = city.x + 18;
   const top = city.y - layout.h / 2;
   const box = { left, top, right: left + layout.w, bottom: top + layout.h };
   if (box.right <= bounds.right && top >= bounds.top && box.bottom <= bounds.bottom &&
       ![credit, keyBox, ...markerObstacles, ...placed].some(r => r && overlap(box, r))) return box;
  }
  const neighbours = located.filter(p => p !== city && Math.hypot(p.x - city.x, p.y - city.y) < 95);
  const away = ([dx, dy]) => neighbours.reduce((sum, p) =>
   sum + (dx * (city.x - p.x) + dy * (city.y - p.y)) / Math.max(1, Math.hypot(p.x - city.x, p.y - city.y)), 0);
  const order = neighbours.length ? [...dirs].sort((a, b) => away(b) - away(a)) : dirs;
  for (const radius of radii) {
   for (const [dx, dy] of order) {
    const cx = layout.city.x + dx * radius;
    const cy = layout.city.y + dy * radius;
    const box = {
     left: cx - layout.w / 2,
     right: cx + layout.w / 2,
     top: cy - layout.h / 2,
     bottom: cy + layout.h / 2,
    };
    if (box.left < bounds.left || box.right > bounds.right || box.top < bounds.top || box.bottom > bounds.bottom) continue;
    if (overlap(box, credit) || (keyBox && overlap(box, keyBox))) continue;
    if (protectCities && base.cityBoxes.some(city => overlap(box, city))) continue;
    if (markerObstacles.some((item) => overlap(box, item))) continue;
    if (placed.some((item) => overlap(box, item))) continue;
    return box;
   }
  }
  return null;
 };
 const items = located
  .map((city) => ({ city, layout: makeLayout(city, false) }))
  .sort((a, b) => Number(b.city.name === '上海') - Number(a.city.name === '上海') ||
   b.layout.w * b.layout.h - a.layout.w * a.layout.h || a.city.name.localeCompare(b.city.name, 'zh-CN'));
 const labels = [];
 for (const item of items) {
  let layout = item.layout;
  let box = findSpot(layout) || findSpot(layout, false);
  if (!box) {
   layout = makeLayout(item.city, true);
   box = findSpot(layout, false);
  }
  if (!box) {
   const cx = Math.max(bounds.left + layout.w / 2, Math.min(bounds.right - layout.w / 2, item.city.x));
   const cy = Math.max(bounds.top + layout.h / 2, Math.min(bounds.bottom - layout.h / 2, item.city.y - layout.h / 2 - 18));
   box = { left: cx - layout.w / 2, right: cx + layout.w / 2, top: cy - layout.h / 2, bottom: cy + layout.h / 2 };
  }
  placed.push({ left: box.left - 8, top: box.top - 8, right: box.right + 8, bottom: box.bottom + 8 });
  labels.push({ city: item.city, layout, box });
 }
 for (const label of labels) {
  const { box, city } = label;
  const ax = Math.max(box.left, Math.min(box.right, city.x));
  const ay = Math.max(box.top, Math.min(box.bottom, city.y));
  if (Math.hypot(ax - city.x, ay - city.y) <= 7) continue;
  ctx.beginPath();
  ctx.moveTo(city.x, city.y);
  ctx.lineTo(ax, ay);
  ctx.strokeStyle = palette.iceInk || '#236F95';
  ctx.lineWidth = 2.8;
  ctx.globalAlpha = 0.9;
  ctx.stroke();
  ctx.globalAlpha = 1;
 }
 for (const label of labels) {
  const { city, layout, box } = label;
  ctx.lineWidth = 6;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(255,255,255,0.96)';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  const nf = layout.small ? nameFontSmall : nameFont;
  const sf = layout.small ? secondFontSmall : secondFont;
  if (city.secondLine) {
   ctx.font = nf;
   ctx.fillStyle = palette.dark || '#0D2A44';
   ctx.strokeText?.(city.name, box.left + 11, box.top + 6);
   ctx.fillText(city.name, box.left + 11, box.top + 6);
   ctx.font = sf;
   ctx.fillStyle = palette.iceInk || '#236F95';
   ctx.strokeText?.(city.secondLine, box.left + 11, box.top + 6 + Math.round(layout.nameSize * 1.2) + 2);
   ctx.fillText(city.secondLine, box.left + 11, box.top + 6 + Math.round(layout.nameSize * 1.2) + 2);
  } else {
   ctx.font = nf;
   ctx.fillStyle = palette.dark || '#0D2A44';
   ctx.strokeText?.(city.name, box.left + 11, box.top + (layout.h - Math.round(layout.nameSize * 1.2)) / 2 - 1);
   ctx.fillText(city.name, box.left + 11, box.top + (layout.h - Math.round(layout.nameSize * 1.2)) / 2 - 1);
  }
 }
 ctx.textAlign = 'left';
 ctx.textBaseline = 'alphabetic';
 return {
  width,
  height,
  point: base.point,
  frameBounds: base.frameBounds,
  labels: labels.map((label) => ({
   name: label.city.name,
   x: label.city.x,
   y: label.city.y,
   box: label.box,
   secondLine: label.city.secondLine,
  })),
  index: [],
  direct: [],
  offMap,
  totalCities: located.length,
 };
}

export function drawShanghaiMap(canvas, boundaries, landmarks, places, {
  includeChongming=true,innerRing=false,aggregate=false,topPlaces=new Set(),palette=palettes.green,stacked=false,
  view='both',pixelRatio=1,quietBase=false,showLabels=true,districtLabels=null,cityDotRadius=4.8,detailDotRadius=5.2,v3=false,
}={}) {
  const panelWidth=v3 && view==='center'?590:552,panelHeight=547,gap=16;
  const single=view==='city'||view==='center';
  const width=single?panelWidth:stacked?panelWidth:panelWidth*2+gap;
  const height=single?panelHeight:stacked?panelHeight*2+gap:panelHeight;
  canvas.width = Math.round(width*pixelRatio);
  canvas.height = Math.round(height*pixelRatio);
  const ctx = canvas.getContext('2d');
  if(pixelRatio!==1&&typeof ctx.scale==='function')ctx.scale(pixelRatio,pixelRatio);
  const districts = shanghaiDistricts(boundaries,includeChongming)
    .map(f=>({
      name:shortRegionName(f.properties.name),
      center:wgsPoint(f.properties.centroid||f.properties.center),
      paths:projectedPaths(f,coordinate=>project(wgsPoint(coordinate))),
    }));
  const water = landmarks.waterAreas.map(rings=>rings.map(ring=>ring.map(project)));
  const rivers = (landmarks.rivers || []).map((river) => ({
   name: river.name,
   lines: (river.lines || []).map((line) => line.map(project)),
  }));
  const lines = landmarks.features.map(feature=>({...feature,lines:feature.lines.map(line=>line.map(project))}));
  const metro=shanghaiMetroLayers(landmarks).map(layer=>({...layer,paths:layer.lines.map(line=>line.map(project))}));
  const main = {x:0,y:0,width:panelWidth,height:panelHeight,padding:16};
  const zoom = single
    ? {x:0,y:0,width:panelWidth,height:panelHeight,padding:0}
    : {x:stacked?0:panelWidth+gap,y:stacked?panelHeight+gap:0,width:panelWidth,height:panelHeight,padding:0};
  const ring = innerRing ? landmarks.features.find(f=>f.name==='内环高架')?.lines : null;
  const [west,south,east,north] = ring?.length
    ? mapBounds([ring.map(line=>[line])]).map((edge,i)=>edge+(i<2?-.003:.003))
    : [121.325,31.105,121.63,31.347];
  const zoomBounds = [west,projectionY(south),east,projectionY(north)];
  const markers = [];
  const frequencyRadius = (point, base) => {
    if (v3) return base + (topPlaces.has(point.name) ? 1.6 : 0);
    const count = Math.max(1, Number(point.count) || 1);
    const scale = count >= 4 ? 1.55 : count >= 2 ? 1.25 : 1;
    return base * scale + (topPlaces.has(point.name) ? 1.2 : 0);
  };
  ctx.fillStyle = palette.surface||'#fff';
  ctx.fillRect(0,0,width,height);
  function base(frame,viewport,detail) {
    ctx.fillStyle = palette.canvas;
    ctx.fillRect(viewport.x,viewport.y,viewport.width,viewport.height);
    if(v3){
      ctx.lineJoin='round';
      ctx.lineWidth=1;
      ctx.strokeStyle=palette.line||'#D3E4EF';
      for(const {paths} of districts){
        frame.trace(paths);
        ctx.fillStyle=palette.soft||'#E7F1F7';
        ctx.fill('evenodd');
        ctx.stroke();
      }
      ctx.fillStyle=palette.water||'#D5E8F3';
      for(const rings of water){
        frame.trace([rings]);
        ctx.fill('evenodd');
      }
      if (!detail && view === 'city') return;
      for(const {name,crossing,lines:segments} of lines){
        if(!detail&&!crossing&&!['延安高架','外环高速','中环路','内环高架','南北高架'].includes(name))continue;
        frame.traceLines(segments);
        ctx.strokeStyle='#DDE9F1';
        ctx.lineWidth=detail?1.1:0.9;
        if(crossing==='tunnel')ctx.setLineDash([3,3]);
        ctx.stroke();
        if(crossing==='tunnel')ctx.setLineDash([]);
      }
      for(const {color,paths,dashArray} of metro){
        ctx.globalAlpha=0.46;
        ctx.setLineDash(dashArray||[]);
        frame.traceLines(paths);
        ctx.strokeStyle=color;
        ctx.lineWidth=detail?2.4:2.0;
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.globalAlpha=1;
      return;
    }
    if(quietBase){
      ctx.lineJoin='round';
      ctx.lineWidth=1;
      ctx.strokeStyle=palette.line||palette.mid||'#d7dfd9';
      for(const {paths} of districts){
        frame.trace(paths);
        ctx.fillStyle=palette.soft;
        ctx.fill('evenodd');
        ctx.stroke();
      }
      ctx.fillStyle='#d7e3ea';
      for(const rings of water){
        frame.trace([rings]);
        ctx.fill('evenodd');
      }
      for(const {name,crossing,lines:segments} of lines){
        if(!detail&&!crossing&&!['延安高架','外环高速','中环路','内环高架','南北高架'].includes(name))continue;
        frame.traceLines(segments);
        ctx.strokeStyle='#d8dfda';
        ctx.lineWidth=detail?1.1:0.9;
        if(crossing==='tunnel')ctx.setLineDash([3,3]);
        ctx.stroke();
        if(crossing==='tunnel')ctx.setLineDash([]);
      }
      for(const {color,paths,dashArray} of metro){
        // Restore enough metro colour to read the network without competing
        // with the footprint dots and labels.
        ctx.globalAlpha=0.38;
        ctx.setLineDash(dashArray||[]);
        frame.traceLines(paths);
        ctx.strokeStyle=color;
        ctx.lineWidth=detail?1.85:1.45;
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.globalAlpha=1;
      return;
    }
    ctx.fillStyle = palette.soft;
    ctx.strokeStyle = palette.mid;
    ctx.lineJoin = 'round';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([3,3]);
    for (const {paths} of districts) {
      frame.trace(paths);
      ctx.fill('evenodd');
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.fillStyle = '#a7bdcc';
    for(const rings of water){
      frame.trace([rings]);
      ctx.fill('evenodd');
    }
    for (const {name,crossing,lines:segments} of lines) {
      if(!detail&&!crossing&&!['延安高架','外环高速','中环路','内环高架','南北高架'].includes(name))continue;
      frame.traceLines(segments);
      if(crossing!=='tunnel'){
        ctx.strokeStyle='#f7f7f7';
        ctx.lineWidth=detail?4.5:2.9;
        ctx.stroke();
      }
      ctx.strokeStyle='#a1a1a1';
      ctx.lineWidth=detail?2:1.2;
      if(crossing==='tunnel')ctx.setLineDash([4,3]);
      ctx.stroke();
      if(crossing==='tunnel')ctx.setLineDash([]);
    }
    for(const {color,paths,shared,railway,dashArray} of metro){
      ctx.globalAlpha=shared||railway?1:.86;
      ctx.setLineDash(dashArray||[]);
      frame.traceLines(paths);
      ctx.strokeStyle=color;
      ctx.lineWidth=detail?2:2.55;
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.globalAlpha=1;
  }
  function dots(frame,viewport,points,radius) {
    const cluster = !v3 && aggregate;
    const samples=[];
    for (const point of points) {
      const {name,lat,lon} = point;
      const [x,y] = frame.point(lon,lat);
      if (x < viewport.x || x > viewport.x + viewport.width || y < viewport.y || y > viewport.y + viewport.height) continue;
      samples.push({
        name,x,y,
        count: Math.max(1, Number(point.count) || 1),
        radius: frequencyRadius(point, radius),
        highlighted: topPlaces.has(name),
      });
    }
    if (locator) {
      // Nested translucent kernels keep sparse points distinct while dense
      // neighbourhoods accumulate warmer colour. Draw exact positions last.
      if (ctx.createRadialGradient) for (const p of samples) {
        const heat=ctx.createRadialGradient(p.x,p.y,0,p.x,p.y,40);
        heat.addColorStop(0,'rgba(216,44,9,.56)');
        heat.addColorStop(.35,'rgba(245,92,12,.36)');
        heat.addColorStop(.7,'rgba(255,178,26,.22)');
        heat.addColorStop(1,'rgba(255,210,64,0)');
        ctx.fillStyle=heat;
        ctx.fillRect(p.x-40,p.y-40,80,80);
      }
      for (const p of samples) {
        p.radius=7;
        p.highlighted=false;
      }
    } else if (v3) {
      const ranked = [...samples].sort((a,b)=>b.count-a.count);
      ranked.slice(0,10).forEach((p,index)=>{
        p.rank=index+1;
        p.highlighted=index<5;
        p.radius=index<3?8:index<5?7:radius;
      });
    }
    // Larger / highlighted dots are drawn later so smaller dots and labels are
    // not buried beneath a bigger neighbour.
    samples.sort(
      (a,b) =>
        Number(a.highlighted)-Number(b.highlighted) ||
        b.radius-a.radius ||
        a.name.localeCompare(b.name,'zh-CN'),
    );
    const clusters=new Map();
    if(cluster){
      const distance=24;
      for(const point of samples){
        if(topPlaces.has(point.name))continue;
        const col=Math.floor(point.x/distance),row=Math.floor(point.y/distance);
        let match=null,best=distance;
        for(let i=col-1;i<=col+1;i++)for(let j=row-1;j<=row+1;j++){
          for(const group of clusters.get(i+':'+j)||[]){
            const gap=Math.hypot(group[0].x-point.x,group[0].y-point.y);
            if(gap<best){match=group;best=gap;}
          }
        }
        if(match)match.push(point);
        else{
          const key=col+':'+row;
          if(!clusters.has(key))clusters.set(key,[]);
          clusters.get(key).push([point]);
        }
      }
    }
    const groups=samples.filter(point=>!cluster||topPlaces.has(point.name)).map(point=>[point]);
    if(cluster)groups.unshift(...[...clusters.values()].flat().sort((a,b)=>a.length-b.length));
    for(const group of groups){
      const [first]=group;
      const count=group.length;
      if(count>1){
        const x=group.reduce((sum,point)=>sum+point.x,0)/count;
        const y=group.reduce((sum,point)=>sum+point.y,0)/count;
        const names=group.map(point=>point.name);
        const fill=palette.accent;
        const size=count>=100?17:count>=10?14:12;
        ctx.save();
        ctx.beginPath();
        ctx.arc(x,y,size,0,2*Math.PI);
        ctx.fillStyle=fill;
        ctx.fill();
        ctx.strokeStyle=palette.surface||'#fff';
        ctx.lineWidth=2.2;
        ctx.stroke();
        ctx.fillStyle=highlightLabelColor({highlight:fill,dark:palette.dark});
        ctx.font='700 12px sans-serif';
        ctx.textAlign='center';
        ctx.textBaseline='middle';
        ctx.fillText(String(count),x,y);
        ctx.restore();
        markers.push({names,x,y,radius:size,count:group.length});
        continue;
      }
      const {name,x,y}=first;
      const highlighted = first.highlighted;
      ctx.beginPath();
      ctx.arc(x,y,first.radius,0,2 * Math.PI);
      ctx.fillStyle = highlighted?palette.highlight:palette.accent;
      ctx.fill();
      // The citywide locator sits over warm density heat, so its exact dots
      // use the theme's dark ink outline instead of a pale halo.
      ctx.strokeStyle = locator ? (palette.dark || palette.navy || '#552411') : '#fff';
      ctx.lineWidth = 2.2;
      ctx.stroke();
      markers.push({name,x,y,radius:first.radius,count:first.count,...(first.rank ? {rank:first.rank} : {})});
    }
  }
  const cityBounds = mapBounds(districts.map(({paths})=>paths));
  const locator = v3 && view === 'city';
  let insetBounds = cityBounds;
  let cityPoints = places;
  if (locator) {
    // Exclude broken coordinates and distant placeholders before computing
    // the fit. Keep the same filtered points for both density and markers.
    cityPoints = places.filter(({lon,lat}) => {
      if (!Number.isFinite(lon) || !Number.isFinite(lat) || Math.abs(lon)>180 || Math.abs(lat)>=90) return false;
      const [x,y] = project([lon,lat]);
      return x >= cityBounds[0] && x <= cityBounds[2] && y >= cityBounds[1] && y <= cityBounds[3];
    });
    const valid = cityPoints.map(p=>project([p.lon,p.lat]));
    if (valid.length) {
      const [x0,y0,x1,y1] = mapBounds([[[valid]]]);
      const x=(x0+x1)/2, y=(y0+y1)/2;
      // Limit zoom for a single point or coincident locations.
      const dx=Math.max(.035,(x1-x0)/2), dy=Math.max(.035,(y1-y0)/2);
      insetBounds=[x-dx,y-dy,x+dx,y+dy];
    }
  }
  const city = mapFrame(ctx,insetBounds,locator?{...main,padding:42}:main);
  const center = mapFrame(ctx,zoomBounds,zoom);
  function mapLabel(frame,name,coordinate,color=v3?'#8FA7B8':palette.surface?palette.dark:'#454545') {
    const [x,y]=frame.point(...coordinate);
    return {name,x,y,color};
  }
  if(view!=='center'){
    ctx.save();
    ctx.beginPath();
    ctx.rect(main.x,main.y,main.width,main.height);
    ctx.clip();
    base(city,main,false);
    if (locator) {
     // Reuse the locator's own projection for the Huangpu River and metro
     // network, drawn beneath the heat layer and exact dots at a weight that
     // stays visible when the small inset is scaled down on the card.
     ctx.save();
     ctx.lineCap = 'round';
     ctx.lineJoin = 'round';
     const river = rivers.find((item) => item.name === '黄浦江');
     if (river?.lines.length) {
      city.traceLines(river.lines);
      ctx.globalAlpha = 0.9;
      ctx.strokeStyle = palette.river || '#7DB8CE';
      ctx.lineWidth = 4.2;
      ctx.stroke();
     }
     for (const { color, paths, dashArray } of metro) {
      ctx.globalAlpha = 0.58;
      ctx.setLineDash(dashArray || []);
      city.traceLines(paths);
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.2;
      ctx.stroke();
     }
     ctx.setLineDash([]);
     ctx.globalAlpha = 1;
     ctx.restore();
    }
    const [left,top] = city.point(west,north), [right,bottom] = city.point(east,south);
    ctx.strokeStyle = '#757575';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([5,4]);
    if (!locator) ctx.strokeRect(left,top,right-left,bottom-top);
    ctx.setLineDash([]);
    dots(city,main,cityPoints,cityDotRadius);
    const outskirts = new Set(['崇明','宝山','嘉定','青浦','松江','金山','奉贤','浦东','闵行']);
    const leftLabels=districts.filter(d=>outskirts.has(d.name)).map(d=>mapLabel(city,d.name,d.center));
    if(showLabels && !locator)drawMapLabels(ctx,leftLabels,main,{fontSize:v3?18:stacked?23:21,maxShift:40,halo:v3?'rgba(243,249,253,0.72)':palette.surface});
    ctx.restore();
  }

  if(view!=='city'){
    ctx.save();
    ctx.beginPath();
    ctx.rect(zoom.x,zoom.y,zoom.width,zoom.height);
    ctx.clip();
    let detailView=zoom;
    if(innerRing&&ring?.length){
      ctx.fillStyle=palette.surface||'#f1f1f1';
      ctx.fillRect(zoom.x,zoom.y,zoom.width,zoom.height);
      const [lx,ty]=center.point(west,north),[rx,by]=center.point(east,south);
      detailView={x:lx,y:ty,width:rx-lx,height:by-ty};
      ctx.beginPath();
      ctx.rect(detailView.x,detailView.y,detailView.width,detailView.height);
      ctx.clip();
    }
    base(center,zoom,true);
    dots(center,zoom,places.filter(p=>p.lon>=west&&p.lon<=east&&p.lat>=south&&p.lat<=north),detailDotRadius);
    const core = new Set(['黄浦','静安','徐汇','长宁','普陀','虹口','杨浦','浦东','闵行']);
    const coreAnchors={'浦东':[121.567,31.223],'闵行':[121.351,31.135],'黄浦':[121.476,31.209]};
    const rightLabels=[];
    for(const d of districts){
      const [lon,lat]=coreAnchors[d.name]||d.center;
      if(core.has(d.name)&&(!innerRing||(lon>=west&&lon<=east&&lat>=south&&lat<=north))){
        rightLabels.push(mapLabel(center,d.name,[lon,lat]));
      }
    }
    if(showLabels && v3 && districtLabels) {
      districtLabels.push(...rightLabels.filter(p=>p.x>=detailView.x&&p.x<=detailView.x+detailView.width&&p.y>=detailView.y&&p.y<=detailView.y+detailView.height));
    } else if(showLabels)drawMapLabels(ctx,rightLabels,detailView,{fontSize:v3?17:stacked?23:20,maxShift:50,halo:v3?'rgba(243,249,253,0.72)':palette.surface});
    ctx.restore();
  }
  return markers;
}
