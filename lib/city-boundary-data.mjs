export function cityBoundaryIndex(data){
 const items=data.type==='Topology'?data.objects.boundaries.geometries:data.features;
 return items.map(({properties:{adcode,name,province,center,level,parent,acroutes}})=>
  ({adcode,name,province,center,level,parent,acroutes}));
}

export function partitionCityBoundaries({features}){
 const provinces=new Map();
 for(const feature of features){
  const {adcode}=feature.properties;
  const code=String(adcode).slice(0,2);
  if(!provinces.has(code))provinces.set(code,{type:'FeatureCollection',features:[]});
  provinces.get(code).features.push(feature);
 }
 return provinces;
}
