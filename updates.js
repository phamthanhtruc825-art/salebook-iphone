import {current} from './version-info.js';
import {inNative,nativeCall} from './device.js';

const label=document.querySelector('#updateStatus');
const banner=document.querySelector('#updateBanner');
const controls=[...document.querySelectorAll('[data-apply-update]')];
let registration,available,checking=false,installing=false;
document.querySelector('#currentVersion').textContent=current.version;

function report(status) {label.textContent=status;}
function offer(release) {
  available=release;
  banner.hidden=!release;
  for(const button of controls)button.hidden=!release;
  if(release){
    document.querySelector('#updateTitle').textContent='发现新版本 · '+release.version;
    document.querySelector('#updateSummary').textContent=release.summary;
    report('可更新至 '+release.version+'。');
  }
}
function releaseOK(release){
  return Number.isSafeInteger(release?.sequence) && release.sequence>0 &&
    typeof release.version==='string' && /^\d+\.\d+\.\d+$/.test(release.version) &&
    typeof release.summary==='string' && release.summary.length<=240;
}
export async function checkUpdates(manual=false) {
  if(checking || installing)return;
  checking=true;
  if(manual)report('正在检查…');
  try {
    let release;
    if(inNative)release=await nativeCall('checkUpdate');
    else {
      if(!registration){if(manual)report('当前入口未启用离线更新。');return;}
      const manifest=new URL('./release.json',location.href);
      manifest.searchParams.set('check',String(manual?Date.now():Math.floor(Date.now()/60000)));
      const response=await fetch(manifest,{cache:'no-store',signal:AbortSignal.timeout(9000)});
      if(response.status===404 || /^text\/html/i.test(response.headers.get('content-type') ?? '')){
        if(manual)report('此入口未关联静态发布。');return;
      }
      if(!response.ok)throw Error('远端暂不可用');
      release=await response.json();
    }
    if(!release){if(manual)report('此安装包未启用在线更新。');return;}
    if(!releaseOK(release))throw Error('更新清单无效');
    if(release.sequence>current.sequence)offer(release);
    else {offer(null);report('当前已是最新版本。');}
  }catch(error){if(manual)report(navigator.onLine?'暂未能检查更新。请稍后重试。':'当前离线，联网后可检查更新。');}
  finally{checking=false;}
}
function workerVersion(worker) {
  return new Promise(resolve=>{
    const channel=new MessageChannel();
    const timer=setTimeout(()=>resolve(null),2500);
    channel.port1.onmessage=event=>{clearTimeout(timer);channel.port1.close();resolve(event.data?.sequence);};
    worker.postMessage({type:'VERSION'},[channel.port2]);
  });
}
async function stagedWorker(release) {
  const tried=new Map();
  async function readyWorker(){
    for(const worker of [registration.waiting,registration.active]){
      if(!worker)continue;
      let version=tried.get(worker);
      if(version===undefined){version=await workerVersion(worker);if(version!=null)tried.set(worker,version);}
      if(version===release.sequence)return worker;
    }
    return null;
  }
  const staged=await readyWorker();
  if(staged)return staged;
  const script=new URL('./sw.js',location.href);
  // Use the release ID so an older copy cached at the default script URL
  // cannot block installing the version advertised in the release manifest.
  if(/^\d+-[a-f0-9]{16}$/.test(release.cacheID ?? '')){
    script.searchParams.set('salebook-update',release.cacheID);
    registration=await navigator.serviceWorker.register(script,{scope:'./',updateViaCache:'none'});
  }else await registration.update();
  const deadline=Date.now()+55000;
  const installers=new Set();
  while(Date.now()<deadline){
    if(registration.installing)installers.add(registration.installing);
    const ready=await readyWorker();
    if(ready)return ready;
    if(!registration.installing && [...installers].some(worker=>worker.state==='redundant')){
      throw Error('更新文件下载或校验失败，请联网重试');
    }
    await new Promise(resolve=>setTimeout(resolve,240));
  }
  throw Error('更新文件校验超时，请联网重试');
}
export async function installUpdate() {
  if(!available || installing)return;
  installing=true;
  controls.forEach(button=>button.disabled=true);
  report('正在下载并校验更新…');
  try {
    if(inNative){
      await nativeCall('applyUpdate',{sequence:available.sequence});
      return;
    }
    const worker=await stagedWorker(available);
    if(worker===navigator.serviceWorker.controller){location.reload();return;}
    await new Promise((resolve,reject)=>{
      const manager=navigator.serviceWorker;
      const timeout=setTimeout(()=>{
        manager.removeEventListener('controllerchange',changed);
        reject(Error('切换版本超时'));
      },15000);
      function changed(){
        if(manager.controller!==worker)return;
        clearTimeout(timeout);
        manager.removeEventListener('controllerchange',changed);
        resolve();
      }
      manager.addEventListener('controllerchange',changed);
      worker.postMessage({type:'ACTIVATE'});
      changed();
    });
    location.reload();
  }catch(error){
    report(error.message+'。可继续使用当前版本。');
    throw error;
  }finally{
    installing=false;
    controls.forEach(button=>button.disabled=false);
  }
}
export async function startUpdates() {
  const status=document.querySelector('#linkHealth');
  if(inNative){
    status.textContent='已安装到此 iPhone · 可离线使用';
  }else if('serviceWorker' in navigator && window.isSecureContext){
    try{
      registration=await navigator.serviceWorker.getRegistration('./') ??
        await navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'});
      void navigator.serviceWorker.ready.then(()=>status.textContent='离线就绪 · 数据保存在本机');
      status.textContent='正在准备离线资源…';
    }catch{status.textContent='离线资源暂未缓存';}
  }else status.textContent='数据保存在本机 · HTTPS 入口支持离线启动';
  void checkUpdates();
  window.addEventListener('online',()=>void checkUpdates());
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)void checkUpdates();});
  setInterval(()=>{if(!document.hidden)void checkUpdates();},30*60*1000);
}
