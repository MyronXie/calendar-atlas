import assert from 'node:assert/strict';
import fs from 'node:fs';

const css = fs.readFileSync('style.css', 'utf8');
const doc = fs.readFileSync('docs/控件参数清单.md', 'utf8');

const props = new Map();
for (const m of css.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/g)) props.set(m[1], m[2].trim());

// Token values documented in docs/控件参数清单.md must match style.css.
const expected = {
 '--control-height': '36px',
 '--control-compact': '32px',
 '--touch-target': '44px',
 '--radius-xs': '4px',
 '--radius-sm': '6px',
 '--radius-md': '8px',
 '--radius-lg': '12px',
 '--radius-pill': '999px',
 '--dialog-width-base': '520px',
 '--dialog-width-sm': '380px',
 '--dialog-width-md': '480px',
 '--dialog-width-lg': '620px',
 '--dialog-width-xl': '760px',
 '--motion-feedback': '120ms',
 '--motion-indicator': '160ms',
 '--motion-panel': '175ms',
 '--motion-drawer': '180ms',
 '--motion-arrival': '240ms',
 '--motion-count': '480ms',
 '--ease-out': 'ease-out',
};
for (const [name, value] of Object.entries(expected)) {
 assert.equal(props.get(name), value, 'style.css token mismatch: ' + name);
}

// The doc must mention the same numbers / token names (guards doc drift).
for (const needle of [
 '36px', '32px', '44px', '4/6/8/12', '999px',
 '520/380/480/620/760px',
 '120ms', '160ms', '175ms', '180ms', '240ms', '480ms',
 '--motion-count', '--ease-out', '下拉框使用正文尺寸',
]) {
 assert.ok(doc.includes(needle), 'docs/控件参数清单.md missing: ' + needle);
}

console.log('docs consistency ok: ' + Object.keys(expected).length + ' tokens checked');
