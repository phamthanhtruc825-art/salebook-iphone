const bridge=globalThis.webkit?.messageHandlers?.saleBook;
export const inNative=!!bridge;
export const nativeCall=(action,payload={})=>bridge.postMessage({action,...payload});
const limits=new Set([
  'salebook.vehicle-memory.v1','salebook.rates.recent','salebook.parts.recent',
  'salebook.draft.normal','salebook.draft.custom','sales.draft.normal','sales.draft.custom',
  'salebook.theme','salebook.art','salebook.hide-finance'
]);
const prefs=new Map();
let io=Promise.resolve();

export async function loadPreferences() {
  if(!bridge)return;
  const stored=await nativeCall('readPreferences');
  for(const [key,value] of Object.entries(stored ?? {})) {
    if(limits.has(key) && typeof value==='string')prefs.set(key,value);
  }
}
export function readPreference(key) {
  if(bridge)return prefs.get(key) ?? null;
  try{return localStorage.getItem(key);}catch{return null;}
}
export function storePreference(key,value) {
  if(!limits.has(key) || typeof value!=='string')return;
  if(bridge){
    prefs.set(key,value);
    io=io.catch(()=>{}).then(()=>nativeCall('writePreference',{key,value}));
    io.catch(()=>{}); // Surface errors when exporting or applying an update.
  }else localStorage.setItem(key,value);
}
export function exportPreferences() {
  return Object.fromEntries([...limits].flatMap(key=>{
    const value=readPreference(key);
    return value==null?[]:[[key,value]];
  }));
}
function combineMemory(before,value) {
  try{
    const original=JSON.parse(before),incoming=JSON.parse(value);
    if(!incoming?.terms || !incoming?.removed)return before;
    if(!original?.terms || !original?.removed)return value;
    const norm=word=>word.normalize('NFKC').trim().toLocaleLowerCase();
    const merged={terms:{},removed:{}};
    for(const field of ['brand','title','color']){
      const removed=new Set([...(incoming.removed[field] ?? []),...(original.removed[field] ?? [])]);
      const known=new Set();
      merged.removed[field]=[...removed].slice(0,160);
      merged.terms[field]=[...(incoming.terms[field] ?? []),...(original.terms[field] ?? [])].filter(item=>{
        if(typeof item?.value!=='string' || typeof item.brand!=='string')return false;
        const name=norm(item.value);
        const key=JSON.stringify([name,norm(item.brand)]);
        if(known.has(key) || removed.has(name))return false;
        known.add(key);
        return true;
      }).slice(0,160);
    }
    return JSON.stringify(merged);
  }catch{return before ?? value;}
}
export async function importPreferences(values) {
  const known=Object.entries(values ?? {}).filter(([key,value])=>limits.has(key) && typeof value==='string' && value.length<=300000);
  for(const [key,value] of known){
    const previous=readPreference(key);
    const merged=key==='salebook.vehicle-memory.v1' && previous?combineMemory(previous,value):value;
    storePreference(key,merged);
  }
  await flushPreferences();
}
export const flushPreferences=()=>io;

export function download(filename,content,type) {
  const link=document.createElement('a');
  const blob=content instanceof Blob ? content : new Blob([content],{type});
  link.href=URL.createObjectURL(blob);
  link.download=filename;
  document.body.append(link);
  link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(link.href),60000);
}
export async function shareFile(filename,content,type) {
  const file=new File([content],filename,{type});
  if(bridge){
    const base64=await new Promise((resolve,reject)=>{
      const reader=new FileReader();
      reader.onerror=()=>reject(reader.error);
      reader.onload=()=>resolve(String(reader.result).split(',')[1]);
      reader.readAsDataURL(file);
    });
    await nativeCall('share',{filename,base64});
    return;
  }
  if(navigator.canShare?.({files:[file]})){
    try{await navigator.share({files:[file]});return;}
    catch(error){if(error.name==='AbortError')return;}
  }
  download(filename,file,type);
}
