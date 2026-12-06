import assert from 'node:assert/strict';
import {ensureFuzzy,isReady,matchText} from '../ui/fuzzy.js';

await ensureFuzzy();
assert.ok(isReady(),'fuzzy libraries should load');
assert.equal(matchText('上海','shanghai'),true,'full pinyin');
assert.equal(matchText('上海','sh'),true,'pinyin initials');
assert.equal(matchText('上海','beijing'),false,'unrelated query');
assert.equal(matchText('Shanghai','shanghia'),true,'typo tolerance');
assert.equal(matchText('北京','',''),false,'empty query');
console.log('Fuzzy/pinyin matching: passed');
