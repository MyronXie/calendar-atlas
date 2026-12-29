// Explicit alias normalization, conflict checks and reversible merges shared
// by the client and local stores. Original names are preserved in config.
import {compact as normalizeName} from './place-name.js';
import {splitLabels} from './place-categories.js';

const cleanName = (value) => String(value ?? '').trim();
const aliasArray = (value) => {
 if (Array.isArray(value)) return value.flatMap((item) => aliasArray(item));
 if (typeof value === 'string') return splitLabels(value);
 return splitLabels(String(value ?? ''));
};

export function normalizePartnerAliases(input) {
 if (input === undefined || input === null) return {};
 if (typeof input !== 'object' || Array.isArray(input)) throw Error('同伴别名格式无效');
 const errors = [];
 const entries = new Map();
 for (const [rawPrimary, rawAliases] of Object.entries(input)) {
  const primary = cleanName(rawPrimary);
  if (!primary) {
   errors.push('同伴主名称无效');
   continue;
  }
  if (primary.length > 200) {
   errors.push('同伴名称过长');
   continue;
  }
  if (entries.has(primary)) {
   errors.push('同伴别名冲突：主名重复 ' + primary);
   continue;
  }
  const seen = new Set([primary]);
  const aliases = [];
  for (const rawAlias of aliasArray(rawAliases)) {
   const alias = cleanName(rawAlias);
   if (!alias) continue;
   if (alias.length > 200) {
    errors.push('同伴别名过长');
    continue;
   }
   if (alias === primary) {
    errors.push('同伴别名冲突：' + primary + ' 不能作为自身别名');
    continue;
   }
   if (seen.has(alias)) continue;
   seen.add(alias);
   aliases.push(alias);
  }
  entries.set(primary, aliases);
 }
 const owners = new Map();
 for (const [primary, aliases] of entries) {
  for (const alias of aliases) {
   if (!owners.has(alias)) owners.set(alias, new Set());
   owners.get(alias).add(primary);
  }
 }
 for (const [alias, primaries] of owners) {
  if (primaries.size > 1) errors.push('同伴别名冲突：' + alias + ' 同时指向 ' + [...primaries].join('、'));
  if (entries.has(alias)) errors.push('同伴别名冲突：' + alias + ' 同时是独立主名');
 }
 // Chains through primary keys are rejected above; this also catches defensive
 // cycles if a mapping is ever extended to nested aliases.
 const next = new Map();
 for (const [primary, aliases] of entries) {
  for (const alias of aliases) if (entries.has(alias) && !next.has(alias)) next.set(alias, primary);
 }
 const visiting = new Set();
 const done = new Set();
 const walk = (node) => {
  if (done.has(node)) return false;
  if (visiting.has(node)) return true;
  visiting.add(node);
  const cycle = next.has(node) ? walk(next.get(node)) : false;
  visiting.delete(node);
  done.add(node);
  return cycle;
 };
 for (const primary of entries.keys()) {
  if (walk(primary)) {
   errors.push('同伴别名循环：' + primary);
   break;
  }
 }
 if (errors.length) throw Error([...new Set(errors)].join('；'));
 const output = {};
 for (const [primary, aliases] of entries) if (aliases.length) output[primary] = aliases;
 return output;
}

export function partnerResolveMap(aliases = {}) {
 const map = new Map();
 const normalized = normalizePartnerAliases(aliases);
 for (const [primary, list] of Object.entries(normalized)) {
  map.set(primary, primary);
  for (const alias of list) map.set(alias, primary);
 }
 return map;
}

export function resolvePartnerName(name, aliases = {}) {
 const normalized = aliases instanceof Map ? aliases : partnerResolveMap(aliases);
 return normalized.get(cleanName(name)) || name;
}

export function mergePartnerAliases(current, target, source) {
 const base = normalizePartnerAliases(current);
 const to = cleanName(target),
  from = cleanName(source);
 if (!to || !from) throw Error('同伴名称无效');
 if (to === from) throw Error('不能将同伴合并到自身');
 const ownerOf = (name) => {
  for (const [primary, aliases] of Object.entries(base)) if (aliases.includes(name)) return primary;
  return null;
 };
 const targetOwner = ownerOf(to);
 if (targetOwner === from) throw Error('同伴别名循环：' + to + ' 是 ' + from + ' 的别名');
 if (targetOwner) throw Error('同伴别名冲突：' + to + ' 已是 ' + targetOwner + ' 的别名');
 const sourceOwner = ownerOf(from);
 if (sourceOwner === to) throw Error('同伴别名冲突：' + from + ' 已是 ' + to + ' 的别名');
 if (sourceOwner) throw Error('同伴别名冲突：' + from + ' 已指向 ' + sourceOwner);
 const next = { ...base };
 const moved = next[from] || [];
 delete next[from];
 next[to] = [...(next[to] || []), ...moved, from];
 return normalizePartnerAliases(next);
}

export function removePartnerAlias(current, primary, alias) {
 const base = normalizePartnerAliases(current);
 const key = cleanName(primary),
  value = cleanName(alias);
 if (!base[key] || !base[key].includes(value)) throw Error('同伴别名不存在');
 const next = { ...base };
 next[key] = next[key].filter((item) => item !== value);
 if (!next[key].length) delete next[key];
 return normalizePartnerAliases(next);
}

export function normalizePlaceUpdate(places, update) {
 const rows = Array.isArray(places) ? places : [];
 if (!update || typeof update !== 'object') throw Error('地点更新无效');
 const requestedOriginal = cleanName(update.original_location ?? update.location);
 if (!requestedOriginal) throw Error('地点名称无效');
 const originalKey = normalizeName(requestedOriginal);
 const existing = rows.find((row) => normalizeName(row.location) === originalKey) || null;
 if (update.original_location !== undefined && !existing && normalizeName(update.original_location) !== normalizeName(update.location))
  throw Error('原地点不存在：' + requestedOriginal);
 const oldLocation = existing?.location || requestedOriginal;
 const location = cleanName(update.location ?? oldLocation);
 const locationKey = normalizeName(location);
 if (!location || !locationKey) throw Error('地点名称无效');
 if (location.length > 1000) throw Error('地点名称过长');
 const others = rows.filter((row) => row !== existing);
 if (others.some((row) => normalizeName(row.location) === locationKey))
  throw Error('地点主名冲突：' + location + ' 已存在');
 const renamed = Boolean(existing) && normalizeName(oldLocation) !== locationKey;
 let rawAliases =
  update.aliases !== undefined ? update.aliases : existing?.aliases ?? '';
 rawAliases = aliasArray(rawAliases);
 if (renamed) {
  rawAliases = rawAliases.filter((item) => normalizeName(item) !== locationKey);
  if (normalizeName(oldLocation) !== locationKey) rawAliases.push(oldLocation);
 } else if (rawAliases.some((item) => normalizeName(item) === locationKey)) {
  throw Error('别名不能与地点主名相同');
 }
 const aliases = [];
 const seen = new Set([locationKey]);
 for (const raw of rawAliases) {
  const alias = cleanName(raw);
  if (!alias) continue;
  const key = normalizeName(alias);
  if (!key) continue;
  if (key === locationKey) throw Error('别名不能与地点主名相同');
  if (seen.has(key)) continue;
  for (const row of others) {
   if (normalizeName(row.location) === key)
    throw Error('地点别名冲突：' + alias + ' 与地点「' + row.location + '」的主名相同');
   for (const otherAlias of splitLabels(row.aliases)) {
    if (normalizeName(otherAlias) === key)
     throw Error('地点别名冲突：' + alias + ' 同时指向「' + location + '」和「' + row.location + '」');
   }
  }
  seen.add(key);
  aliases.push(alias);
 }
 const output = { ...update, location, aliases: aliases.join('；') };
 if (existing) output.original_location = existing.location;
 else delete output.original_location;
 return output;
}
