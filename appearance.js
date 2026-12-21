import {readPreference,storePreference} from './device.js';

export const themes=[
  ['mono','纯粹黑白','Pure Mono',['#ffffff','#171717','#eeeeee','#555555']],
  ['obsidian','暗夜黑武士','Obsidian Dark',['#101012','#ededf0','#232327','#a9a9b2']],
  ['latte','拿铁暖纸','Catppuccin Latte',['#f7f1e9','#40382f','#eee3d6','#916052']],
  ['mocha','摩卡丝绒','Catppuccin Mocha',['#1e1d26','#ede3db','#302d39','#e5ae82']],
  ['dawn','松烟宣纸','Rosé Pine Dawn',['#faf4ed','#494563','#f1e7df','#a66473']],
  ['gruvbox','复古工坊','Gruvbox Warm',['#f8ead3','#493526','#eee0c5','#9b502d']]
];
export const catalogue=[
  ['m4','BMW M4','宝马','m4.webp'],['m3','BMW M3 E30','宝马','m3.webp'],
  ['x3','BMW X3','宝马','x3.webp'],['x5','BMW X5','宝马','x5.webp'],['x7','BMW X7','宝马','x7.webp'],
  ['series3','BMW 3 系','宝马','series3.webp'],['series5','BMW 5 系','宝马','series5.webp'],['series7','BMW 7 系','宝马','series7.webp'],
  ['gt3rs','911 GT3 RS','保时捷','gt3rs.webp'],['carrera','911 Carrera','保时捷','carrera.webp'],
  ['amggt','AMG GT','奔驰','amggt.webp'],['g63','AMG G63','奔驰','g63.webp'],['rs6','RS6 Avant','奥迪','rs6.webp'],
  ['f40','F40','法拉利','f40.webp'],['countach','Countach','兰博基尼','countach.webp'],
  ['r34','Skyline GT-R R34','日产','r34.webp'],['supra','Supra MK4','丰田','supra.webp'],['ae86','Sprinter Trueno AE86','丰田','ae86.webp'],
  ['nsx','NSX NA1','本田','nsx.webp'],['rx7','RX-7 FD','马自达','rx7.webp']
].map(([id,label,group,source])=>({id,label,group,src:'./'+source}));

export function applyTheme(key=readPreference('salebook.theme')) {
  const theme=themes.find(row=>row[0]===key) ?? themes[0];
  document.documentElement.dataset.theme=theme[0];
  document.querySelector('meta[name=theme-color]').content=theme[3][0];
  return theme[0];
}
export function setTheme(key) {
  const applied=applyTheme(key);
  storePreference('salebook.theme',applied);
  return applied;
}
export async function resizePhoto(file) {
  if(file.size>28*1024*1024)throw Error('请选择不超过 28 MB 的照片');
  const temporary=URL.createObjectURL(file);
  try{
    const image=new Image();image.src=temporary;await image.decode();
    const scale=Math.min(1,1150/Math.max(image.width,image.height));
    const canvas=document.createElement('canvas');
    canvas.width=Math.round(image.width*scale);canvas.height=Math.round(image.height*scale);
    canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
    for(const quality of [.8,.65,.48]) {
      const result=canvas.toDataURL('image/jpeg',quality);
      if(result.length<=950000)return result;
    }
    throw Error('照片处理后仍过大，请裁剪后重试');
  }finally{URL.revokeObjectURL(temporary);}
}
