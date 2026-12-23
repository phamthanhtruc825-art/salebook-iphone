import {decode} from './pricing.js';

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
