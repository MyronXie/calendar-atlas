// Shared search normalization, place alias fields and lazy pinyin readiness used
// by event filters, place search, excluded-place checks and the command palette.
import { ensureFuzzy, isReady, matchPinyin, matchText } from './fuzzy.js';

export { matchPinyin, matchText };

export function normalizeSearchText(value) {
 return String(value ?? '')
  .normalize('NFKC')
  .trim()
  .toLowerCase();
}

export function placeSearchTerms(name, place = {}) {
 return [name, place.address, place.aliases].filter(Boolean);
}

export function matchesSearchText(text, query, fuzzyMatch = null) {
 const needle = normalizeSearchText(query);
 if (!needle) return true;
 if (normalizeSearchText(text).includes(needle)) return true;
 return Boolean(fuzzyMatch?.(text, needle));
}

export function createSearchFuzzy(onReady) {
 let pending = false;
 return {
  ensure() {
   if (isReady() || pending) return;
   pending = true;
   ensureFuzzy()
    .then(
     () => {
      pending = false;
      if (isReady()) onReady?.();
     },
     () => {
      pending = false;
     },
    )
    .catch(() => {
     pending = false;
    });
  },
  match(text, query) {
   return matchText(text, query);
  },
 };
}
