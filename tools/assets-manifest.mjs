// Single source of truth for runtime static assets shared by the desktop server and mobile build.
export const runtimeLibFiles = [
 'lib/small-country-geometry.js',
 'lib/core.js',
 'lib/data-formats.js',
 'lib/date-format.js',
 'lib/place-name.js',
 'lib/geo.js',
 'lib/place-categories.js',
 'lib/country-names.js',
 'lib/organize.js',
 'lib/basemaps.js',
 'lib/filters.js',
 'lib/appearance.js',
 'lib/timeline.js',
 'lib/annual-review.js',
 'lib/annual-map-geometry.js',
 'lib/annual-national-map.js',
 'lib/annual-shanghai-map.js',
 'lib/map-shared.js',
 'lib/travel.js',
 'lib/visibility.js',
 'lib/trip-share.js',
 'lib/share-card.js',
 'lib/share-privacy.js',
 'lib/activity.js',
 'lib/admin-regions.js',
 'lib/calendar-import.js',
 'lib/aliases.js',
];
export const vendorAssets = [
 'vendor/leaflet.js',
 'vendor/leaflet.css',
 'vendor/leaflet.markercluster.js',
 'vendor/MarkerCluster.css',
 'vendor/leaflet-heat.js',
 'vendor/ical.min.js',
 'vendor/topojson-client.mjs',
 'vendor/pinyin-pro.mjs',
 'vendor/fuse.mjs',
 'vendor/polylabel.mjs',
 'vendor/tinyqueue.mjs',
];
export const dataAssets = [
 'data/world.topo.json',
 'data/china.topo.json',
 'data/city-boundaries.topo.json',
 'data/shanghai-landmarks.json',
];
export const iconAssets = [
 'assets/icons/favicon-32.png',
 'assets/icons/apple-touch-icon.png',
 'assets/icons/icon-192.png',
 'assets/icons/icon-512.png',
];
// Stylesheet files in cascade order; keep index.html link order, mobile build and precache in sync.
export const styleFiles = [
 'styles/base.css',
 'styles/controls.css',
 'styles/map-timeline.css',
 'styles/annual.css',
 'styles/dialogs.css',
 'styles/views.css',
 'styles/annual-review.css',
];
export const runtimeStaticFiles = new Set([
 'app.js',
 ...styleFiles,
 ...runtimeLibFiles,
 ...vendorAssets,
 ...iconAssets,
 ...dataAssets,
]);
