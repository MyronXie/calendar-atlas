// Empty-state helpers. Reuses the inline SVG icon library from index.html.
export function emptyState({ icon = 'event', text = '', action = '', role = '' } = {}) {
 const glyph = icon
  ? '<svg class="empty-icon" aria-hidden="true"><use href="#icon-' + icon + '"/></svg>'
  : '';
 return (
  '<div class="empty"' +
  (role ? ' role="' + role + '"' : '') +
  '>' +
  glyph +
  '<span>' +
  text +
  '</span>' +
  (action || '') +
  '</div>'
 );
}
