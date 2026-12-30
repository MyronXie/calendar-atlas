// Scope switcher markup and focus return for details that replace their content.
export function detailScopeSummaryHtml(scopeHtml, rangeHtml) {
 return (
  '<div class="places-detail-summary">' +
  scopeHtml +
  '<p class="places-detail-counts places-detail-range">' +
  rangeHtml +
  '</p></div>'
 );
}

export function visitScopeSwitcherHtml(
 activeKey = 'current',
 {
  className = 'visit-scope',
  label = '到访范围',
  attribute = 'data-visit-scope',
  keyAttribute = 'data-visit-scope-key',
  indexed = false,
 } = {},
) {
 return (
  '<div class="' +
  className +
  '" role="group" aria-label="' +
  label +
  '">' +
  [
   ['current', '当前'],
   ['all', '全库'],
  ]
   .map(
    ([key, text], index) =>
     '<button type="button" ' +
     attribute +
     '="' +
     (indexed ? index : key) +
     '"' +
     (keyAttribute ? ' ' + keyAttribute + '="' + key + '"' : '') +
     ' aria-pressed="' +
     (key === activeKey) +
     '">' +
     text +
     '</button>',
   )
   .join('') +
  '</div>'
 );
}

function focusVisitScope(root, attribute = 'data-visit-scope') {
 root?.querySelector?.('[aria-pressed="true"][' + attribute + ']')?.focus?.({ preventScroll: true });
}

export function bindVisitScope(root, { attribute = 'data-visit-scope', keyAttribute = attribute, onChange }) {
 for (const button of root.querySelectorAll?.('[' + attribute + ']') || []) {
  button.onclick = () => {
   const key = button.getAttribute(keyAttribute);
   if (!key || button.getAttribute('aria-pressed') === 'true') return;
   onChange(key);
   focusVisitScope(root, attribute);
  };
 }
}
