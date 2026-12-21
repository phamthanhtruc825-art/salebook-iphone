import {loadPreferences,inNative,nativeCall} from './device.js';
try {
  await loadPreferences();
  await import('./app.js');
} catch(error) {
  console.error(error);
  if(inNative)void nativeCall('bootFailed').catch(()=>{});
  const banner=document.querySelector('#startup');
  banner.hidden=false;
  banner.textContent='应用启动遇到问题。请联网后重试。已保存的本机数据没有被清除。';
}
