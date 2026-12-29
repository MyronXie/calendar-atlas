import assert from 'node:assert/strict';
import {core,branchOf,coreSim,parseDateYY,daysBetween,fmtKey,todayStr} from '../tools/place-common.mjs';
import {fmtDate} from '../lib/place-dates.js';

assert.equal(coreSim('星巴克','星巴克'),1);
assert.ok(coreSim('星巴克','麦当劳')<0.2);
assert.ok(branchOf('星巴克（上海南京东路店）').includes('上海'));
assert.equal(branchOf('星巴克'),'');
assert.equal(core('星巴克（上海店）'),core('星巴克'));

const date=parseDateYY('24/01/02');
assert.equal(date.getFullYear(),2024);
assert.equal(date.getMonth(),0);
assert.equal(date.getDate(),2);
assert.equal(parseDateYY('bad'),null);

assert.equal(daysBetween(new Date(2024,0,1),new Date(2024,0,3)),2);
assert.equal(fmtKey(240102),'24/01/02');
const localDay = new Date(2024, 0, 2, 0, 30);
assert.equal(todayStr(localDay), '24/01/02');
assert.equal(fmtDate(localDay), '24/01/02');
assert.equal(todayStr(localDay), fmtDate(localDay));
console.log('place-common helpers ok');
