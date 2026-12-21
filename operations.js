import {fresh,isEntry,preferencesValid} from './pricing.js';
import {CUSTOM_TARGETS,presetAmounts} from './catalog.js';

const settingsKeys=['targets','customTargets','rates','defaults','customPresets'];

export function preferences(book) {
  return {
    targets:book.targets, customTargets:book.customTargets ?? [...CUSTOM_TARGETS],
    rates:book.rates, defaults:book.defaults ?? fresh().defaults, customPresets:presetAmounts(book)
  };
}

export function validOperation(op) {
  if (!op || !/^[a-f0-9]{32}$/.test(op.id)) return false;
  if (op.type === 'settings') {
    return preferencesValid(op.before) && preferencesValid(op.after);
  }
  return op.type === 'entry' && /^[a-f0-9]{32}$/.test(op.key) &&
    [op.before,op.after].every(x=>x===null || (isEntry(x) && x.id===op.key)) && !!(op.before || op.after);
}

function equal(a,b) {
  if (a===b) return true;
  if (a==null || b==null || typeof a!=='object' || typeof b!=='object') return false;
  const keys=Object.keys(a);
  return keys.length===Object.keys(b).length && keys.every(k=>Object.hasOwn(b,k) && equal(a[k],b[k]));
}

function mergeFields(current,before,after,keys,force) {
  const merged={...current};
  for (const key of keys) {
    if (equal(before[key],after[key])) continue;
    if (!force && !equal(current[key],before[key]) && !equal(current[key],after[key])) return null;
    if (after[key]===undefined) delete merged[key];
    else merged[key]=after[key];
  }
  return merged;
}

// Same-operation retries are idempotent. Concurrent edits to different fields merge.
export function applyOperation(book,op,force=false) {
  if (op.type==='settings') {
    const before=preferences(op.before);
    const after=preferences(op.after);
    const prefs=mergeFields(preferences(book),before,after,settingsKeys,force);
    if (!prefs) return false;
    Object.assign(book,prefs);
    return true;
  }
  const index=book.entries.findIndex(item=>item.id===op.key);
  const current=index<0 ? null : book.entries[index];
  const {before}=op;
  let {after}=op;
  // An editor from the previous PWA release doesn't submit the new fields.
  if (before && after && !Object.hasOwn(after,'brand') && !Object.hasOwn(after,'color')) {
    const missing={brand:before.brand,color:before.color};
    if (after.kind==='custom') {
      missing.baseQuote=before.baseQuote;
      if (before.specs)missing.specs=Object.fromEntries(Object.entries(before.specs).filter(([key])=>Object.hasOwn(after.parts,key)));
      if (before.partQuotes)missing.partQuotes=Object.fromEntries(Object.entries(before.partQuotes).filter(([key])=>Object.hasOwn(after.parts,key)));
    }
    after={...after,...Object.fromEntries(Object.entries(missing).filter(([,value])=>value!==undefined))};
  }
  if (equal(current,after)) return true;
  let applied=after;
  if (current && before && after) {
    applied=mergeFields(current,before,after,new Set([...Object.keys(before),...Object.keys(after)]),force);
    if (!applied || !isEntry(applied)) return false;
  } else if (!force && !equal(current,before)) return false;
  if (index>=0) book.entries.splice(index,1);
  if (applied) book.entries.push(applied);
  return true;
}

export function project(base,pending) {
  const book=structuredClone(base);
  for (const op of pending) applyOperation(book,op,true);
  return book;
}
