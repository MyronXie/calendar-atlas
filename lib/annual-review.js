// Annual-review map drawing facade. Shared geometry, national/overseas and
// Shanghai painters live in focused modules while public exports stay stable.
export {
 cityKey,
 mapAttribution,
 layoutMapLabels,
 shanghaiName,
 shanghaiDistricts,
 shanghaiCoreDistricts,
 shanghaiCoreAnchors,
 shanghaiCorePlaces,
 shanghaiViewDistricts,
 shanghaiMapPlaces,
 shanghaiMetroLayers,
} from './map-shared.js';
export { drawAnnualMap, drawNationalFootprintMap, drawOverseasFootprintMap } from './annual-national-map.js';
export { drawShanghaiMap } from './annual-shanghai-map.js';
