// Shared inline icon and round icon-button builders used by lists, dialogs and
// maps. Keeping the markup in one place preserves accessible names and the
// visual contract of .round-control across events, places, trips and review.
import { escape as E } from '../lib/core.js';

export function entityIcon(kind, extraClass = '') {
 return (
  '<svg class="entity-icon ' +
  extraClass +
  '" width="16" height="16" aria-hidden="true"><use href="#icon-' +
  kind +
  '"/></svg>'
 );
}

export function roundControlButton({
 icon,
 label,
 title = label,
 className = 'round-control',
 attrs = '',
 iconClass = '',
 pressed = null,
 disabled = false,
} = {}) {
 return (
  '<button type="button"' +
  (className ? ' class="' + E(className) + '"' : '') +
  (attrs ? ' ' + attrs : '') +
  ' aria-label="' +
  E(label) +
  '"' +
  (title ? ' title="' + E(title) + '"' : '') +
  (pressed === null ? '' : ' aria-pressed="' + Boolean(pressed) + '"') +
  (disabled ? ' disabled' : '') +
  '>' +
  entityIcon(icon, iconClass) +
  '</button>'
 );
}
