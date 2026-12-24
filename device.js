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

// Cloud backups use a dedicated private repository. GitHub receives only the
// encrypted envelope. Connection credentials are separate from app preferences.
const cloudFolder='salebook-cloud/v1';
const cloudLimit=4*1024*1024;
const cloudIterations=600000;
const cloudEncoder=new TextEncoder();
const cloudDecoder=new TextDecoder('utf-8',{fatal:true});
const cloudContext=cloudEncoder.encode('SaleBook cloud backup v1');
const cloudDevicePattern=/^[a-f0-9]{32}$/;
const cloudCommitPattern=/^[a-f0-9]{40}$/;

export function cloudRepository(value) {
  const name=value.trim().replace(/^https:\/\/github\.com\//i,'').replace(/\/$/,'').replace(/\.git$/i,'');
  if(!/^[a-z0-9][a-z0-9-]{0,38}\/[a-z0-9_.-]{1,100}$/i.test(name) ||
      ['/.','/..'].some(ending=>name.endsWith(ending)))throw Error('请输入 GitHub 私有仓库的所有者和仓库名。');
  return name;
}

function cloudBase64(bytes) {
  let text='';
  for(let offset=0;offset<bytes.length;offset+=0x4000){
    text+=String.fromCharCode(...bytes.subarray(offset,offset+0x4000));
  }
  return btoa(text);
}

function cloudBytes(text) {
  return Uint8Array.from(atob(text),char=>char.charCodeAt(0));
}

async function cloudKey(password,salt) {
  const material=await crypto.subtle.importKey('raw',cloudEncoder.encode(password),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:cloudIterations},
    material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}

export async function encryptCloudBackup(book,password) {
  const plain=cloudEncoder.encode(JSON.stringify(book));
  if(plain.byteLength>cloudLimit)throw Error('账本超过 4 MB，请使用 JSON 文件备份。');
  const salt=crypto.getRandomValues(new Uint8Array(16));
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const key=await cloudKey(password,salt);
  const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:cloudContext},key,plain);
  return JSON.stringify({format:'salebook-cloud',version:1,salt:cloudBase64(salt),
    iv:cloudBase64(iv),data:cloudBase64(new Uint8Array(cipher))});
}

export async function decryptCloudBackup(value,password) {
  if(value.length>6*1024*1024)throw Error('云备份超过大小限制。');
  try{
    const box=JSON.parse(value);
    if(box.format!=='salebook-cloud' || box.version!==1)throw Error();
    const salt=cloudBytes(box.salt),iv=cloudBytes(box.iv);
    if(salt.length!==16 || iv.length!==12)throw Error();
    const key=await cloudKey(password,salt);
    const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:cloudContext},key,cloudBytes(box.data));
    return JSON.parse(cloudDecoder.decode(plain));
  }catch{throw Error('无法解密云备份，请核对备份密码。');}
}

export async function cloudFingerprint(book) {
  return cloudBase64(new Uint8Array(await crypto.subtle.digest('SHA-256',cloudEncoder.encode(JSON.stringify(book)))));
}

export class GitHubBackup {
  constructor(settings,send=(...args)=>globalThis.fetch(...args)){
    const repository=cloudRepository(settings.repository);
    if(!/^github_pat_[a-z0-9_]+$/i.test(settings.token ?? ''))throw Error('请输入 GitHub 细粒度访问令牌。');
    if(typeof settings.password!=='string' || settings.password.length<12 || settings.password.length>256){
      throw Error('备份密码须为 12 至 256 个字符。');
    }
    this.settings=settings;
    this.base='https://api.github.com/repos/'+repository;
    this.send=send;
  }

  async request(path='',{accept='application/vnd.github+json',method='GET',body,missing=false}={}){
    let response;
    try{
      response=await this.send(this.base+path,{
        method,credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(22000),
        headers:{Accept:accept,Authorization:'Bearer '+this.settings.token,'X-GitHub-Api-Version':'2026-03-10',
          ...(body?{'Content-Type':'application/json'}:{})},
        ...(body?{body:JSON.stringify(body)}:{})
      });
    }catch{throw Error('无法连接 GitHub。请检查网络，账本仍保存在本机。');}
    if(response.ok)return response;
    if(response.status===404 && missing)return null;
    if([401,403,404].includes(response.status))throw Error('GitHub 授权失败，请检查仓库、令牌有效期及 Contents 读写权限。');
    if([409,422].includes(response.status))throw Error('云端写入冲突或仓库尚未初始化，请检查后重试。');
    if(response.status===429)throw Error('GitHub 请求频率暂时受限，请稍后重试。');
    throw Error('云端暂不可用。请稍后重试。');
  }

  async verify(){
    const repository=await (await this.request()).json();
    if(repository.private!==true || repository.visibility!=='private')throw Error('请选择仅你可访问的 GitHub 私有仓库。');
    if(repository.archived || !repository.default_branch || !Number.isSafeInteger(repository.id)){
      throw Error('请选择已初始化且可写的私有仓库。');
    }
    if(this.settings.repoId && repository.id!==this.settings.repoId)throw Error('仓库已变化，请重新保存连接。');
    return repository;
  }

  async upload(device,book){
    if(!cloudDevicePattern.test(device))throw Error('设备编号无效。');
    if(!book.entries?.length)throw Error('账本为空。可先从云端恢复旧记录。');
    const repository=await this.verify();
    const path='/contents/'+cloudFolder+'/'+device+'.json';
    const envelope=await encryptCloudBackup(book,this.settings.password);
    const ref='?ref='+encodeURIComponent(repository.default_branch);
    const prior=await this.request(path+ref,{accept:'application/vnd.github.object+json',missing:true});
    const sha=prior?(await prior.json()).sha:null;
    const result=await (await this.request(path,{method:'PUT',body:{
      message:'SaleBook backup '+device,
      content:cloudBase64(cloudEncoder.encode(envelope)),
      branch:repository.default_branch,
      ...(sha?{sha}:{})
    }})).json();
    if(!cloudCommitPattern.test(result.commit?.sha ?? ''))throw Error('无法确认云端写入，请重新查找云备份。');
    return result.commit.sha;
  }

  async history(){
    const repository=await this.verify();
    const params=new URLSearchParams({path:cloudFolder,sha:repository.default_branch,per_page:'30'});
    const response=await this.request('/commits?'+params,{missing:true});
    const commits=response?await response.json():[];
    return commits.flatMap(item=>{
      const device=/^SaleBook backup ([a-f0-9]{32})$/.exec(item.commit?.message)?.[1];
      const created=item.commit?.committer?.date;
      return device && cloudCommitPattern.test(item.sha) && Number.isFinite(Date.parse(created))
        ? [{device,commit:item.sha,created}] : [];
    }).slice(0,12);
  }

  async restore(point){
    const {device,commit}=point;
    if(!cloudDevicePattern.test(device) || !cloudCommitPattern.test(commit))throw Error('请选择有效的云备份。');
    await this.verify();
    const response=await this.request('/contents/'+cloudFolder+'/'+device+'.json?ref='+commit,
      {accept:'application/vnd.github.raw+json'});
    const size=Number(response.headers.get('Content-Length'));
    if(size>6*1024*1024)throw Error('云备份超过大小限制。');
    return decryptCloudBackup(await response.text(),this.settings.password);
  }
}
