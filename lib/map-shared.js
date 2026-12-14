import {gcjToWgs,geometryPolygons,containsPoint} from './geo.js';

export const cityKey = (province, city) => province + '|' + city;
export const mapAttribution = '© OpenStreetMap contributors · ODbL';

export const projectionY = lat => Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) * 180 / Math.PI;
export const polygons = feature => geometryPolygons(feature.geometry);

export const project = ([lon,lat]) => [lon,projectionY(lat)];
export const wgsPoint = ([lon,lat]) => gcjToWgs(lat,lon).reverse();
export const projectPolygons = (shapes,convert=project) => shapes.map(poly=>poly.map(ring=>ring.map(convert)));
const directions = [[0,-1],[1,0],[-1,0],[0,1],[1,-1],[-1,-1],[1,1],[-1,1]];
export function layoutMapLabels(labels,view,{offset=0,maxShift=100,obstacles=[]}={}) {
  const drawn = [], inset = 6;
  for (const label of labels) {
    const {x,y,w,h}=label;
    const start=label.offset??offset;
    const radii = Array.from({length:Math.floor((maxShift-start)/10)+1},(_,i)=>start+i*10);
    const candidates = label.candidates || radii.flatMap(r=>r===0?[[x,y]]:(label.directions||directions).map(([dx,dy])=>[x+dx*r,y+dy*r]));
    const place = candidates.find(([cx,cy])=>{
      const left=cx-w/2, right=cx+w/2, top=cy-h/2, bottom=cy+h/2;
      return left>=view.x+inset&&right<=view.x+view.width-inset&&top>=view.y+inset&&bottom<=view.y+view.height-inset
        && !obstacles.some(r=>left<r.right&&right>r.left&&top<r.bottom&&bottom>r.top)
        && !drawn.some(r=>left<r.right&&right>r.left&&top<r.bottom&&bottom>r.top);
    });
    if (!place) continue;
    const [cx,cy] = place;
    drawn.push({...label,x:cx,y:cy,left:cx-w/2,right:cx+w/2,top:cy-h/2,bottom:cy+h/2,anchor:[x,y]});
  }
  return drawn;
}
export const shanghaiName = '上海市';
const isChongming = feature => feature.properties.adcode===310151;
export function shanghaiDistricts(boundaries,includeChongming=true){
  return boundaries.features.filter(feature=>feature.properties.province===shanghaiName&&(includeChongming||!isChongming(feature)));
}
const districtPolygons = new WeakMap();
export function shanghaiMapPlaces(boundaries,places,includeChongming=true){
  if(includeChongming)return places;
  const district=boundaries.features.find(isChongming);
  if(!district)return places;
  if(!districtPolygons.has(district)){
    districtPolygons.set(district,projectPolygons(polygons(district),wgsPoint));
  }
  const rings=districtPolygons.get(district);
  return places.filter(({lon,lat})=>!containsPoint(rings,lon,lat));
}
export function shanghaiMetroLayers(landmarks){
  const metro=landmarks.metro||[];
  const layers=metro.flatMap(({name,color,lines,railway})=>railway?[
    {name,color:'#fff',lines,railway},
    {name,color,lines,railway,dashArray:[6,6]},
  ]:[{name,color,lines}]);
  const sharedPaths=new Map();
  for(const line of metro){
    if(!line.sharedLines.length)continue;
    const key=JSON.stringify(line.sharedLines);
    if(!sharedPaths.has(key))sharedPaths.set(key,[]);
    sharedPaths.get(key).push(line);
  }
  for(const routes of sharedPaths.values()){
    const name=routes.map(route=>route.name).join('、')+(routes.length>1?'共线':'');
    // A solid underlay shows through the second color's dashes on Canvas and SVG.
    routes.forEach(({color,sharedLines},i)=>layers.push({
      name,color,lines:sharedLines,shared:true,dashArray:i===0?undefined:[6,6]
    }));
  }
  return layers;
}
