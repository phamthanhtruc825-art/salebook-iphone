import {decode,fresh,validate} from './pricing.js';
import {applyOperation,preferences,project,validOperation} from './operations.js';

import {inNative,nativeCall} from './device.js';

const directory=new URL('./',location.href);
const cacheName='salebook-recovery-v1:'+directory.pathname;
const prefix=new URL('.salebook-recovery/',directory).href;
const keep=7;
let queue=Promise.resolve();
let lastTime=0;

export const recoveryAvailable=()=>'caches' in globalThis;

async function openRecovery() {
  if(!('caches' in globalThis))throw Error('当前入口不支持本机恢复点');
  return caches.open(cacheName);
}

async function snapshotKeys(cache) {
  return (await cache.keys()).filter(request=>request.url.startsWith(prefix))
    .sort((a,b)=>b.url.localeCompare(a.url));
}

export function prepareRecovery(book) {
  return book.entries.length?{count:book.entries.length,json:JSON.stringify(book)}:null;
}

export function saveRecovery(...points) {
  const job=queue.then(async()=>{
    if(!points.some(Boolean))return;
    const cache=await openRecovery();
    const keys=await snapshotKeys(cache);
    let latest=keys.length?await (await cache.match(keys[0]))?.text():null;
    const latestTime=Number(keys[0]?.url.slice(prefix.length,prefix.length+13));
    lastTime=Math.max(lastTime,latestTime || 0);
    for(const point of points){
      if(!point || latest===point.json)continue;
      lastTime=Math.max(Date.now(),lastTime+1);
      const id=lastTime+'-'+crypto.randomUUID();
      await cache.put(prefix+id,new Response(point.json,{headers:{
        'Content-Type':'application/json','X-SaleBook-Count':String(point.count)
      }}));
      latest=point.json;
    }
    const retained=await snapshotKeys(cache);
    await Promise.all(retained.slice(keep).map(request=>cache.delete(request)));
  });
  queue=job.catch(()=>{});
  return job;
}

export async function listRecovery() {
  const cache=await openRecovery();
  const keys=(await snapshotKeys(cache)).slice(0,keep);
  const points=await Promise.all(keys.map(async request=>{
    const id=request.url.slice(prefix.length);
    const count=Number((await cache.match(request))?.headers.get('X-SaleBook-Count'));
    const time=Number(id.slice(0,13));
    return count>0 && time>0?{id,time,count}:null;
  }));
  return points.filter(Boolean);
}

export async function readRecovery(id) {
  if(!/^\d{13}-[a-f\d-]{36}$/.test(id))throw Error('恢复点无效');
  const response=await (await openRecovery()).match(prefix+id);
  if(!response)throw Error('恢复点已轮换，请重新选择');
  return decode(await response.text());
}

export async function requestPersistentStorage() {
  const storage=navigator.storage;
  if(!storage?.persisted || !storage.persist)return false;
  return await storage.persisted() || await storage.persist();
}

const MAX_PHOTOS=12;
const photoOK=photo=>photo && typeof photo.label==='string' && photo.label.length<=72 &&
  typeof photo.id==='string' && /^[a-f0-9]{32}$/.test(photo.id) &&
  typeof photo.src==='string' && photo.src.length<=950000 &&
  /^data:image\/(?:jpeg|webp|png);base64,[a-z0-9+/=]+$/i.test(photo.src);
const empty=()=>({base:fresh(),revision:-1,pending:[],conflicts:[],desktop:false,lan:false,photos:[]});
const id=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('');
let db;
let syncing=false;
const scope=new URL('./',location.href).pathname;
const channel=typeof BroadcastChannel==='function'?new BroadcastChannel('sale-ledger:'+scope):null;
const key='ledger:'+scope;

export function openStorage() {
  if(inNative)return Promise.resolve();
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open('salebook-offline',1);
    request.onupgradeneeded=()=>request.result.createObjectStore('snapshots');
    request.onerror=()=>reject(request.error);
    request.onsuccess=()=>{db=request.result;resolve();};
  });
}

function initialize(state) {
  state.photos ??= [];
  if(state.lan===undefined){
    state.lan=false;
    // The classic phone PWA used an optimistic operation queue.
    state.local=project(state.base,state.pending);
  }
  return state;
}
let disk=Promise.resolve();
function storage(update) {
  if(inNative) {
    const operation=disk.then(async()=>{
      const state=initialize(await nativeCall('readLedger') ?? empty());
      if(update){update(state);await nativeCall('writeLedger',{state});}
      return state;
    });
    disk=operation.catch(()=>{});
    return operation;
  }
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('snapshots',update?'readwrite':'readonly');
    const store=tx.objectStore('snapshots');
    const request=store.get(key);
    let state, failure;
    request.onsuccess=()=>{
      try {
        state=initialize(request.result ?? empty());
        if (update) {
          update(state);
          store.put(state,key);
        }
      } catch (error) {failure=error;tx.abort();}
    };
    tx.onabort=()=>reject(failure || tx.error || Error('设备存储不可用'));
    tx.oncomplete=()=>resolve(state);
  });
}
export const uid=id;
export function subscribe(listener) {
  if (channel) channel.onmessage=listener;
}
async function notify(update) {
  let previous;
  const state=await storage(current=>{
    previous=prepareRecovery(snapshot(current).book);
    update(current);
  });
  const next=snapshot(state);
  // A successful ledger write remains valid even if the secondary store is full.
  const after=prepareRecovery(next.book);
  if(previous?.json!==after?.json){
    try{await saveRecovery(previous,after);}
    catch{next.recoveryFailed=true;}
  }
  channel?.postMessage('changed');
  return next;
}
function snapshot(state) {
  return {
    initialized:state.lan || !!state.local || state.revision>=0,
    book:state.lan?project(state.base,state.pending):state.local ?? project(state.base,state.pending),
    pending:state.lan?state.pending.length:0,
    lan:state.lan,
    photos:state.photos,
    conflicts:(state.lan?state.conflicts:[]).filter(x=>state.pending.some(op=>op.id===x.id)),
    desktop:state.desktop
  };
}
export async function localBook() {
  return snapshot(await storage());
}
export async function seedDesktop(book,revision) {
  validate(book);
  if(!Number.isSafeInteger(revision) || revision<0)throw Error('电脑账本版本无效');
  return notify(state=>{
    if(state.lan || state.local || state.revision>=0)return;
    state.base=book;
    state.revision=revision;
    state.local=structuredClone(book);
  });
}
export async function enqueue(operations) {
  const list=operations.map(op=>({...op,id:id()}));
  if (!list.every(validOperation)) throw Error('请检查金额与交易字段');
  return notify(state=>{
    if(state.lan)state.pending.push(...list);
    else{
      const book=state.local ?? project(state.base,state.pending);
      for(const op of list)if(!applyOperation(book,op,true))throw Error('交易无法保存');
      state.local=validate(book);
    }
  });
}
export async function setLAN(enabled) {
  return notify(state=>{
    if(state.lan===enabled)return;
    if(enabled){
      const book=state.local ?? project(state.base,state.pending);
      state.pending=difference(state.base,book);
      state.conflicts=[];
      delete state.local;
    }else state.local=project(state.base,state.pending);
    state.lan=enabled;
  });
}
function difference(before,after) {
  const prior=new Map(before.entries.map(entry=>[entry.id,entry]));
  const next=new Map(after.entries.map(entry=>[entry.id,entry]));
  const operations=[];
  for(const key of new Set([...prior.keys(),...next.keys()])){
    const old=prior.get(key) ?? null,entry=next.get(key) ?? null;
    if(JSON.stringify(old)!==JSON.stringify(entry))operations.push({id:id(),type:'entry',key,before:old,after:entry});
  }
  if(JSON.stringify(preferences(before))!==JSON.stringify(preferences(after))){
    operations.push({id:id(),type:'settings',before:preferences(before),after:preferences(after)});
  }
  return operations;
}
export async function restoreBackup(book,photos,restoreSettings) {
  validate(book);
  if(!Array.isArray(photos) || photos.length>MAX_PHOTOS || !photos.every(photoOK))throw Error('备份中的照片格式不正确');
  return notify(state=>{
    const original=snapshot(state).book;
    const present=new Set(original.entries.map(row=>row.id));
    const incoming=book.entries.filter(row=>!present.has(row.id));
    const merged={...original,...(restoreSettings?preferences(book):{}),entries:[...original.entries,...incoming]};
    validate(merged);
    const photoIDs=new Set(state.photos.map(photo=>photo.id));
    const extra=photos.filter(photo=>!photoIDs.has(photo.id));
    if(state.photos.length+new Set(extra.map(photo=>photo.id)).size>MAX_PHOTOS)throw Error('图库最多保存 12 张本机照片，请先整理后重试');
    for(const photo of extra)if(!photoIDs.has(photo.id)){state.photos.push(photo);photoIDs.add(photo.id);}
    if(state.lan)state.pending.push(...difference(original,merged));
    else state.local=merged;
  });
}
export async function addPhoto(photo) {
  if(!photoOK(photo))throw Error('照片过大或格式不受支持');
  return notify(state=>{
    if(state.photos.length>=MAX_PHOTOS)throw Error('图库最多保存 12 张本机照片');
    state.photos.push(photo);
  });
}
export async function removePhoto(photoId) {
  return notify(state=>{state.photos=state.photos.filter(photo=>photo.id!==photoId);});
}
export async function resolveConflict(conflict,keep) {
  return notify(state=>{
    const current=state.pending.find(op=>op.id===conflict.id);
    if (!current) return;
    if (keep) {
      // Reapply only the fields edited locally, then send against the newer baseline.
      const latest=conflict.latest;
      const rebased=current.type==='settings'
        ? {...fresh(),...latest}
        : {...fresh(),entries:latest?[latest]:[]};
      if (!applyOperation(rebased,current,true)) throw Error('无法安全合并，请先导出本地备份');
      current.before=latest;
      current.after=current.type==='settings'
        ? preferences(rebased)
        : rebased.entries[0] ?? null;
      current.id=id();
      if (!validOperation(current)) state.pending=state.pending.filter(op=>op!==current);
    } else {
      state.pending=state.pending.filter(op=>op.id!==conflict.id);
    }
    state.conflicts=state.conflicts.filter(x=>x.id!==conflict.id);
  });
}
export async function api(route,payload) {
  const response=await fetch('./api/'+route,{
    cache:'no-store',signal:AbortSignal.timeout(4000),
    ...(payload?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}:{})
  });
  if (!response.ok) throw Error('电脑端暂不可用');
  return response.json();
}
export async function sync() {
  if (syncing) return null;
  syncing=true;
  try {
    const state=await storage();
    if(!state.lan)return null;
    const operations=state.pending.slice(0,100);
    const remote=operations.length
      ? await api('sync',{operations})
      : await api('book?v='+state.revision);
    return await notify(local=>{
      if (!local.lan)return;
      if (remote.book && remote.revision>=local.revision) {
        local.base=remote.book;
        local.revision=remote.revision;
      }
      const completed=new Set(remote.accepted ?? []);
      local.pending=local.pending.filter(op=>!completed.has(op.id));
      local.conflicts=remote.conflicts ?? local.conflicts;
      local.desktop=remote.desktop;
    });
  } finally {syncing=false;}
}
