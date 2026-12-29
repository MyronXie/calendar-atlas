import { runtime } from './runtime.js';

const isClosed = (v) => String(v || '').toLowerCase() === 'no';

export function createPlaceEditor({
 $,
 normalizePlace,
 getBaseCoords,
 validCoord,
 isMainland,
 defaultPlaceDatum,
 getRegionAuto,
 setRegionAuto,
 getCsvVersion,
 setEditingVersion,
 inferRegion,
 regionFromAddress,
 toWgs,
}) {
 function fillAddressRegions() {
  const form = $('editform');
  const address = form.elements.address.value;
  if (!address.trim()) return;
  let fallback = {};
  if (
   runtime.world &&
   runtime.china &&
   validCoord({ lat: form.elements.lat.value, lon: form.elements.lon.value })
  ) {
   const [lat, lon] = toWgs(+form.elements.lat.value, +form.elements.lon.value, form.elements.datum.value);
   fallback = inferRegion(lat, lon);
  }
  const inferred = regionFromAddress(
   address,
   runtime.cities,
   runtime.china?.features.map((feature) => feature.properties.name) || [],
   fallback,
  );
  const regionAuto = getRegionAuto();
  for (const key of ['country', 'province', 'city']) {
   const value = inferred[key] || '';
   if (!form.elements[key].value || form.elements[key].value === regionAuto[key])
    form.elements[key].value = value;
   regionAuto[key] = value;
  }
 }

 function edit(name = '') {
  setEditingVersion(getCsvVersion());
  setRegionAuto({});
  $('editerror').textContent = '';
  const original = getBaseCoords().get(normalizePlace(name));
  const place = original || {};
  const form = $('editform');
  for (const key of [
   'address',
   'country',
   'province',
   'city',
   'lat',
   'lon',
   'aliases',
   'type',
   'labels',
   'business_area',
  ])
   if (form.elements[key]) form.elements[key].value = place[key] || (key === 'type' ? 'other' : '');
  form.elements.location.value = original?.location || name;
  form.elements.location.readOnly = false;
  form.dataset.originalLocation = original?.location || '';
  form.elements.valid.value = isClosed(place.valid) ? 'no' : '';
  form.dataset.origValid = place.valid || '';
  form.elements.datum.value =
   place.datum ||
   (original && validCoord(place) && isMainland(+place.lat, +place.lon) ? defaultPlaceDatum : 'wgs84');
  fillAddressRegions();
  $('editor').showModal();
 }

 return { fillAddressRegions, edit };
}
