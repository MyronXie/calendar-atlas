// Pure map geometry/label helpers: province capitals table and polygon label points.
import { geometryPolygons } from '../lib/geo.js';
import polylabel from '../vendor/polylabel.mjs';

export const CAPITALS = {
 北京市: '北京市',
 天津市: '天津市',
 河北省: '石家庄市',
 山西省: '太原市',
 内蒙古自治区: '呼和浩特市',
 辽宁省: '沈阳市',
 吉林省: '长春市',
 黑龙江省: '哈尔滨市',
 上海市: '上海市',
 江苏省: '南京市',
 浙江省: '杭州市',
 安徽省: '合肥市',
 福建省: '福州市',
 江西省: '南昌市',
 山东省: '济南市',
 河南省: '郑州市',
 湖北省: '武汉市',
 湖南省: '长沙市',
 广东省: '广州市',
 广西壮族自治区: '南宁市',
 海南省: '海口市',
 重庆市: '重庆市',
 四川省: '成都市',
 贵州省: '贵阳市',
 云南省: '昆明市',
 西藏自治区: '拉萨市',
 陕西省: '西安市',
 甘肃省: '兰州市',
 青海省: '西宁市',
 宁夏回族自治区: '银川市',
 新疆维吾尔自治区: '乌鲁木齐市',
 台湾省: '台北市',
 香港特别行政区: '香港',
 澳门特别行政区: '澳门',
};
export const MUNI = ['北京市', '上海市', '天津市', '重庆市'];

export function createMapGeometry({ getChina, getCityBoundaries }) {
 const labelPtCache = new WeakMap();
 function labelPoint(f) {
  if (f && labelPtCache.has(f)) return labelPtCache.get(f);
  let res = null;
  try {
   const polys = geometryPolygons(f.geometry);
   if (!polys.length) return null;
   let best = null,
    bestA = -1;
   for (const poly of polys) {
    const r = poly[0];
    if (!r || !r.length) continue;
    let minx = 1e9,
     maxx = -1e9,
     miny = 1e9,
     maxy = -1e9;
    for (const pt of r) {
     if (pt[0] < minx) minx = pt[0];
     if (pt[0] > maxx) maxx = pt[0];
     if (pt[1] < miny) miny = pt[1];
     if (pt[1] > maxy) maxy = pt[1];
    }
    const a = (maxx - minx) * (maxy - miny);
    if (a > bestA) {
     bestA = a;
     best = { poly, minx, maxx, miny, maxy };
    }
   }
   if (!best) return null;
   const [x, y] = polylabel(best.poly, 0.002);
   if (Number.isFinite(x) && Number.isFinite(y)) res = [y, x];
  } catch {}
  if (f) labelPtCache.set(f, res);
  return res;
 }
 function capitalCoord(prov) {
  if (MUNI.includes(prov)) {
   const cf = (getChina()?.features || []).find((f) => f.properties.name === prov);
   return cf && cf.properties.center ? [cf.properties.center[1], cf.properties.center[0]] : null;
  }
  const cap = CAPITALS[prov];
  if (!cap) return null;
  const cityBoundaries = getCityBoundaries();
  if (!cityBoundaries) return null;
  const f = cityBoundaries.features.find((x) => x.properties.name === cap && x.properties.province === prov);
  return f && f.properties.center ? [f.properties.center[1], f.properties.center[0]] : null;
 }
 return { labelPoint, capitalCoord };
}
