// Shared runtime state (browser-only). Migrated gradually from app.js module-level lets.
export const runtime = {
 // Map domain
 overviewLevel: '',
 domesticLevel: 'province',
 allCityBorders: false,
 highlightCityProvinces: false,
 // Timeline domain
 timeMode: 'overview',
 overviewUnit: 'month',
 selectedRange: [],
 timelineYearsDirty: true,
 timelineKey: '',
 // Events / filters domain
 activeCriteria: [],
 appliedCriteria: [],
 draftCriterion: null,
 filteredView: null,
 eventRows: [],
 countedRows: null,
 // Theme domain
 currentTheme: 'green',
 nightPref: 'auto',
 nightMode: false,
 // Geo objects
 points: [],
 cities: [],
 world: null,
 china: null,
 cityBoundaries: null,
 cityBoundaryParts: new Map(),
};
