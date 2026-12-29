import { createAnnualStats } from './annual-stats.js';
import { createAnnualMapData } from './annual-map-data.js';

// Unified annual-review data facade: composes the period/aggregation statistics
// module with map data preparation while preserving the original public API.
export function createAnnualData({
 $,
 ensureTimelineYears,
 ensureTimeline,
 expand,
 applyRules,
 getSource,
 getTimelineEvents,
 getYearBounds,
 getRules,
 getChina,
 getCityBoundaries,
 getBaseCoords,
 pos,
 getAvailableYears,
 activityStats,
 getNow = () => new Date(),
}) {
 let mapData;
 const stats = createAnnualStats({
  $,
  ensureTimelineYears,
  ensureTimeline,
  expand,
  applyRules,
  getSource,
  getTimelineEvents,
  getYearBounds,
  getRules,
  getBaseCoords,
  pos,
  getAvailableYears,
  activityStats,
  getNow,
  placeNeedsWorld: (name) => mapData.placeNeedsWorld(name),
 });
 mapData = createAnnualMapData({
  getChina,
  getCityBoundaries,
  getBaseCoords,
  pos,
  getTimelineEvents,
  getYearBounds,
  getNow,
  reviewEvents: stats.reviewEvents,
 });
 function annualStats(period, withMaps = true) {
  return annualResult(period, withMaps).report;
 }
 function annualReport(period, withMaps = true) {
  return annualResult(period, withMaps);
 }
 function annualResult(period, withMaps = true) {
  const entry = stats.annualEntry(period);
  return {
   report: withMaps ? mapData.attachAnnualMaps(entry, period) : entry.summary,
   rows: entry.rows,
   previousRows: entry.yoyPreviousRows || [],
  };
 }
 return {
  annualYears: stats.annualYears,
  renderAnnualYearSelect: stats.renderAnnualYearSelect,
  reviewEvents: stats.reviewEvents,
  reviewPeriod: stats.reviewPeriod,
  previousReviewYear: stats.previousReviewYear,
  annualVisits: mapData.annualVisits,
  annualStats,
  annualReport,
  reviewTopPlaces: stats.reviewTopPlaces,
 };
}
