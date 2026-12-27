import assert from 'node:assert/strict';
import {ensureFuzzy,isReady,matchText} from '../ui/fuzzy.js';

await ensureFuzzy();
assert.ok(isReady(),'fuzzy libraries should load');
assert.equal(matchText('上海','shanghai'),true,'full pinyin');
assert.equal(matchText('上海','sh'),true,'pinyin initials');
assert.equal(matchText('上海','beijing'),false,'unrelated query');
assert.equal(matchText('Shanghai','shanghia'),false,'no approximate spelling');
assert.equal(matchText('上海','生活'),false,'Chinese text does not match shared initials');
assert.equal(matchText('上海博物馆','上馆'),false,'no scattered characters');
assert.equal(matchText('上海博物馆','博物 上海'),true);
assert.equal(matchText('上海博物馆','博物 广州'),false);
assert.equal(matchText('上海博物馆','sh 博物'),true);
assert.equal(matchText('北京','',''),false,'empty query');
console.log('Fuzzy/pinyin matching: passed');
