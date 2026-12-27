// Single source of truth for runtime static assets shared by the desktop server and mobile build.
export const runtimeLibFiles=[
 'lib/small-country-geometry.js',
 'lib/core.js','lib/data-formats.js','lib/place-name.js','lib/geo.js','lib/place-categories.js','lib/country-names.js',
 'lib/organize.js','lib/basemaps.js','lib/filters.js','lib/appearance.js','lib/timeline.js','lib/annual-review.js','lib/map-shared.js',
 'lib/travel.js','lib/visibility.js','lib/trip-share.js','lib/share-card.js','lib/activity.js','lib/admin-regions.js',
];
export const vendorAssets=[
 'vendor/leaflet.js','vendor/leaflet.css','vendor/leaflet.markercluster.js','vendor/MarkerCluster.css',
 'vendor/leaflet-heat.js','vendor/ical.min.js','vendor/topojson-client.mjs','vendor/pinyin-pro.mjs','vendor/fuse.mjs','vendor/polylabel.mjs','vendor/tinyqueue.mjs',
];
export const dataAssets=['data/world.topo.json','data/china.topo.json','data/city-boundaries.topo.json','data/shanghai-landmarks.json'];
export const iconAssets=['assets/icons/favicon-32.png','assets/icons/apple-touch-icon.png','assets/icons/icon-192.png','assets/icons/icon-512.png'];
export const runtimeStaticFiles=new Set(['app.js','style.css',...runtimeLibFiles,...vendorAssets,...iconAssets,...dataAssets]);
