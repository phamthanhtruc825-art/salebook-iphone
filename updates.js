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
      const response=await fetch('./release.json',{cache:'no-store',signal:AbortSignal.timeout(7000)});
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
async function stagedWorker(sequence) {
  await registration.update();
  let worker=registration.installing;
  if(worker)await new Promise((resolve,reject)=>{
    const timeout=setTimeout(()=>{cleanup();reject(Error('验证更新超时'));},45000);
    const cleanup=()=>{clearTimeout(timeout);worker.removeEventListener('statechange',observe);};
    const observe=()=>{
      if(!['installed','activated','redundant'].includes(worker.state))return;
      cleanup();
      if(worker.state==='redundant')reject(Error('更新资源校验失败'));else resolve();
    };
    worker.addEventListener('statechange',observe);
    observe();
  });
  worker=registration.waiting ?? registration.active;
  if(!worker || await workerVersion(worker)!==sequence)throw Error('发布资源尚未就绪，请稍后重试');
  return worker;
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
    const worker=await stagedWorker(available.sequence);
    if(worker===navigator.serviceWorker.controller){location.reload();return;}
    await new Promise((resolve,reject)=>{
      const manager=navigator.serviceWorker;
      const timeout=setTimeout(()=>{
        manager.removeEventListener('controllerchange',changed);
        reject(Error('切换版本超时'));
      },10000);
      function changed(){clearTimeout(timeout);resolve();}
      manager.addEventListener('controllerchange',changed,{once:true});
      worker.postMessage({type:'ACTIVATE'});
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
      registration=await navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'});
      void navigator.serviceWorker.ready.then(()=>status.textContent='离线就绪 · 数据保存在本机');
      status.textContent='正在准备离线资源…';
    }catch{status.textContent='离线资源暂未缓存';}
  }else status.textContent='数据保存在本机 · HTTPS 入口支持离线启动';
  void checkUpdates();
  window.addEventListener('online',()=>void checkUpdates());
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)void checkUpdates();});
  setInterval(()=>{if(!document.hidden)void checkUpdates();},30*60*1000);
}
