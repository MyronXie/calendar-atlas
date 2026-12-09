import assert from 'node:assert/strict';
import { parseCSV, stringifyCSV, normalizeBlacklist, parseAtlasConfig } from '../lib/data-formats.js';
import { validCoord } from '../lib/core.js';
import { gcjToWgs, shortRegionName, containsPoint } from '../lib/geo.js';

// --- CSV: BOM / quoted comma / escaped quote / embedded newline / CRLF ---
const csv = '\uFEFFlocation,lat,lon,labels\r\n"A, B",31.2,121.4,"x""y"\r\n\r\n';
const parsed = parseCSV(csv);
assert.equal(parsed.places.length, 1);
assert.equal(parsed.places[0].location, 'A, B');
assert.equal(parsed.places[0].labels, 'x"y');
assert.throws(() => parseCSV('location,lat\nA,1\n'), /必要列/);
assert.throws(() => parseCSV('location,lat,lon\n"A,1,2\n'), /引号/);

// --- CSV round-trip with comma/quote/newline ---
const data = {
  headers: ['location', 'lat', 'lon', 'labels'],
  places: [{ location: 'A, "B"', lat: '1', lon: '2', labels: 'x\ny' }],
};
const round = parseCSV(stringifyCSV(data));
assert.equal(round.places[0].location, 'A, "B"');
assert.equal(round.places[0].labels, 'x\ny');
assert.match(stringifyCSV(data), /"A, ""B"""/);

// --- validCoord edges (null / whitespace must NOT be treated as 0,0) ---
assert.equal(validCoord({ lat: '31.2', lon: '121.4' }), true);
assert.equal(validCoord({ lat: 0, lon: 0 }), true);
assert.equal(validCoord({ lat: '', lon: '121' }), false);
assert.equal(validCoord({ lat: ' ', lon: ' ' }), false);
assert.equal(validCoord({ lat: null, lon: null }), false);
assert.equal(validCoord({ lat: '91', lon: '0' }), false);
assert.equal(validCoord({ lat: '0', lon: '181' }), false);
assert.equal(validCoord(null), false);

// --- geo helpers ---
const [wlat, wlon] = gcjToWgs(31.23, 121.47);
assert.ok(Math.abs(wlat - 31.23) < 0.01, 'gcj->wgs lat within ~0.01');
assert.ok(Math.abs(wlon - 121.47) < 0.02, 'gcj->wgs lon within ~0.02');
assert.deepEqual(gcjToWgs(10, 10), [10, 10]); // outside China unchanged
assert.equal(shortRegionName('上海市'), '上海');
assert.equal(shortRegionName('广西壮族自治区'), '广西');

// --- containsPoint: square with a hole ---
const outer = [
  [0, 0],
  [10, 0],
  [10, 10],
  [0, 10],
  [0, 0],
];
const hole = [
  [4, 4],
  [6, 4],
  [6, 6],
  [4, 6],
  [4, 4],
];
assert.equal(containsPoint([[outer]], 5, 5), true);
assert.equal(containsPoint([[outer]], 11, 5), false);
assert.equal(containsPoint([[outer, hole]], 5, 5), false); // inside hole => excluded
assert.equal(containsPoint([[outer, hole]], 1, 1), true);

// --- blacklist normalization ---
assert.throws(() => normalizeBlacklist([{ type: 'x', match_type: 'contains', value: 'a' }]), /类型无效/);
assert.throws(() => normalizeBlacklist([{ type: 'place', match_type: 'uid', value: 'a' }]), /类型无效/);
const nb = normalizeBlacklist([{ type: 'event', match_type: 'contains', value: ' A ', enabled: false }]);
assert.equal(nb[0].value, 'A');
assert.equal(nb[0].enabled, '0');
assert.equal(nb[0].reason, '');

// --- config parse: v2 grouped / v1 flat / missing throws ---
const cfg = parseAtlasConfig(
  JSON.stringify({
    version: 2,
    filters: { blacklist: [{ type: 'event', match_type: 'contains', value: 'x' }] },
    photos: { exclusions: [] },
  }),
);
assert.equal(cfg.blacklist.length, 1);
assert.equal(cfg.eventRules.length, 1);
assert.throws(() => parseAtlasConfig('{}'), /缺少黑名单/);

console.log(JSON.stringify({ csvEdges: 'passed', coordValidation: 'passed', geo: 'passed', config: 'passed', testDataOnly: true }));
