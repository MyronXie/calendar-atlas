import { canonCountry } from './country-names.js';
import { shortRegionName } from './geo.js';
import { search } from './place-name.js';

const municipalities = new Set(['北京市', '天津市', '上海市', '重庆市']);

export function municipality(name) {
 return municipalities.has(name);
}

export function cityProvince(name) {
 return municipality(name) || name === '香港特别行政区' || name === '澳门特别行政区';
}

export function regionPathKey(level, { country, province, city, district }) {
 const names = [canonCountry(country), province, city, district];
 const depth = { country: 1, province: 2, city: 3, district: 4 }[level];
 return depth && names[depth - 1] ? JSON.stringify(names.slice(0, depth).map(search)) : '';
}

export function regionKey(level, region = {}) {
 const code = region[level + 'Code'];
 return code ? 'cn:' + code : regionPathKey(level, region);
}

export function regionLabel(level, point, name = point[level]) {
 const parent =
  level === 'city' ? point.province || point.country : level === 'province' ? point.country : '';
 return parent && parent !== name ? name + '（' + parent + '）' : name;
}

export function matchesRegion(level, id, region) {
 return Boolean(region && (regionKey(level, region) === id || regionPathKey(level, region) === id));
}

export function createAdminIndex(provinces, cities) {
 const nodes = new Map();
 const provincesByName = new Map();
 const citiesByPath = new Map();
 const cityAliases = new Map();

 for (const p of provinces) {
  if (!/^\d{6}$/.test(p.adcode) || !p.center) continue;
  const region = {
   country: '中国',
   province: p.name,
   provinceCode: String(p.adcode),
   ...(cityProvince(p.name) ? { city: p.name, cityCode: String(p.adcode) } : {}),
   lat: p.center?.[1],
   lon: p.center?.[0],
   precision: 'province',
  };
  nodes.set(String(p.adcode), region);
  provincesByName.set(search(p.name), region);
  provincesByName.set(search(shortRegionName(p.name)), region);
 }
 for (const p of cities) {
  if (p.level !== 'city' || !/^\d{6}$/.test(p.adcode)) continue;
  const province = nodes.get(String(p.parent?.adcode)) || provincesByName.get(search(p.province));
  if (!province) continue;
  const region = {
   country: province.country,
   province: province.province,
   provinceCode: province.provinceCode,
   city: p.name,
   cityCode: String(p.adcode),
   lat: p.center?.[1],
   lon: p.center?.[0],
   precision: 'city',
  };
  nodes.set(String(p.adcode), region);
  citiesByPath.set(regionPathKey('city', region), region);
  const alias = regionPathKey('city', { ...region, city: shortRegionName(p.name) });
  cityAliases.set(alias, cityAliases.has(alias) ? null : region);
 }
 for (const p of cities) {
  if (p.level !== 'district') continue;
  const parent = [p.parent?.adcode, ...(p.acroutes || []).slice().reverse()]
   .map((code) => nodes.get(String(code)))
   .find(Boolean);
  if (!parent) continue;
  const region = { ...parent, district: p.name, districtCode: String(p.adcode) };
  nodes.set(String(p.adcode), region);
  if (parent.city) citiesByPath.set(regionPathKey('city', { ...parent, city: p.name }), region);
 }

 function fromCode(value) {
  const code = String(value ?? '').trim();
  if (!/^\d{6}$/.test(code)) return null;
  const exact = nodes.get(code);
  if (exact) return exact;
  // District boundaries are missing for many prefectures. Only use a real
  // prefecture at that prefix, never a synthetic city for province-administered counties.
  const city = nodes.get(code.slice(0, 4) + '00');
  return (city?.precision === 'city' ? city : null) || nodes.get(code.slice(0, 2) + '0000') || null;
 }

 function fromNames({ country, province, city }) {
  const national = canonCountry(country);
  if (national && !['中国', '中国香港', '中国澳门', '中国台湾'].includes(national)) return null;
  const parent = provincesByName.get(search(province || city));
  if (!parent || (national && national !== '中国' && shortRegionName(parent.province) !== national.slice(2)))
   return null;
  if (!city || (parent.city && search(shortRegionName(city)) === search(shortRegionName(parent.city))))
   return parent;
  const path = regionPathKey('city', { ...parent, city });
  return citiesByPath.get(path) ?? cityAliases.get(path) ?? null;
 }

 function resolve(place) {
  const coded = fromCode(place.adcode);
  if (coded) {
   const national = canonCountry(place.country);
   const provinceMatches =
    !place.province || provincesByName.get(search(place.province))?.provinceCode === coded.provinceCode;
   const countryMatches =
    !national || national === coded.country || national === '中国' + shortRegionName(coded.province);
   if (provinceMatches && countryMatches) {
    if (!place.city) return coded;
    if (coded.city && fromNames({ ...place, province: coded.province })?.cityCode === coded.cityCode)
     return coded;
   }
  }
  return fromNames(place);
 }

 return { fromCode, resolve };
}
