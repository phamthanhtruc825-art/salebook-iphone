import {cash,amount,gain,margin,percent,decimal,PLATFORMS,PARTS,LEGACY_LABOR,SCALES,STATUS,MAX_TIERS,LIMIT,
  fresh,settingsOK,settle,suggest,dayOf,totals,ledgerCSV,isEntry,decode,publicItems,customerQuote,quoteText,activeTargets,quoteSum} from './pricing.js';
import {preferences} from './operations.js';
import {openStorage,subscribe,localBook,enqueue,resolveConflict,sync,uid,api,restoreBackup,setLAN,addPhoto,removePhoto,seedDesktop,
  listRecovery,prepareRecovery,readRecovery,recoveryAvailable,requestPersistentStorage,saveRecovery} from './offline.js';
import {readPreference,storePreference,shareFile,exportPreferences,importPreferences,flushPreferences,inNative,nativeCall,
  cloudFingerprint,cloudRepository,GitHubBackup} from './device.js';
import {catalogue,themes,applyTheme,setTheme,resizePhoto} from './appearance.js';
import {current} from './version-info.js';
import {startUpdates,checkUpdates,installUpdate} from './updates.js';
import {paint} from './icons.js';
import {RATE_PRESETS,SPEC,QUICK_TARGETS,QUICK_STEPS,createTiers} from './catalog.js';
import {attachVehicleMemory} from './vehicle-memory.js';
import {attachCalendar} from './calendar.js';
import {renderQuote,quoteImage} from './quote-card.js';
import {IMPORT_FIELDS,parseImportFile,parseImportText,analyzeTable,buildImportPlan,sampleImportCSV} from './store.js';

const $=id=>document.getElementById(id);
const one=(root,name)=>root.querySelector('[name="'+name+'"]');
const text=(id,value)=>{$(id).textContent=value;};
const message=(id,value='')=>{text(id,value);$(id).hidden=!value;};
const mk=(tag,value,cls)=>{
  const el=document.createElement(tag);
  if (value!=null) el.textContent=value;
  if (cls) el.className=cls;
  return el;
};
const estimate=$('estimate'), form=$('editForm');
const pane={normal:'直售车',custom:'定制车'};
const routes={
  home:{title:'车模助手',page:'home'},
  direct:{title:'直售车',page:'chooser'},
  custom:{title:'定制车',page:'chooser'},
  ledger:{title:'记账本',page:'chooser'},
  'direct-price':{title:'直售 · 按档位定卖价',page:'normal'},
  'direct-profit':{title:'直售 · 输卖价查利润',page:'normal',profit:true},
  'custom-price':{title:'定制 · 报价与定卖价',page:'custom'},
  'custom-profit':{title:'定制 · 输卖价查利润',page:'custom',profit:true},
  'direct-ledger':{title:'直售车记账本',page:'ledger',ledger:'normal'},
  'custom-ledger':{title:'定制车记账本',page:'ledger',ledger:'custom'}
};
const pathsFor=type=>type==='normal'?'direct':'custom';
const lanHost=document.querySelector('meta[name=salebook-lan]')?.content;
let book=fresh(),state,kind='normal',page='home',route,result,pricedOrder;
let ledgerKind='normal',orderStatus='all',platform='全部',period='all',selected=1,mode='tier',profitPage=false;
let pendingUpdate=false,storeOK=false,editing=null,displayedQuote,quotePNG,toastTimer,quoteSource;
let entryUsesQuoteTotal=false;
const modalFocus=new WeakMap();
const rateMemory=readRateMemory();
const freeItems=new Set(['配件','拉花','其他定制']);
const freeMemory=readLocalMap('salebook.parts.recent');
const drafts={};
const vehicleFields=['brand','title','color'];
const amountFields=['cost','shipping','extra','rate','baseQuote'];
const baseDraft=()=>({platform:'其他',scale:'',brand:'',title:'',color:'',cost:'',shipping:'',extra:'',
  rate:'',freeShipping:false,parts:{},specs:{},partQuotes:{},baseQuote:''});

function toast(value) {
  clearTimeout(toastTimer);
  message('toast',value);
  toastTimer=setTimeout(()=>message('toast'),2000);
}
function openDialog(dialog) {
  if (!dialog.open) {
    modalFocus.set(dialog,document.activeElement);
    dialog.showModal();
  }
  const body=dialog.querySelector(".dialogBody");
  if(body)body.scrollTop=0;
}
document.querySelectorAll('.close').forEach(button=>{
  button.type='button';
  button.onclick=()=>button.closest('dialog').close();
});
document.querySelectorAll('dialog').forEach(dialog=>dialog.addEventListener('close',()=>{
  const previous=modalFocus.get(dialog);
  if (previous?.isConnected && previous.closest('dialog:not([open])')===null) previous.focus({preventScroll:true});
}));
function confirmAction(title,detail) {
  text('questionTitle',title);
  text('questionText',detail);
  const dialog=$('question');
  dialog.returnValue='cancel';
  return new Promise(resolve=>{
    dialog.addEventListener('close',()=>resolve(dialog.returnValue==='ok'),{once:true});
    openDialog(dialog);
  });
}

function buttons(root,labels,callback) {
  root.replaceChildren(...labels.map(label=>{
    const button=mk('button',label);
    button.type='button';
    button.onclick=()=>callback(label,button);
    return button;
  }));
}
function mark(root,value) {
  root.querySelectorAll('button').forEach(button=>button.setAttribute('aria-pressed',String(button.textContent===value)));
}
function blankAmount(raw) {return raw.trim()===''?0:decimal(raw);}
function shipField(root) {
  const control=one(root,'shipping');
  control.disabled=!one(root,'freeShipping').checked;
  root.querySelector('.shippingField').hidden=control.disabled;
  return control.disabled?0:blankAmount(control.value);
}
function readLocalMap(key) {
  try {return JSON.parse(readPreference(key)) ?? {};}catch {return {};}
}
function readRateMemory() {return readLocalMap('salebook.rates.recent');}
function storeFreeMemory() {
  try {storePreference('salebook.parts.recent',JSON.stringify(freeMemory));}catch{}
}
function rememberRate(platform,rate) {
  if (rate==null)return;
  rateMemory[platform]=rate;
  try {storePreference('salebook.rates.recent',JSON.stringify(rateMemory));}catch{}
}
function showRateSelection(root) {
  const rate=decimal(one(root,'rate').value,9999);
  root.querySelectorAll('.feePresets button').forEach(button=>button.setAttribute('aria-pressed',String(Number(button.dataset.rate)===rate)));
}
function renderRates(root,refresh) {
  const buttons=RATE_PRESETS[root.dataset.platform].map(([name,value])=>{
    const button=mk('button',name+' '+percent(value));
    button.type='button';button.dataset.rate=String(value);
    button.onclick=()=>{
      one(root,'rate').value=String(value/100);
      root.rateSet=false;
      rememberRate(root.dataset.platform,value);
      showRateSelection(root);refresh();
    };
    return button;
  });
  root.querySelector('.feePresets').replaceChildren(...buttons);
  showRateSelection(root);
}
function defaultsFor(root) {
  const platform=root.dataset.platform;
  one(root,'rate').value=String((rateMemory[platform] ?? book.rates[PLATFORMS.indexOf(platform)] ?? 0)/100);
  root.rateSet=false;
  showRateSelection(root);
}
function moneyField(label,assumedUnit='¥') {
  const field=mk('label',null,'field');
  const amountBox=mk('span',assumedUnit,'amountInput');
  const input=mk('input');
  input.inputMode='decimal';
  input.setAttribute('aria-label',label);
  amountBox.append(input);
  field.append(mk('span',label),amountBox);
  return {field,input};
}
function setSpecification(root,part,id) {
  if(!id) {
    delete root.specs[part];
    return;
  }
  const pair=preferences(book).customPresets[id];
  root.specs[part]=id;
  root.parts[part]=cash(pair.cost);
  root.partQuotes[part]=cash(pair.quote);
}
function setupEditor(root,refresh) {
  const modified=root.querySelector('.modifications');
  root.parts={};root.partQuotes={};root.specs={};
  const platforms=root.querySelector('.platforms');
  buttons(platforms,PLATFORMS,name=>{
    if (root.dataset.platform===name)return;
    root.dataset.platform=name;
    mark(platforms,name);
    defaultsFor(root);
    renderRates(root,refresh);
    refresh();
  });
  const scales=root.querySelector('.scales');
  buttons(scales,SCALES,scale=>{
    root.dataset.scale=root.dataset.scale===scale?'':scale;
    mark(scales,root.dataset.scale);
    refresh();
  });
  root.querySelector('.fees').append($('feeTemplate').content.cloneNode(true));
  root.memory=attachVehicleMemory(root,()=>book,titleParts,refresh);

  const grid=mk('div',null,'partGrid');
  const rails=mk('div',null,'customRails');
  const costLane=mk('section',null,'customLane costLane');
  const quoteLane=mk('section',null,'customLane quoteLane');
  const laneHead=(name,cls)=>{
    const head=mk('div',null,'line');
    head.append(mk('h3',name),mk('strong','—',cls));
    return head;
  };
  const base=moneyField('底车对客价');
  base.input.name='baseQuote';
  base.input.placeholder='0.00';
  costLane.append(laneHead('定制成本栏','partsTotal'),mk('div',null,'partFees'));
  quoteLane.append(laneHead('定制报价栏','quotesTotal'),base.field,mk('div',null,'partQuotes'));
  rails.append(costLane,quoteLane);
  modified.append(mk('h3','改装项目'),grid,rails);
  PARTS.forEach((item,index)=>{
    const glyph=['paint','wheel','seat','brake','parts','stripes','emblem','plus'][index];
    const button=mk('button');
    button.type='button';
    const icon=mk('i');
    icon.dataset.icon=glyph;
    button.append(icon,mk('span',item));
    grid.append(button);
    button.onclick=()=>{
      if(Object.hasOwn(root.parts,item)) {
        delete root.parts[item];
        delete root.partQuotes[item];
        delete root.specs[item];
      } else {
        setSpecification(root,item,SPEC[item][0].id);
        if (freeItems.has(item) && freeMemory[item]) {
          const recent=freeMemory[item];
          if (recent.cost!=null)root.parts[item]=cash(recent.cost);
          if (recent.quote!=null)root.partQuotes[item]=cash(recent.quote);
        }
      }
      renderParts(root);
      refresh();
    };
  });
  root.addEventListener('input',event=>{
    const input=event.target;
    if(input.id==='manual')return;
    if(input.dataset.part)root.parts[input.dataset.part]=input.value;
    if(input.dataset.quotePart)root.partQuotes[input.dataset.quotePart]=input.value;
    if(input.name==='rate'){
      root.rateSet=true;
      showRateSelection(root);
    }
    if(root===form && input.name==='kind') {
      if(input.value==='normal' && entryUsesQuoteTotal)one(form,'price').value='';
      root.dataset.kind=input.value;
      renderParts(root);
    }
    if(root===form && input.name==='price')entryUsesQuoteTotal=false;
    refresh();
  });
  one(root,'rate').addEventListener('change',()=>{
    rememberRate(root.dataset.platform,decimal(one(root,'rate').value,9999));
  });
  root.addEventListener('change',event=>{
    const field=event.target;
    const part=field.dataset.part ?? field.dataset.quotePart;
    if(!freeItems.has(part) || decimal(field.value)==null)return;
    const key=field.dataset.part?'cost':'quote';
    freeMemory[part]={...freeMemory[part],[key]:decimal(field.value)};
    storeFreeMemory();
  });
  root.renderRates=()=>renderRates(root,refresh);
}
function partRow(root,part,forQuote) {
  const member=mk('div',null,'partRow');
  const choice=mk('select',null,'specSelect');
  choice.setAttribute('aria-label',part+(forQuote?'报价规格':'成本规格'));
  choice.add(new Option('自填或历史值',''));
  const presets=preferences(book).customPresets;
  for (const spec of SPEC[part]) {
    choice.add(new Option(spec.label+' · '+amount(presets[spec.id][forQuote?'quote':'cost']),spec.id));
  }
  choice.value=root.specs[part] ?? '';
  choice.onchange=()=>{
    const value=choice.value;
    setSpecification(root,part,value);
    renderParts(root);
    const focused=root.querySelector('[aria-label="'+part+(forQuote?'报价规格':'成本规格')+'"]');
    focused?.focus({preventScroll:true});
    if(root===form)showEntryPreview();else{updateQuote();saveDraft();}
  };
  const {field,input}=moneyField(part+(forQuote?'对客报价':'定制成本'));
  if(forQuote)input.dataset.quotePart=part;else input.dataset.part=part;
  input.value=(forQuote?root.partQuotes[part]:root.parts[part]) ?? '';
  input.placeholder='0.00';
  member.append(choice,field);
  return member;
}
function renderParts(root) {
  const isCustom=root.dataset.kind==='custom';
  const modified=root.querySelector('.modifications');
  modified.hidden=!isCustom;
  root.querySelector('.costName').textContent=isCustom?'底车成本':'进货成本';
  if(root===form)$('customInfo').hidden=!isCustom;
  if(!isCustom)return;
  [...modified.querySelectorAll('.partGrid button')].forEach((button,i)=>{
    button.setAttribute('aria-pressed',String(Object.hasOwn(root.parts,PARTS[i])));
  });
  const enabled=PARTS.filter(part=>Object.hasOwn(root.parts,part));
  const cost=modified.querySelector('.partFees');
  cost.replaceChildren(...enabled.map(part=>partRow(root,part,false)));
  modified.querySelector('.partQuotes').replaceChildren(...enabled.map(part=>partRow(root,part,true)));
  if(root===form && editing?.parts[LEGACY_LABOR] != null) {
    cost.append(mk('p','历史单列费用 '+amount(editing.parts[LEGACY_LABOR])+' 计入原订单','caption'));
  }
}
function fillForm(root,data) {
  const values={...baseDraft(),...data};
  root.dataset.platform=values.platform;
  root.dataset.scale=values.scale ?? '';
  root.dataset.kind=values.kind;
  root.rateSet=values.rateSet ?? (values.rate!=='');
  root.parts=Object.fromEntries(PARTS.filter(k=>Object.hasOwn(values.parts,k)).map(k=>[k,String(values.parts[k])]));
  root.partQuotes={...values.partQuotes};
  root.specs={...values.specs};
  for (const key of [...vehicleFields,...amountFields])one(root,key).value=values[key] ?? '';
  one(root,'freeShipping').checked=values.freeShipping;
  mark(root.querySelector('.platforms'),values.platform);
  mark(root.querySelector('.scales'),root.dataset.scale);
  if (!root.rateSet)defaultsFor(root);
  root.renderRates();
  renderParts(root);
}
function readPartQuotes(root) {
  const entries=Object.entries(root.partQuotes).filter(([part,value])=>Object.hasOwn(root.parts,part) && value.trim()!=='');
  return Object.fromEntries(entries.map(([name,value])=>[name,decimal(value)]));
}
function readCustomQuotes(root) {
  const partQuotes=readPartQuotes(root);
  const base=one(root,'baseQuote').value.trim();
  const baseQuote=base?decimal(base):undefined;
  const invalid=baseQuote===null || Object.values(partQuotes).includes(null);
  const subtotal=invalid?null:quoteSum({kind:'custom',baseQuote,partQuotes});
  return {partQuotes,baseQuote,subtotal};
}
function getOrder(root,customQuotes) {
  const isCustom=root.dataset.kind==='custom';
  const cost=decimal(one(root,'cost').value);
  const shipping=shipField(root);
  const extra=blankAmount(one(root,'extra').value);
  const rawRate=one(root,'rate').value;
  const rate=rawRate.trim()?decimal(rawRate,9999):0;
  const currentParts=isCustom?Object.fromEntries(Object.entries(root.parts).map(([name,value])=>[name,decimal(value)])):{};
  if (isCustom && root===form && editing?.parts[LEGACY_LABOR]!=null) currentParts[LEGACY_LABOR]=editing.parts[LEGACY_LABOR];
  const partValues=Object.values(currentParts);
  let details={};
  if(isCustom) {
    const {partQuotes,baseQuote,subtotal}=customQuotes ?? readCustomQuotes(root);
    root.querySelector('.partsTotal').textContent=partValues.includes(null)?'待填写':amount(partValues.reduce((sum,n)=>sum+n,0));
    root.querySelector('.quotesTotal').textContent=subtotal==null?'检查金额':amount(subtotal);
    if(subtotal==null && !(root===estimate && profitPage))return null;
    details={specs:{...root.specs},partQuotes:Object.fromEntries(Object.entries(partQuotes).filter(([,value])=>value!=null)),
      ...(baseQuote==null?{}:{baseQuote})};
  }
  if (cost==null || shipping==null || extra==null || rate==null || partValues.includes(null)) return null;
  return {
    kind:root.dataset.kind,platform:root.dataset.platform,scale:root.dataset.scale,
    ...Object.fromEntries(vehicleFields.map(key=>[key,one(root,key).value.trim()])),
    cost,shipping,extra,rate,parts:currentParts,freeShipping:one(root,'freeShipping').checked,...details
  };
}
function draftFor(data) {
  return {
    ...data, rateSet:true,
    freeShipping:data.freeShipping ?? data.shipping>0,
    parts:Object.fromEntries(Object.entries(data.parts ?? {}).map(([key,n])=>[key,cash(n)])),
    partQuotes:Object.fromEntries(Object.entries(data.partQuotes ?? {}).map(([key,n])=>[key,cash(n)])),
    baseQuote:data.baseQuote==null?'':cash(data.baseQuote),
    ...Object.fromEntries(['cost','shipping','extra','rate'].map(field=>[field,String(data[field]/100)]))
  };
}
function saveDraft() {
  if(page!=='normal' && page!=='custom')return;
  const data={platform:estimate.dataset.platform,scale:estimate.dataset.scale,parts:{...estimate.parts},
    specs:{...estimate.specs},partQuotes:{...estimate.partQuotes},
    freeShipping:one(estimate,'freeShipping').checked,rateSet:estimate.rateSet,selected,mode,manual:$('manual').value,
    art:currentArt};
  for (const key of [...vehicleFields,...amountFields]) data[key]=one(estimate,key).value;
  drafts[kind]=data;
  try {storePreference('salebook.draft.'+kind,JSON.stringify(data));} catch {}
}
function loadDraft() {
  let data=drafts[kind];
  try {
    if (!data) {
      data=JSON.parse(readPreference('salebook.draft.'+kind));
      if (!data) {
        const legacy=JSON.parse(readPreference('sales.draft.'+kind));
        if (legacy?.cost!=null) data=draftFor({...legacy,title:legacy.name ?? ''});
      }
    }
  } catch {}
  data=data ?? baseDraft();
  fillForm(estimate,{...data,kind});
  selected=Number.isInteger(data.selected)?data.selected:1;
  mode=profitPage?'manual':data.mode==='parts' && kind==='custom'?'parts':'tier';
  $('manual').value=data.manual ?? '';
  if(!readPreference('salebook.art'))setArt(catalogue[Number(data.art)]?.id ?? data.art ?? 'm4',false);
}
function titleParts(entry) {
  const tail=entry.title.match(/\s*(?:[·|]\s*)?(1:(?:64|43|24|18))$/);
  return {name:tail?entry.title.slice(0,tail.index).trim():entry.title,scale:entry.scale || tail?.[1] || ''};
}
const SVG_NS='http://www.w3.org/2000/svg';
function m4Svg(kind,cls){
  const badge=kind==='m4-badge';
  const svg=document.createElementNS(SVG_NS,'svg');
  svg.setAttribute('viewBox',badge?'0 0 256 256':'16 89 224 83');
  svg.setAttribute('aria-hidden','true');
  if(cls)svg.setAttribute('class',cls);
  const use=document.createElementNS(SVG_NS,'use');
  use.setAttribute('href',badge?'#m4BadgeGroup':'#m4CarGroup');
  svg.append(use);
  return svg;
}
let currentArt;
const allArt=()=>[...catalogue,...(state?.photos ?? []).map(photo=>({...photo,group:'我的照片'}))];
function setArt(id,persist=true) {
  const item=allArt().find(asset=>asset.id===id) ?? catalogue[0];
  currentArt=item.id;
  if(persist)storePreference('salebook.art',item.id);
  const image=$('showcaseImage');
  if(image.getAttribute('src')!==item.src)image.src=item.src;
  image.alt=item.label+' 车模';
  for(const button of $('artChoices').querySelectorAll('[data-art-id]'))
    button.setAttribute('aria-pressed',String(button.dataset.artId===currentArt));
  text('showcaseBrand',item.group);
  text('showcaseName',item.label);
}
function cycleArt(delta) {
  const choices=allArt();
  const index=choices.findIndex(item=>item.id===currentArt);
  setArt(choices[(index+delta+choices.length)%choices.length].id);
}
function openGallery(){
  const groups=new Map();
  for(const item of allArt()){
    if(!groups.has(item.group))groups.set(item.group,[]);
    groups.get(item.group).push(item);
  }
  $('artChoices').replaceChildren(...Array.from(groups,([name,items])=>{
    const block=mk('section',null,'stack'),grid=mk('div',null,'artGrid');
    for(const item of items){
      const tile=mk('div',null,'artTile'),button=mk('button');
      const image=mk('img');image.src=item.src;image.alt='';image.loading='lazy';
      button.setAttribute('aria-pressed',String(item.id===currentArt));
      button.append(image,mk('span',item.label));
      button.dataset.artId=item.id;
      button.onclick=()=>{setArt(item.id);openDialog($('gallery'));};
      tile.append(button);
      if(name==='我的照片'){
        const remove=mk('button','移除','micro danger');
        remove.setAttribute('aria-label','移除照片 '+item.label);
        remove.onclick=async()=>{
          if(!await confirmAction('移除本机照片？',item.label))return;
          try{adopt(await removePhoto(item.id));openGallery();}
          catch(error){message('photoStatus',error.message);}
        };
        tile.append(remove);
      }
      grid.append(tile);
    }
    block.append(mk('h3',name),grid);
    return block;
  }));
  message('photoStatus');
  openDialog($('gallery'));
}
$('showcasePicker').onclick=openGallery;
$('artPrev').onclick=()=>cycleArt(-1);
$('artNext').onclick=()=>cycleArt(1);
let swipeX=0,swipeY=0;
$('showcaseStage').addEventListener('touchstart',event=>{swipeX=event.touches[0].clientX;swipeY=event.touches[0].clientY;},{passive:true});
$('showcaseStage').addEventListener('touchend',event=>{
  const dx=event.changedTouches[0].clientX-swipeX,dy=event.changedTouches[0].clientY-swipeY;
  if(Math.abs(dx)>45 && Math.abs(dx)>Math.abs(dy)*1.3)cycleArt(dx<0?1:-1);
},{passive:true});
$('photoFile').onchange=async event=>{
  const file=event.target.files[0];event.target.value='';
  if(!file || !storeOK)return;
  try{
    const photo={id:uid(),label:file.name.replace(/\.[^.]+$/,'').slice(0,50)||'车模实拍',src:await resizePhoto(file)};
    adopt(await addPhoto(photo));setArt(photo.id);openGallery();message('photoStatus','照片已存到本机');
  }catch(error){message('photoStatus',error.message);}
};
function renderHome(){
  const monthRows=book.entries.filter(row=>row.date.slice(0,7)===dayOf().slice(0,7));
  const profit=totals(monthRows).profit;
  const waiting=book.entries.filter(row=>row.kind==='custom' && row.status==='making').length;
  const hidden=readPreference('salebook.hide-finance')==='true';
  text('monthProfit',hidden?'••••':amount(profit));
  $('monthProfit').classList.toggle('loss',!hidden && profit<0);
  text('homeMonthCount',monthRows.length+' 笔');
  text('homeWaiting',waiting+' 台');
  text('homeMakeTag',waiting?waiting+' 台待交付':'排单管理');
  $('hideFinance').setAttribute('aria-pressed',String(hidden));
  $('hideFinance').setAttribute('aria-label',hidden?'显示金额':'隐藏金额');
}
function renderChooser(area){
  const hidden=readPreference('salebook.hide-finance')==='true';
  const directRows=book.entries.filter(row=>row.kind==='normal');
  const customRows=book.entries.filter(row=>row.kind==='custom');
  const waiting=customRows.filter(row=>row.status==='making').length;
  text('chooserDirectCount','直售 '+directRows.length+' 笔');
  text('chooserCustomCount',waiting?waiting+' 台待交付':'定制 '+customRows.length+' 笔');
  const meta={
    direct:['DIRECT · M4 STUDIO','直售车工作台',directRows.length?'已记直售 '+directRows.length+' 笔 · 累计净利 '+(hidden?'••••':amount(totals(directRows).profit)):'按成本反推多档建议价，或输入买家砍价秒查实得净利'],
    custom:['CUSTOM · M4 STUDIO','定制车工坊',customRows.length?'排单待交付 '+waiting+' 台 · 已记定制 '+customRows.length+' 单':'双轨点选改装规格，同步核算内部成本并生成对客报价单'],
    ledger:['LEDGER · M4 STUDIO','独立双账本',book.entries.length?'本机共 '+book.entries.length+' 笔交易 · 直售 '+directRows.length+' / 定制 '+customRows.length:'直售车与定制车独立分表，支持排单追踪与 CSV 导出']
  }[area] ?? ['M4 STUDIO','功能选择','选择下方工作模式开始核算'];
  text('chooserEyebrow',meta[0]);
  text('chooserTitle',meta[1]);
  text('chooserStats',meta[2]);
  const host=$('chooserExtra');
  const pool=(area==='direct'?directRows:area==='custom'?customRows:book.entries)
    .slice().sort((a,b)=>b.date.localeCompare(a.date)||b.time-a.time).slice(0,3);
  const head=mk('div',null,'line chooserFootHead');
  if(pool.length){
    head.append(mk('h3',area==='ledger'?'最近入账记录':'最近成交参考'));
    const actions=mk('div',null,'ledgerHeadActions');
    if(area==='ledger'){
      const imp=mk('button','导入数据','textButton');
      imp.onclick=()=>openImporter();
      actions.append(imp);
    }
    const jump=mk('button',area==='ledger'?'记一笔':area==='custom'?'打开定制账本':'打开直售账本','textButton');
    jump.onclick=()=>area==='ledger'?openEntry():navigate(area+'-ledger');
    actions.append(jump);
    head.append(actions);
    const list=mk('div',null,'chooserRecentList');
    for(const row of pool){
      const btn=mk('button',null,'chooserRecentItem');
      const thumb=mk('span',null,'vehicleThumb');
      thumb.append(m4Svg('m4-badge'));
      const model=queryEntry(row),calc=settle(row,row.price);
      const info=mk('div',null,'rowIdentity');
      const title=[model.brand,model.title].filter(Boolean).join(' · ') || '未命名车模';
      info.append(mk('strong',title),mk('small',[row.date,row.platform,row.kind==='custom'?(STATUS[row.status] ?? '已交付'):model.scale].filter(Boolean).join(' · ')));
      const fig=mk('div',null,'rowFigures');
      fig.append(mk('strong',hidden?'••••':gain(calc.profit),!hidden && calc.profit<0?'loss':null),mk('small','成交 '+(hidden?'••••':amount(row.price))));
      btn.append(thumb,info,fig);
      btn.onclick=()=>{navigate(pathsFor(row.kind)+'-ledger');openEntry(row);};
      list.append(btn);
    }
    host.replaceChildren(head,list);
  }else{
    if(area==='ledger'){
      const imp=mk('button','导入外部数据','textButton');
      imp.onclick=()=>openImporter();
      head.append(mk('h3','标准三步工作流'),imp);
    }else head.append(mk('h3','标准三步工作流'),mk('span','本机离线秒算','caption'));
    const steps=mk('div',null,'workflowStrip');
    const guides=area==='custom'
      ?[['01','录入底车','记忆品牌车型与底车成本'],['02','双轨选配','成本与对客报价独立联动'],['03','报价落账','导出客户报价单或转排单']]
      :area==='ledger'
      ?[['01','双表分治','直售与定制账目互不混杂'],['02','状态追踪','定制制作中一键标记交付'],['03','备份无忧','支持 CSV 表格与整包迁移']]
      :[['01','录入车模','自动记忆常卖品牌与底价'],['02','匹配费率','内置闲鱼淘宝抖音快捷费率'],['03','多档核价','一眼看清保本线与各档净利']];
    for(const [num,title,desc] of guides){
      const cell=mk('div',null,'workflowCell');
      cell.append(mk('q',num,'stepNum'),mk('strong',title),mk('small',desc));
      steps.append(cell);
    }
    host.replaceChildren(head,steps);
  }
}
$('hideFinance').onclick=()=>{
  storePreference('salebook.hide-finance',String(readPreference('salebook.hide-finance')!=='true'));
  renderHome();
};
function showThemes(){
  const active=applyTheme();
  $('themeChoices').replaceChildren(...themes.map(([key,label,english,colors])=>{
    const button=mk('button',null,'themeTile'),swatches=mk('div',null,'swatches');
    for(const color of colors){const sample=mk('span');sample.style.backgroundColor=color;swatches.append(sample);}
    button.setAttribute('aria-pressed',String(active===key));
    button.append(swatches,mk('strong',label),mk('small',english));
    button.onclick=()=>{setTheme(key);showThemes();$('themeChoices').querySelector('[aria-pressed=true]').focus({preventScroll:true});};
    return button;
  }));
  if(!$('themePicker').open)openDialog($('themePicker'));
}
$('themes').onclick=$('themesSettings').onclick=showThemes;
document.querySelectorAll('[data-area]').forEach(btn=>btn.onclick=()=>navigate(btn.dataset.area));
let flow=[],stepIndex=0,calculator='',onResult=false;
const stepNames={vehicle:'车辆资料',parts:'改装项目',fees:'平台与费用'};
const stepPath=i=>calculator+(i===0?'':'/'+(flow[i] ?? 'result'));

function setupFlow(){
  flow=kind==='custom'?['vehicle','parts','fees']:['vehicle','fees'];
  $('steps').replaceChildren(...flow.map((key,i)=>{
    const button=mk('button');
    button.dataset.step=key;
    button.append(mk('span',i+1),mk('b',stepNames[key]));
    button.onclick=()=>visitStep(i);
    return button;
  }));
}
function displayStep(i){
  const active=flow[i];
  stepIndex=i;
  estimate.memory.close();
  message('stepNotice');
  $('pricing').dataset.step=active;
  for(const section of estimate.querySelectorAll('[data-pane]')){
    section.hidden=section.dataset.pane!==active || (section.id==='quickInputs' && !profitPage);
  }
  $('costSlot').hidden=profitPage;
  for(const [index,btn] of [...$('steps').children].entries()){
    if(index===i)btn.setAttribute('aria-current','step');
    else btn.removeAttribute('aria-current');
    btn.classList.toggle('passed',index<i);
  }
  text('prevStep',i===0?'返回选择':'上一步');
  const next=flow[i+1];
  text('nextStep',!next?(profitPage?'查看净利润':'查看报价方案'):next==='parts'?'选择改装项目':'确认平台与费用');
}
function problemStep(){
  if(decimal(one(estimate,'cost').value)==null)
    return ['vehicle',kind==='custom'?'请填写有效的底车成本。':'请填写有效的进货成本。'];
  if(profitPage && decimal($('manual').value)==null)
    return ['vehicle','请填写有效的成交价。'];
  if(kind==='custom'){
    const badPart=Object.values(estimate.parts).some(value=>decimal(value)==null);
    if(!profitPage && !badPart){
      const missing=Object.keys(estimate.parts).filter(key=>!estimate.partQuotes[key]?.trim());
      if(missing.length)return ['parts','请填写'+missing.join('、')+'的对客报价，免费项目请填 0。'];
    }
    const total=one(estimate,'baseQuote').value.trim();
    const values=Object.values(readPartQuotes(estimate));
    const base=total?decimal(total):0;
    if(badPart || (!profitPage && (base==null || values.includes(null) || values.reduce((sum,x)=>sum+x,base)>LIMIT)))
      return ['parts','请检查所选改装项目的成本与报价。'];
  }
  if(!pricedOrder)return ['fees','请检查运费、包装及平台费率。'];
  return null;
}
function visitStep(i){
  if(i<0)return navigate(pathsFor(kind));
  if(i>flow.length || i===stepIndex)return;
  const issue=i>stepIndex && problemStep();
  if(issue && flow.indexOf(issue[0])<i){
    if(flow[stepIndex]!==issue[0])navigate(stepPath(flow.indexOf(issue[0])));
    message('stepNotice',issue[1]);
    $('stepNotice').scrollIntoView({block:'nearest'});
    return;
  }
  navigate(stepPath(i));
}
$('prevStep').onclick=()=>visitStep(stepIndex-1);
$('nextStep').onclick=()=>visitStep(stepIndex+1);
$('revise').onclick=()=>navigate(calculator);
$('switchLedger').onclick=()=>navigate('ledger');
estimate.addEventListener('input',()=>message('stepNotice'));
$('clear').onclick=()=>{
  fillForm(estimate,{...baseDraft(),kind});
  selected=1;mode=profitPage?'manual':'tier';$('manual').value='';
  estimate.memory.close();
  message('stepNotice');
  updateQuote();saveDraft();
  if(stepIndex)navigate(calculator);
  else window.scrollTo(0,0);
};
function profitStatus(data) {
  return (data.profit<0?'亏本 '+amount(Math.abs(data.profit)):'净赚 '+gain(data.profit))+' · 利润率 '+margin(data);
}
function updateFloat() {
  const button=$(onResult?'useQuote':'nextStep').getBoundingClientRect();
  const hero=$('hero').getBoundingClientRect();
  const screen=window.visualViewport?.height ?? innerHeight;
  const visibleButton=button.height>0 && button.bottom>0 && button.top<screen-8;
  $('floating').hidden=!(innerWidth<780 && calculator && hero.bottom<=0 && result && !visibleButton);
}
window.addEventListener('scroll',updateFloat,{passive:true});
window.addEventListener('resize',updateFloat);
window.visualViewport?.addEventListener('resize',()=>{
  const viewport=window.visualViewport;
  document.documentElement.style.setProperty('--visual-height',viewport.height+'px');
  document.documentElement.style.setProperty('--keyboard-inset',Math.max(0,innerHeight-viewport.height-viewport.offsetTop)+'px');
  updateFloat();
});
$('jumpQuote').onclick=()=>window.scrollTo(0,0);
$('floatBook').onclick=()=>openQuoteEntry();

function updateQuote() {
  if(page!=='normal' && page!=='custom')return;
  const order=getOrder(estimate);
  pricedOrder=order;
  text('quoteTitle',order?[order.brand,order.title,order.color,order.scale].filter(Boolean).join(' · '):'');
  const floor=order&&suggest(order,0);
  const targets=activeTargets(book,kind);
  const tiers=targets.map(target=>order&&suggest(order,target));
  const itemPrice=order ? quoteSum(order):null;
  $('itemSummary').hidden=kind!=='custom' || profitPage;
  $('outgoingItems').hidden=$('itemSummary').hidden || !order;
  if(!$('outgoingItems').hidden){
    $('outgoingItems').replaceChildren(...publicItems(order).map(({label,price})=>{
      const row=mk('div');
      row.append(mk('dt',label),mk('dd',price));
      return row;
    }));
  }
  text('itemTotal',itemPrice==null?'—':amount(itemPrice));
  $('useItems').disabled=itemPrice==null;
  $('useItems').setAttribute('aria-pressed',String(mode==='parts'));
  selected=Math.max(0,Math.min(selected,tiers.length-1));
  if(mode==='tier' && !tiers[selected] && tiers.some(Boolean)) selected=tiers.findIndex(Boolean);
  const quoteInput=$('manual').value.trim();
  const manual=decimal(quoteInput);
  result=mode==='tier'?tiers[selected]:order && mode==='parts' && itemPrice!=null?settle(order,itemPrice):order && mode==='manual' && manual!=null?settle(order,manual):null;
  const label=profitPage?(result?.profit<0?'亏本差额':'实得净利润'):mode==='parts'?'分项总报价':'建议卖价';
  text('earnLabel',profitPage?'总成本支出':'净利润');
  text('priceLabel',label);
  $('hero').classList.toggle('awaiting',!result);
  text('quote',result?(profitPage?gain(result.profit):amount(result.price)):
    !one(estimate,'cost').value||profitPage&&!quoteInput?(profitPage?'填写卖价与成本':'填写成本后计算'):'请核对金额');
  $('quote').classList.toggle('loss',profitPage && result?.profit<0);
  $('quote').classList.toggle('long',!!result && result.price>=10000000);
  text('earn',result?(profitPage?amount(result.spent):gain(result.profit)):'—');
  text('profitRate',result?margin(result):'—');
  text('floor',floor?amount(floor.price):'—');
  text('heroFee',result?amount(result.service):'—');
  $('earn').classList.toggle('loss',!profitPage && result?.profit<0);
  $('manual').placeholder=tiers[selected]?cash(tiers[selected].price):'0.00';
  const feedback=$('liveResult');
  feedback.hidden=profitPage && !!result;
  feedback.classList.toggle('loss',result?.profit<0);
  feedback.textContent=result
    ? profitStatus(result)+' · 总成本 '+amount(result.spent)+' · 平台扣费 '+amount(result.service)
    : profitPage?'填好成本与售价后计算净利润':'请选择可用的利润档位。';
  $('profitBreakdown').replaceChildren(...(profitPage && result?breakdown(order,result):[]));
  $('profitBreakdown').hidden=!profitPage || !result;
  $('tierBreakdown').replaceChildren(...(!profitPage && result && order?breakdown(order,result):[]));
  $('tierReceiptCard').hidden=profitPage || !result || !order;
  message('costError',mode==='manual' && quoteInput && manual==null
    ? '请输入有效售价，最多两位小数。'
    : order ? !profitPage && tiers.some(row=>!row)?'部分档位超出可报价金额范围。':''
      : one(estimate,'cost').value ? '请检查成本、运费、费率和已选定制项金额。':'');
  const choices=document.querySelector('.choices');
  if(choices.children.length!==tiers.length) {
    choices.replaceChildren(...tiers.map((_,i)=>{
      const button=mk('button',null,'choice');
      button.append(mk('span',(i+1)+' 档'),mk('strong'),mk('span'));
      button.onclick=()=>{selected=i;mode='tier';updateQuote();saveDraft();};
      return button;
    }));
  }
  [...choices.children].forEach((button,i)=>{
    button.disabled=!tiers[i];
    button.setAttribute('aria-pressed',String(mode==='tier'&&selected===i));
    button.children[1].textContent=tiers[i]?amount(tiers[i].price):'—';
    button.children[2].textContent='+'+amount(targets[i]);
  });
  document.querySelectorAll('[data-adjust]').forEach(button=>button.disabled=button.dataset.adjust==='floor'?!floor:!result);
  $('useQuote').disabled=!result || !storeOK;
  $('floatBook').disabled=$('useQuote').disabled;
  $('makeQuote').disabled=!result;
  $('explain').disabled=!result;
  text('floatPrice',result?amount(result.price):'');
  text('floatGain',result?(result.profit<0?'亏本 '+amount(-result.profit):'净利 '+gain(result.profit)):'');
  $('floatGain').classList.toggle('loss',result?.profit<0);
  updateFloat();
}
$('useItems').onclick=()=>{
  const price=pricedOrder?quoteSum(pricedOrder):null;
  if(price==null)return;
  mode='parts';$('manual').value='';updateQuote();saveDraft();
};
$('manual').oninput=()=>{mode='manual';updateQuote();saveDraft();};
document.querySelectorAll('[data-adjust]').forEach(button=>button.onclick=()=>{
  const operation=button.dataset.adjust;
  const base=result?.price;
  const price={
    floor:pricedOrder?suggest(pricedOrder,0)?.price:null,
    round:base==null?null:Math.floor(base/100)*100,
    five:base==null?null:Math.max(0,base-500),
    ten:base==null?null:Math.max(0,base-1000)
  }[operation];
  if(price==null)return;
  $('manual').value=cash(price);mode='manual';updateQuote();saveDraft();
});
function breakdown(order,calculation) {
  const detail=[
    [order.kind==='custom'?'底车成本':'进货成本',order.cost],
    ...Object.entries(order.parts),['卖家运费',order.shipping],['包装及其他',order.extra],
    ['平台服务费 '+percent(order.rate),calculation.service],['总支出',calculation.spent],['净利润',calculation.profit]
  ];
  return detail.map(([name,value])=>{
    const row=mk('div');row.append(mk('dt',name),mk('dd',amount(value),name==='净利润' && value<0?'loss':null));return row;
  });
}
$('explain').onclick=()=>{
  if(!pricedOrder || !result)return;
  $('breakdown').replaceChildren(...breakdown(pricedOrder,result));
  openDialog($('details'));
};
function showEntryPreview() {
  const custom=form.dataset.kind==='custom';
  const quotes=custom?readCustomQuotes(form):null;
  const priceInput=one(form,'price');
  $('entryQuoteMode').hidden=!custom;
  if(custom){
    const parts=Object.keys(form.parts);
    const complete=quotes.subtotal!=null &&
      (quotes.baseQuote!=null || parts.length>0) &&
      parts.every(part=>Object.hasOwn(quotes.partQuotes,part));
    if(entryUsesQuoteTotal)priceInput.value=complete?cash(quotes.subtotal):'';
    const reset=$('resetEntryPrice');
    reset.hidden=entryUsesQuoteTotal;
    reset.disabled=!complete;
    let hint='选好改装项目后自动填价，底车对客价选填。';
    if(!entryUsesQuoteTotal)hint='使用当前成交价，也可按分项重新汇总。';
    else if(complete)hint=quotes.baseQuote==null?'已按分项报价填入，底车未单独计价。':'已按底车对客价与各项改装报价合计。';
    else if(parts.length || quotes.baseQuote!==undefined)hint='请检查各项对客报价，免费项目填 0。';
    text('entryPriceHint',hint);
  }
  const order=getOrder(form,quotes);
  const price=decimal(priceInput.value);
  const result=order && price!=null ? settle(order,price):null;
  text('balance',result?profitStatus(result)+' · 总支出 '+amount(result.spent):'填好成本与成交价后显示盈亏');
  $('balance').classList.toggle('loss',result?.profit<0);
}
$('resetEntryPrice').onclick=()=>{
  entryUsesQuoteTotal=true;
  showEntryPreview();
  one(form,'price').focus();
};
function openEntry(entry=null,quoteOrder=null,price=null) {
  editing=entry;
  entryUsesQuoteTotal=entry==null && price==null;
  const source=entry ?? quoteOrder;
  const order=source?draftFor(source):{...baseDraft(),kind:page==='ledger'?ledgerKind:kind};
  if(entry){
    const {name,scale}=titleParts(entry);
    order.title=name;
    order.scale=scale;
  }
  form.memory.close();
  fillForm(form,order);
  one(form,'kind').value=order.kind;
  one(form,'price').value=entry?cash(entry.price):price!=null?cash(price):'';
  one(form,'date').value=entry?.date ?? dayOf();
  one(form,'status').value=entry?.status ?? (entry?'delivered':'making');
  one(form,'customer').value=entry?.customer ?? '';
  one(form,'note').value=entry?.note ?? '';
  text('editTitle',entry?'编辑交易':'记一笔');
  $('remove').hidden=!entry;
  message('entryError');
  showEntryPreview();
  openDialog($('editor'));
}
function openQuoteEntry() {
  if(!storeOK || !pricedOrder || !result)return;
  openEntry(null,pricedOrder,result.price);
}
$('useQuote').onclick=openQuoteEntry;
$('newSale').onclick=()=>openEntry();

async function saveLocal(ops) {
  if (!storeOK) throw Error('本机存储不可用，未保存');
  const next=await enqueue(ops);
  adopt(next);
  void refresh();
  return next;
}
form.onsubmit=async event=>{
  event.preventDefault();
  if($('saveEntry').disabled)return;
  form.memory.rememberAll();
  const data=getOrder(form),price=decimal(one(form,'price').value);
  if(!data || price==null)return message('entryError','请填写有效的成本、成交价和费用。');
  const original=editing;
  const row={...data,price,id:original?.id ?? uid(),date:one(form,'date').value,time:original?.time ?? Date.now()};
  if(row.kind==='custom') {
    row.status=one(form,'status').value;
    row.customer=one(form,'customer').value.trim();
    row.note=one(form,'note').value.trim();
  }
  if(!isEntry(row))return message('entryError','请检查日期和交易内容。');
  $('saveEntry').disabled=true;
  try {
    await saveLocal([{type:'entry',key:row.id,before:original,after:row}]);
    $('editor').close();
    navigate(pathsFor(row.kind)+'-ledger');
    orderStatus='all';platform='全部';$('search').value='';
    if (!visible(row))period='all';
    renderBook();
    toast('已保存到本机');
  } catch(error){message('entryError',error.message);}
  finally{$('saveEntry').disabled=false;}
};
$('remove').onclick=async()=>{
  const entry=editing;
  if(!entry || !await confirmAction('删除这笔记录？',entry.title || '删除后将从记账本移除。'))return;
  try {
    await saveLocal([{type:'entry',key:entry.id,before:entry,after:null}]);
    $('editor').close();
    toast('已删除');
  } catch(error){message('entryError',error.message);}
};

function visible(row) {
  if(row.kind!==ledgerKind)return false;
  if(ledgerKind==='custom' && orderStatus!=='all' && (row.status ?? 'delivered')!==orderStatus)return false;
  const today=dayOf();
  if(period==='day' && row.date!==today || period==='month' && row.date.slice(0,7)!==today.slice(0,7))return false;
  if(platform!=='全部' && row.platform!==platform)return false;
  const term=$('search').value.trim().toLocaleLowerCase();
  return !term || [row.title,row.brand,row.color,row.scale,row.customer,row.note].some(value=>value?.toLocaleLowerCase().includes(term));
}
function filtered() {
  return book.entries.filter(visible).sort((a,b)=>b.date.localeCompare(a.date)||b.time-a.time);
}
function queryEntry(row) {
  const parsed=titleParts(row);
  return {...row,title:parsed.name,scale:parsed.scale};
}
function renderBook() {
  if(page!=='ledger')return;
  const rows=filtered(), sum=totals(rows);
  const custom=ledgerKind==='custom';
  document.querySelectorAll('[data-ledger]').forEach(btn=>btn.setAttribute('aria-pressed',String(btn.dataset.ledger===ledgerKind)));
  document.querySelectorAll('[data-state]').forEach(btn=>btn.setAttribute('aria-pressed',String(btn.dataset.state===orderStatus)));
  document.querySelectorAll('[data-period]').forEach(btn=>btn.setAttribute('aria-pressed',String(btn.dataset.period===period)));
  mark($('filter'),platform);
  text('ledgerTitle',custom?'定制车排单与成交':'直售车成交明细');
  text('sumLabel',{day:'今日净利润',month:'本月净利润',all:'累计净利润'}[period]);
  text('totalProfit',amount(sum.profit));$('totalProfit').classList.toggle('loss',sum.profit<0);
  text('sales',amount(sum.price));text('spent',amount(sum.spent));text('count',rows.length+' 笔');
  text('waitingCount',book.entries.filter(row=>row.kind==='custom' && row.status==='making').length+' 台');
  $('waitingMetric').hidden=!custom;
  $('states').hidden=!custom;
  $('search').placeholder=custom?'搜索车型、品牌、颜色、客户或备注':'搜索车型、品牌或颜色';
  $('clearSearch').hidden=!$('search').value;
  $('empty').hidden=!!rows.length;
  const ledgerCount=book.entries.filter(row=>row.kind===ledgerKind).length;
  const otherCount=book.entries.length-ledgerCount;
  let emptyText='当前入口还没有交易记录。';
  if(!storeOK)emptyText=storageReadFailed?'本机账本暂时无法读取。':'正在读取本机账本。';
  else if(ledgerCount)emptyText='当前筛选无结果，此账本共有 '+ledgerCount+' 笔记录。';
  else if(otherCount)emptyText='此账本还没有交易，另一类账本有 '+otherCount+' 笔。';
  text('ledgerEmptyText',emptyText);
  $('showAllEntries').hidden=!ledgerCount;
  $('emptyRecovery').hidden=book.entries.length>0 || (!storeOK && !storageReadFailed);
  $('csv').disabled=!rows.length;
  $('newSale').disabled=!storeOK;
  $('normalTable').hidden=custom || !rows.length;
  $('customTable').hidden=!custom || !rows.length;
  const active=$(custom?'customTable':'normalTable');
  active.replaceChildren(...rows.map(row=>{
    const item=mk('article',null,'ledgerRow'),button=mk('button',null,'ledgerOpen');
    const calculation=settle(row,row.price),model=queryEntry(row);
    const image=mk('span',null,'vehicleThumb');
    image.append(m4Svg('m4-badge'));
    const identity=mk('div',null,'rowIdentity');
    const name=[model.brand,model.title].filter(Boolean).join(' · ') || '未命名车模';
    identity.append(mk('strong',name),mk('small',[model.color,model.scale,row.platform].filter(Boolean).join(' · ')));
    const tags=mk('div',null,'rowTags');
    tags.append(mk('span',row.date));
    if(custom)tags.append(mk('span',STATUS[row.status] ?? '已交付'));
    identity.append(tags);
    const figures=mk('div',null,'rowFigures');
    figures.append(mk('strong',gain(calculation.profit),calculation.profit<0?'loss':null),mk('small','成交 '+amount(row.price)));
    button.append(image,identity,figures);
    button.setAttribute('aria-label','查看交易 '+name);
    button.onclick=()=>openEntry(row);
    item.append(button);
    if(custom && row.status==='making') {
      const deliver=mk('button','标记已交付','micro primary deliver');
      deliver.onclick=async()=>{
        deliver.disabled=true;
        try{
          await saveLocal([{type:'entry',key:row.id,before:row,after:{...row,status:'delivered'}}]);
          toast('已标记交付');
        }catch(error){toast(error.message);deliver.disabled=false;}
      };
      item.append(deliver);
    }
    return item;
  }));
}
function modelArt(title) {
  const clean=title.toLowerCase().replace(/[\s-]+/g,'');
  const aliases={m3:['e30','m3'],gt3rs:['gt3rs'],carrera:['911'],countach:['countach','康塔什'],
    amggt:['amggt'],g63:['g63'],r34:['r34']};
  for(const id of ['gt3rs','carrera','amggt','g63','rs6','r34','f40','countach','supra','ae86','nsx','rx7','x3','x5','x7','m3','m4','series3','series5','series7']){
    const terms=aliases[id] ?? [id,id.replace('series','')+'系'];
    if(terms.some(term=>clean.includes(term)))return catalogue.find(asset=>asset.id===id);
  }
  return null;
}
const ledgerFilters={};
$('search').oninput=renderBook;
$('clearSearch').onclick=()=>{$('search').value='';renderBook();$('search').focus();};
$('showAllEntries').onclick=()=>{
  period='all';orderStatus='all';platform='全部';$('search').value='';
  renderBook();
};
document.querySelectorAll('[data-state]').forEach(btn=>btn.onclick=()=>{
  orderStatus=btn.dataset.state;
  if(orderStatus==='making')period='all';
  renderBook();
});
document.querySelectorAll('[data-period]').forEach(button=>button.onclick=()=>{
  period=button.dataset.period;renderBook();
});
buttons($('filter'),['全部',...PLATFORMS],name=>{platform=name;renderBook();});
$('csv').onclick=()=>shareFile(pane[ledgerKind]+'记账表-'+dayOf()+'.csv',ledgerCSV(filtered().map(queryEntry),ledgerKind),'text/csv;charset=utf-8').catch(error=>toast(error.message));

function showPage(key) {
  if(key===route)return;
  const [name,stage]=key.split('/');
  const next=Object.hasOwn(routes,name)?routes[name]:routes.home;
  const continuing=calculator===name;
  if(page==='normal' || page==='custom'){
    if(!onResult && stepIndex===0)estimate.memory.rememberAll();
    saveDraft();
  }
  if(page==='ledger')ledgerFilters[ledgerKind]={period,orderStatus,platform,term:$('search').value};
  route=key;
  page=next.page;
  profitPage=!!next.profit;
  const ledger=page==='ledger', home=page==='home',chooser=page==='chooser';
  calculator=page==='normal'||page==='custom'?name:'';
  onResult=!!calculator && stage==='result';
  $('home').hidden=!home;
  $('chooser').hidden=!chooser;
  $('history').hidden=!ledger;
  $('pricing').hidden=!calculator || onResult;
  $('delivery').hidden=!onResult;
  $('pricing').classList.toggle('profitPage',profitPage);
  $('wordmark').hidden=$('homeActions').hidden=!home;
  $('goHome').hidden=$('routeHeadBox').hidden=$('routeTitle').hidden=$('routeActions').hidden=home;
  $('clear').hidden=!calculator || onResult;
  $('revise').hidden=!onResult;
  $('newSale').hidden=!ledger;
  $('floatBook').hidden=!onResult;
  const heading=onResult?pane[page]+(profitPage?'利润明细':'报价方案'):next.title;
  text('routeTitle',heading);
  document.title=home?'车模助手':heading+' · 车模助手';
  if(home){renderHome();}
  else if(chooser){
    for(const group of $('chooser').querySelectorAll('.homeGroup'))group.hidden=group.id!==name+'Tools';
    renderChooser(name);
  }
  else if(ledger){
    ledgerKind=next.ledger;
    const saved=ledgerFilters[ledgerKind];
    period=saved?.period ?? 'all';
    orderStatus=saved?.orderStatus ?? 'all';
    platform=saved?.platform ?? '全部';
    $('search').value=saved?.term ?? '';
    renderBook();
    void refresh();
  }else{
    kind=page;
    text('checkHeading',profitPage?'费用与净利':kind==='custom'?'对客报价':'核算结果');
    text('inputPriceLabel',kind==='custom'?'客户成交总卖价':'卖价 / 买家出价');
    $('checkPrice').hidden=!profitPage && kind==='normal';
    $('quickInputs').hidden=!profitPage;
    $('manualField').hidden=$('bargaining').hidden=!profitPage;
    $('plans').hidden=profitPage;
    $('makeQuote').hidden=kind!=='custom' || profitPage;
    $('feeMetric').hidden=!profitPage || kind!=='custom';
    estimate.querySelector('.quoteLane').hidden=profitPage;
    $('useQuote').querySelector('span').textContent=profitPage?'按此成交价记账':kind==='custom'?'按当前报价记账':'按此建议价记账';
    text('crossQuote',profitPage?'带当前资料去定卖价':'带当前资料去查利润');
    if(profitPage)$('quickInputs').append($('manualField'),$('primaryCost'),$('bargaining'));
    else{
      $('costSlot').append($('primaryCost'));
      $('checkPrice').append($('manualField'),$('bargaining'));
    }
    estimate.memory.close();
    if(!continuing){
      loadDraft();
      setupFlow();
    }
    updateQuote();
    const requested=onResult?flow.length:Math.max(0,flow.indexOf(stage));
    const issue=problemStep();
    // A stale deep link, back gesture or a cleared draft must not bypass validation.
    if(issue && flow.indexOf(issue[0])<requested){
      const path=stepPath(flow.indexOf(issue[0]));
      history.replaceState(null,'','#'+path);
      showPage(path);
      message('stepNotice',issue[1]);
      $('stepNotice').scrollIntoView({block:'nearest'});
      return;
    }
    if(onResult){
      $('delivery').prepend($('hero'));
    }else{
      $('steps').after($('hero'));
      displayStep(requested);
    }
  }
  window.scrollTo(0,0);
  updateFloat();
}
const currentRoute=()=>location.hash.slice(1) || 'home';
function navigate(key) {
  if(key!==currentRoute())location.hash=key==='home'?'':key;
  showPage(key);
}
window.addEventListener('hashchange',()=>showPage(currentRoute()));
document.querySelectorAll('[data-route]').forEach(tile=>tile.onclick=()=>navigate(tile.dataset.route));
$('goHome').onclick=()=>navigate('home');
$('crossQuote').onclick=()=>{
  if(!profitPage && result)$('manual').value=cash(result.price);
  navigate(pathsFor(kind)+(profitPage?'-price':'-profit'));
};

function previewBuyerQuote() {
  if(!quoteSource)return;
  displayedQuote=customerQuote(quoteSource.order,quoteSource.price,$('quoteShowPrices').checked);
  renderQuote($('quotePreview'),displayedQuote);
  message('quoteMessage');
  $('quoteFallback').hidden=true;
  $('quoteImageFallback').hidden=true;
  if($('quoteImageFallback').src.startsWith('blob:'))URL.revokeObjectURL($('quoteImageFallback').src);
  $('quoteImageFallback').removeAttribute('src');
  const current=displayedQuote;
  quotePNG=null;
  $('saveQuote').disabled=true;
  void quoteImage(current).then(blob=>{
    if (displayedQuote!==current) return;
    quotePNG=blob;
    $('saveQuote').disabled=false;
  }).catch(error=>message('quoteMessage',error.message));
}
$('makeQuote').onclick=()=>{
  if(!result || pricedOrder.kind!=='custom')return;
  quoteSource={order:structuredClone(pricedOrder),price:result.price};
  $('quoteShowPrices').checked=true;
  previewBuyerQuote();
  openDialog($('customerQuote'));
};
$('quoteShowPrices').onchange=previewBuyerQuote;
$('copyQuote').onclick=async()=>{
  const quote=quoteText(displayedQuote);
  try {
    if(inNative)await nativeCall('copy',{text:quote});
    else await navigator.clipboard.writeText(quote);
    message('quoteMessage','已复制报价文案');
  } catch {
    const fallback=$('quoteFallback');
    fallback.value=quote;
    fallback.rows=quote.split('\n').length;
    fallback.hidden=false;
    fallback.select();
    message('quoteMessage','长按选中文字，然后复制。');
  }
};
$('saveQuote').onclick=async()=>{
  const button=$('saveQuote');
  button.disabled=true;
  try {
    if(!quotePNG)return;
    const img=$('quoteImageFallback');
    if(img.src.startsWith('blob:'))URL.revokeObjectURL(img.src);
    img.src=URL.createObjectURL(quotePNG);img.hidden=false;
    await shareFile('车模报价单-'+dayOf()+'.png',quotePNG,'image/png');
    message('quoteMessage','可通过系统菜单保存，或长按图片。');
  } catch(error){message('quoteMessage',error.message);}
  finally{button.disabled=false;}
};

let optionsStart, tierDraft;
let editingTiers='normal';
for(let count=1;count<=MAX_TIERS;count++) $('tierCount').add(new Option(count+' 档',String(count)));

function settingField(name,value,unit='¥',choices=[]) {
  const {field,input}=moneyField(name,unit);
  input.value=typeof value==='number'?String(value/100):value;
  if(!choices.length)return field;
  const wrapper=mk('div',null,'quickMoney');
  const select=mk('select',null,'quickSelect');
  select.setAttribute('aria-label',name+'快选');
  select.add(new Option('快选金额',''));
  choices.forEach(value=>select.add(new Option(unit+value,String(value))));
  select.onchange=()=>{
    if(!select.value)return;
    input.value=select.value;
    select.value='';
    input.dispatchEvent(new Event('input',{bubbles:true}));
  };
  wrapper.append(field,select);
  return wrapper;
}
function stashTierInputs() {
  const draft=tierDraft[editingTiers];
  draft.targets=[...$('targetFields').querySelectorAll('input')].map(input=>input.value);
  draft.generator=[...$('generatorAmounts').querySelectorAll('input')].map(input=>input.value);
}
function renderTierInputs() {
  const draft=tierDraft[editingTiers];
  document.querySelectorAll('[data-tier-kind]').forEach(btn=>btn.setAttribute('aria-pressed',String(btn.dataset.tierKind===editingTiers)));
  $('tierCount').value=String(draft.targets.length);
  $('targetFields').replaceChildren(...draft.targets.map((value,i)=>
    settingField('第 '+(i+1)+' 档',value,'¥',QUICK_TARGETS[editingTiers])));
  $('generatorAmounts').replaceChildren(
    settingField('起始金额',draft.generator[0],'¥',QUICK_TARGETS[editingTiers]),
    settingField('档位间隔',draft.generator[1],'¥',QUICK_STEPS[editingTiers])
  );
}
$('tierCount').onchange=()=>{
  stashTierInputs();
  const size=Number($('tierCount').value);
  const draft=tierDraft[editingTiers];
  const step=decimal(draft.generator[1]) || (editingTiers==='custom'?10000:1000);
  draft.targets=draft.targets.slice(0,size);
  while(draft.targets.length<size) {
    const previous=decimal(draft.targets.at(-1) ?? '0') ?? 0;
    draft.targets.push(cash(Math.min(LIMIT,previous+step)));
  }
  renderTierInputs();
};
$('generateTiers').onclick=()=>{
  stashTierInputs();
  const draft=tierDraft[editingTiers];
  const value=createTiers(Number($('tierCount').value),decimal(draft.generator[0]),decimal(draft.generator[1]),MAX_TIERS);
  if(!value)return message('optionError','起始金额和档位间隔须为正数，且最高档不能超过金额上限。');
  draft.targets=value.map(cash);
  renderTierInputs();
  message('optionError');
};
document.querySelectorAll('[data-tier-kind]').forEach(btn=>btn.onclick=()=>{
  stashTierInputs();editingTiers=btn.dataset.tierKind;renderTierInputs();message('optionError');
});
function showSettings(panel) {
  document.querySelectorAll('[data-settings]').forEach(btn=>btn.setAttribute('aria-pressed',String(btn.dataset.settings===panel)));
  $('optionsBody').querySelectorAll('[data-panel]').forEach(section=>section.hidden=section.dataset.panel!==panel);
  $('optionsFoot').hidden=panel==='backup' || panel==='general';
  $('optionsBody').scrollTop=0;
  if(panel==='backup'){
    void refreshRecovery();
    updateCloudControls();
  }
}
document.querySelectorAll('[data-settings]').forEach(btn=>btn.onclick=()=>showSettings(btn.dataset.settings));

function renderPresetFields(presets) {
  const groups=Object.entries(SPEC).map(([part,specs])=>{
    const group=mk('details',null,'presetGroup');
    group.append(mk('summary',part));
    const body=mk('div',null,'stack');
    for(const spec of specs) {
      if(spec.label!==part)body.append(mk('h4',spec.label));
      const grid=mk('div',null,'settingsGrid');
      const pair=presets[spec.id];
      for(const [field,name] of [['cost','内部成本'],['quote','对客报价']]) {
        const control=settingField(name,pair[field]);
        control.querySelector('input').setAttribute('aria-label',spec.label+' '+name);
        control.querySelector('input').dataset.preset=spec.id;
        control.querySelector('input').dataset.field=field;
        grid.append(control);
      }
      body.append(grid);
    }
    group.append(body);
    return group;
  });
  $('customFields').replaceChildren(...groups);
}
function openOptions(panel='tiers') {
  optionsStart=structuredClone(preferences(book));
  tierDraft=Object.fromEntries(['normal','custom'].map(key=>{
    const targets=activeTargets(optionsStart,key);
    return [key,{targets:targets.map(cash),generator:[cash(targets[0]),cash(targets.length>1?targets[1]-targets[0]:targets[0])]}];
  }));
  editingTiers=page==='custom' || page==='ledger' && ledgerKind==='custom'?'custom':'normal';
  renderTierInputs();
  $('rateFields').replaceChildren(...PLATFORMS.map((name,i)=>settingField(name,optionsStart.rates[i],'%')));
  renderPresetFields(optionsStart.customPresets);
  message('optionError');message('backupStatus');
  showSettings(panel);
  openDialog($('options'));
}
$('preferences').onclick=()=>openOptions('general');
$('adjust').onclick=()=>openOptions();
$('editRates').onclick=()=>openOptions('rates');
$('adjustForm').onsubmit=async event=>{
  event.preventDefault();
  stashTierInputs();
  const targets=tierDraft.normal.targets.map(x=>decimal(x));
  const customTargets=tierDraft.custom.targets.map(x=>decimal(x));
  const rates=[...$('rateFields').querySelectorAll('input')].map(input=>decimal(input.value,9999));
  const customPresets=structuredClone(optionsStart.customPresets);
  for(const input of $('customFields').querySelectorAll('input'))customPresets[input.dataset.preset][input.dataset.field]=decimal(input.value);
  const after={...optionsStart,targets,customTargets,rates,customPresets};
  if(!settingsOK(targets) || !settingsOK(customTargets))return message('optionError','两套档位都须为从小到大排列的正金额。');
  if(rates.includes(null) || Object.values(customPresets).some(x=>x.cost==null || x.quote==null))return message('optionError','请检查费率与定制预设金额。');
  const submit=event.submitter;
  if(submit.disabled)return;
  submit.disabled=true;
  try {
    await saveLocal([{type:'settings',before:optionsStart,after}]);
    rates.forEach((rate,i)=>{if(rate!==optionsStart.rates[i])rememberRate(PLATFORMS[i],rate);});
    for (const part of freeItems) {
      const id=SPEC[part][0].id;
      for(const side of ['cost','quote']) {
        if(freeMemory[part] && customPresets[id][side]!==optionsStart.customPresets[id][side])delete freeMemory[part][side];
      }
    }
    storeFreeMemory();
    if(!estimate.rateSet)defaultsFor(estimate);
    updateQuote();saveDraft();$('options').close();toast('设置已保存');
  } catch(error){message('optionError',error.message);}
  finally{submit.disabled=false;}
};
$('backup').onclick=async()=>{
  try{
    saveDraft();
    if(!state)throw Error('本机账本尚未读取');
    if(inNative)await flushPreferences();
    const file={format:'salebook-portable',version:1,created:new Date().toISOString(),
      book,prefs:exportPreferences(),photos:state.photos};
    await shareFile('车模助手完整备份-'+dayOf()+'.json',JSON.stringify(file),'application/json');
  }catch(error){message('backupStatus',error.message);}
};
$('restore').onclick=()=>$('file').click();
let recoveryPoints=[],storageReadFailed=false,recoveryError=false,recoveryLoad=0;
async function refreshRecovery() {
  const load=++recoveryLoad;
  let points=[],readFailed=false;
  try{if(recoveryAvailable())points=await listRecovery();}
  catch{readFailed=true;}
  if(load!==recoveryLoad)return;
  recoveryPoints=points;
  const latest=points[0];
  const choose=$('recoveryPoint');
  const selected=choose.value;
  choose.replaceChildren(...points.map(point=>new Option(
    new Date(point.time).toLocaleString('zh-CN',{hour12:false})+' · '+point.count+' 笔',point.id)));
  if(points.some(point=>point.id===selected))choose.value=selected;
  $('recoveryPicker').hidden=$('recoveryActions').hidden=!latest;
  $('recoverLedger').disabled=!storeOK;
  let status='记账后自动保留最近 7 份恢复点。';
  if(latest)status='已保留 '+points.length+' 份恢复点，最近一份有 '+latest.count+' 笔。';
  if(recoveryError)status+=' 最近一次自动备份未完成，请导出 JSON。';
  if(readFailed || !recoveryAvailable())status='当前入口无法读取本机恢复点，请使用 JSON 文件备份。';
  text('recoveryState',status);
  $('recoveryNotice').hidden=!(latest && !book.entries.length && (storageReadFailed || !state?.initialized));
  if(!$('recoveryNotice').hidden)text('recoveryNoticeText','当前账本未读到交易，找到一份包含 '+latest.count+' 笔记录的本机恢复点。');
}
$('emptyRecovery').onclick=$('openRecovery').onclick=()=>openOptions('backup');
$('recoverLedger').onclick=async()=>{
  try{
    const saved=await readRecovery($('recoveryPoint').value);
    const restoreSettings=!state?.initialized;
    const detail='恢复点包含 '+saved.entries.length+' 笔交易。同编号保留当前记录。'+
      (restoreSettings?'当前入口尚无账本，会一并恢复定价预设。':'');
    if(!await confirmAction('合并恢复点？',detail))return;
    const before=book.entries.length;
    adopt(await restoreBackup(saved,[],restoreSettings));
    message('backupStatus','已补回 '+(book.entries.length-before)+' 笔交易。');
    await refreshRecovery();
  }catch(error){message('backupStatus',error.message);}
};
$('exportRecovery').onclick=async()=>{
  try{
    const saved=await readRecovery($('recoveryPoint').value);
    await shareFile('车模助手恢复点-'+dayOf()+'.json',JSON.stringify(saved),'application/json');
  }catch(error){message('backupStatus',error.message);}
};
async function mergeBackupObject(raw,statusTarget='backupStatus',restoreSettings=true){
  const portable=raw?.format==='salebook-portable';
  if(portable && raw.version!==1)throw Error('备份版本不受支持');
  const data=decode(JSON.stringify(portable?raw.book:raw));
  const description='备份包含 '+data.entries.length+' 笔交易。同编号交易保留本机版本。'+
    (restoreSettings?'定价预设将采用备份中的配置。':'保留本机的定价预设。')+
    (portable?'也会恢复词库、照片与偏好。':'');
  if(!await confirmAction('合并账本？',description))return false;
  const before=book.entries.length;
  const next=await restoreBackup(data,portable?raw.photos:[],restoreSettings);
  if(portable)await importPreferences(raw.prefs);
  adopt(next);
  Object.keys(drafts).forEach(key=>delete drafts[key]);
  Object.keys(rateMemory).forEach(key=>delete rateMemory[key]);
  Object.assign(rateMemory,readRateMemory());
  Object.keys(freeMemory).forEach(key=>delete freeMemory[key]);
  Object.assign(freeMemory,readLocalMap('salebook.parts.recent'));
  applyTheme();setArt(readPreference('salebook.art'),false);
  if(page==='normal'||page==='custom'){loadDraft();updateQuote();}
  if(statusTarget)message(statusTarget,'已合并 '+(book.entries.length-before)+' 笔交易');
  return true;
}
$('file').onchange=async event=>{
  const file=event.target.files[0];
  event.target.value='';
  if(!file)return;
  try {
    if(file.size>25*1024*1024)throw Error('备份超过 25 MB');
    await mergeBackupObject(JSON.parse(await file.text()),'backupStatus');
  } catch(error){message('backupStatus',error.message);}
};

const cloudStorageKey='salebook.cloud.v1:'+new URL('./',location.href).pathname;
function readCloudProfile(){
  try{return JSON.parse(localStorage.getItem(cloudStorageKey)) ?? {};}
  catch{return {};}
}
let cloudProfile=readCloudProfile();
let cloudPoints=[],cloudBusy=false,cloudTimer;
const cloudReady=()=>!!(cloudProfile.repoId && cloudProfile.token && cloudProfile.password);
const cloudDate=time=>new Date(time).toLocaleString('zh-CN',{hour12:false});

function writeCloudProfile(profile){
  const {token,password,...publicFields}=profile;
  // The backup payload never contains this profile. Leaving “remember” off
  // keeps the credentials only in the currently open app.
  localStorage.setItem(cloudStorageKey,JSON.stringify(profile.remember?profile:publicFields));
  cloudProfile=profile;
}
function resetCloudFields(){
  $('cloudRepository').value=cloudProfile.repository ?? '';
  $('cloudToken').value=cloudProfile.token ?? '';
  $('cloudPassword').value=cloudProfile.password ?? '';
  $('cloudRemember').checked=!!cloudProfile.remember;
  $('cloudAuto').checked=!!cloudProfile.auto;
}
function updateCloudControls(){
  const ready=cloudReady();
  $('backupCloud').disabled=cloudBusy || !ready || !storeOK || !book.entries.length;
  $('listCloud').disabled=cloudBusy || !ready;
  $('restoreCloud').disabled=cloudBusy || !ready || !storeOK || !cloudPoints.length;
  $('saveCloud').disabled=cloudBusy || !crypto.subtle;
  $('forgetCloud').disabled=cloudBusy;
  $('forgetCloud').hidden=!cloudProfile.repository;
  $('cloudRestorePanel').hidden=!cloudPoints.length;
}
async function runCloud(action){
  if(cloudBusy)return;
  cloudBusy=true;
  updateCloudControls();
  try{await action();}
  catch(error){text('cloudStatus',error.message);}
  finally{cloudBusy=false;updateCloudControls();}
}
$('saveCloud').onclick=()=>runCloud(async()=>{
  const repository=cloudRepository($('cloudRepository').value);
  const next={repository,token:$('cloudToken').value.trim(),password:$('cloudPassword').value,
    remember:$('cloudRemember').checked,auto:$('cloudAuto').checked,
    device:cloudProfile.device ?? uid()};
  text('cloudStatus','正在核对私有仓库…');
  const server=await new GitHubBackup(next).verify();
  if(cloudProfile.repoId===server.id && cloudProfile.password===next.password){
    next.lastTime=cloudProfile.lastTime;
    next.lastHash=cloudProfile.lastHash;
  }
  writeCloudProfile({...next,repoId:server.id});
  cloudPoints=[];
  text('cloudStatus','已连接私有仓库 '+repository+'。'+(next.lastTime?'上次上传 '+cloudDate(next.lastTime)+'。':'可立即上传或查找云备份。'));
  scheduleCloudBackup();
});
$('forgetCloud').onclick=()=>runCloud(async()=>{
  if(!await confirmAction('移除此设备凭证？','云端文件和本机账本都会保留。再次连接时需要重新输入令牌和备份密码。'))return;
  localStorage.removeItem(cloudStorageKey);
  cloudProfile={device:cloudProfile.device};
  cloudPoints=[];
  clearTimeout(cloudTimer);
  resetCloudFields();
  text('cloudStatus','本机凭证已移除。');
});

function scheduleCloudBackup(){
  updateCloudControls();
  if(!cloudReady() || !cloudProfile.auto || !storeOK || !book.entries.length || !navigator.onLine)return;
  clearTimeout(cloudTimer);
  cloudTimer=setTimeout(()=>{
    if(cloudBusy){scheduleCloudBackup();return;}
    void uploadCloud(false);
  },4500);
}
function uploadCloud(manual){
  return runCloud(async()=>{
    if(!storeOK || !cloudReady() || !book.entries.length)return;
    clearTimeout(cloudTimer);
    const captured=structuredClone(book);
    const fingerprint=await cloudFingerprint(captured);
    if(!manual && fingerprint===cloudProfile.lastHash)return;
    text('cloudStatus','正在加密并上传 '+captured.entries.length+' 笔交易…');
    await new GitHubBackup(cloudProfile).upload(cloudProfile.device,captured);
    const uploaded={...cloudProfile,lastHash:fingerprint,lastTime:Date.now()};
    try{writeCloudProfile(uploaded);}
    catch{cloudProfile=uploaded;}
    text('cloudStatus','云端已保存 '+captured.entries.length+' 笔交易 · '+cloudDate(uploaded.lastTime));
  });
}
$('backupCloud').onclick=()=>void uploadCloud(true);
$('listCloud').onclick=()=>runCloud(async()=>{
  cloudPoints=[];
  updateCloudControls();
  text('cloudStatus','正在查找云备份…');
  cloudPoints=await new GitHubBackup(cloudProfile).history();
  $('cloudPoint').replaceChildren(...cloudPoints.map((point,index)=>new Option(
    cloudDate(point.created)+(point.device===cloudProfile.device?' · 当前设备':''),String(index))));
  text('cloudStatus',cloudPoints.length?'找到 '+cloudPoints.length+' 份云备份。':'私有仓库内还没有云备份。');
});
$('restoreCloud').onclick=()=>runCloud(async()=>{
  const point=cloudPoints[Number($('cloudPoint').value)];
  if(!point || !storeOK)return;
  text('cloudStatus','正在读取并解密云备份…');
  const backup=await new GitHubBackup(cloudProfile).restore(point);
  if(!await mergeBackupObject(backup,'cloudStatus',!state?.initialized))text('cloudStatus','已取消恢复。');
});
resetCloudFields();
text('cloudStatus',!crypto.subtle?'此入口无法使用加密。请从 HTTPS 主屏幕应用打开。':
  cloudReady() && cloudProfile.lastTime?'上次上传 '+cloudDate(cloudProfile.lastTime)+'。':
  cloudReady()?'已保存私有云连接。':'连接专用私有仓库后可开启云备份。');

let importSession=null;
function setImportTab(tab){
  document.querySelectorAll('[data-import-tab]').forEach(btn=>btn.setAttribute('aria-pressed',String(btn.dataset.importTab===tab)));
  $('importFilePane').hidden=tab!=='file';
  $('importPastePane').hidden=tab!=='paste';
  message('importNotice');
}
document.querySelectorAll('[data-import-tab]').forEach(btn=>btn.onclick=()=>setImportTab(btn.dataset.importTab));

function resetImporter(defaultKind='auto'){
  importSession={grid:null,sourceName:'',hasHeader:true,mapping:{},partColumns:{},targetKind:defaultKind,plan:null};
  $('importConfigBox').hidden=true;
  $('importPreviewSection').hidden=true;
  $('confirmImport').disabled=true;
  text('confirmImport','确认导入');
  $('importSkipDup').checked=true;
  $('importMapperDetails').open=false;
  document.querySelectorAll('[data-import-kind]').forEach(btn=>btn.setAttribute('aria-pressed',String(btn.dataset.importKind===defaultKind)));
  message('importNotice');
}
function openImporter(defaultKind='auto'){
  if($('options').open)$('options').close();
  resetImporter(defaultKind);
  setImportTab('file');
  openDialog($('importer'));
}
$('openImport').onclick=()=>openImporter('auto');
$('openImportFromSettings').onclick=()=>openImporter('auto');
$('downloadTemplate').onclick=()=>{
  const target=page==='ledger'?ledgerKind:'normal';
  shareFile((target==='custom'?'定制车':'直售车')+'导入模板.csv',sampleImportCSV(target),'text/csv;charset=utf-8').catch(error=>message('importNotice',error.message));
};
$('fillSampleText').onclick=()=>{
  $('importText').value=[
    '日期\t品牌\t车型\t颜色\t比例\t平台\t进货成本\t卖家运费\t服务费率\t成交价',
    dayOf()+'\tNOREV\t宝马 M4 G82\t冰川白\t1:18\t闲鱼\t320\t12\t0.6%\t468',
    dayOf()+'\tAUTOart\t保时捷 911 GT3 RS\t银灰\t1:18\t淘宝\t880\t0\t1%\t1180'
  ].join('\n');
  loadImportSource(parseImportText($('importText').value),'粘贴文本');
};
$('parseTextBtn').onclick=()=>{
  try{loadImportSource(parseImportText($('importText').value),'粘贴文本');}
  catch(error){message('importNotice',error.message);}
};
$('importFileInput').onchange=async event=>{
  const file=event.target.files[0];
  event.target.value='';
  if(!file)return;
  try{
    const source=await parseImportFile(file);
    if(source.type==='backup'){
      $('importer').close();
      if(await mergeBackupObject(source.raw,null))toast('备份账本已合并');
      return;
    }
    loadImportSource(source,file.name);
  }catch(error){message('importNotice',error.message);}
};
function renderImportMapper(){
  if(!importSession?.grid)return;
  const {grid,hasHeader,mapping}=importSession;
  const cols=grid[0]?.length ?? 0;
  const sampleRow=grid[hasHeader?1:0] ?? [];
  let matched=0;
  $('importMapperGrid').replaceChildren(...IMPORT_FIELDS.map(([field,label])=>{
    const wrap=mk('label',null,'field');
    const title=mk('span',label);
    const select=mk('select',null,'specSelect');
    select.add(new Option('— 未映射 —','-1'));
    for(let c=0;c<cols;c++){
      const headName=hasHeader && grid[0][c]?grid[0][c]:'第 '+(c+1)+' 列';
      const sample=sampleRow[c]?('（'+sampleRow[c].slice(0,14)+'）'):'';
      select.add(new Option(headName+sample,String(c)));
    }
    const val=mapping[field]!=null && mapping[field]<cols?mapping[field]:-1;
    if(val>=0)matched++;
    select.value=String(val);
    select.onchange=()=>{
      if(select.value==='-1')delete importSession.mapping[field];
      else importSession.mapping[field]=Number(select.value);
      refreshImportPreview();
    };
    wrap.append(title,select);
    return wrap;
  }));
  text('importMapperSummary','字段列映射（已匹配 '+matched+' 项，点击可微调）');
}
function loadImportSource(source,label){
  message('importNotice');
  const analyzed=analyzeTable(source.grid);
  importSession.grid=source.grid;
  importSession.sourceName=label;
  importSession.hasHeader=analyzed.hasHeader;
  importSession.mapping=analyzed.mapping;
  importSession.partColumns=analyzed.partColumns;
  $('importHasHeader').checked=analyzed.hasHeader;
  $('importConfigBox').hidden=false;
  renderImportMapper();
  refreshImportPreview();
}
function refreshImportPreview(){
  if(!importSession?.grid)return;
  const plan=buildImportPlan({
    grid:importSession.grid,
    hasHeader:importSession.hasHeader,
    mapping:importSession.mapping,
    partColumns:importSession.partColumns,
    targetKind:importSession.targetKind,
    skipDuplicates:$('importSkipDup').checked,
    existingEntries:book.entries,
    makeId:uid
  });
  importSession.plan=plan;
  text('importSourceLabel',(importSession.sourceName || '外部数据').slice(0,32));
  text('importSplitBadge','直售 '+plan.summary.normalCount+' · 定制 '+plan.summary.customCount);
  text('importReadyCount',plan.entries.length+' 笔');
  text('importReadyProfit',gain(plan.summary.profit));
  $('importReadyProfit').classList.toggle('loss',plan.summary.profit<0);
  const notes=['共读取 '+plan.totalRows+' 行'];
  if(plan.duplicates)notes.push(($('importSkipDup').checked?'已跳过 ':'含 ')+plan.duplicates+' 笔重复');
  if(plan.skippedSummary)notes.push('已过滤 '+plan.skippedSummary+' 行汇总');
  if(plan.skippedInvalid)notes.push(plan.skippedInvalid+' 行缺金额未导入（可展开字段列映射调整）');
  text('importMetaNote',notes.join(' · '));
  if(!plan.entries.length && plan.skippedInvalid){
    $('importMapperDetails').open=true;
  }
  const preview=plan.entries.slice(0,5);
  $('importPreviewSection').hidden=!preview.length;
  text('importPreviewHeading','解析预览（'+(plan.entries.length>5?'前 5 / 共 '+plan.entries.length+' 笔':'共 '+plan.entries.length+' 笔')+'）');
  $('importPreviewList').replaceChildren(...preview.map(row=>{
    const item=mk('article',null,'ledgerRow');
    const box=mk('div',null,'ledgerOpen');
    const thumb=mk('span',null,'vehicleThumb');
    thumb.append(m4Svg('m4-badge'));
    const calc=settle(row,row.price);
    const info=mk('div',null,'rowIdentity');
    const title=[row.brand,row.title].filter(Boolean).join(' · ') || '未命名车模';
    info.append(mk('strong',title),mk('small',[row.color,row.scale,row.platform,'成本 '+amount(row.cost)].filter(Boolean).join(' · ')));
    const tags=mk('div',null,'rowTags');
    tags.append(mk('span',row.kind==='custom'?'定制车':'直售车'),mk('span',row.date));
    if(row.kind==='custom')tags.append(mk('span',STATUS[row.status] ?? '已交付'));
    info.append(tags);
    const fig=mk('div',null,'rowFigures');
    fig.append(mk('strong',gain(calc.profit),calc.profit<0?'loss':null),mk('small','成交 '+amount(row.price)));
    box.append(thumb,info,fig);
    item.append(box);
    return item;
  }));
  $('confirmImport').disabled=!storeOK || !plan.entries.length;
  text('confirmImport',plan.entries.length?'确认导入 '+plan.entries.length+' 笔记录':'暂无可导入记录');
}
$('importHasHeader').onchange=()=>{
  if(!importSession?.grid)return;
  importSession.hasHeader=$('importHasHeader').checked;
  renderImportMapper();
  refreshImportPreview();
};
$('importSkipDup').onchange=refreshImportPreview;
document.querySelectorAll('[data-import-kind]').forEach(btn=>btn.onclick=()=>{
  importSession.targetKind=btn.dataset.importKind;
  document.querySelectorAll('[data-import-kind]').forEach(b=>b.setAttribute('aria-pressed',String(b===btn)));
  refreshImportPreview();
});
$('confirmImport').onclick=async()=>{
  const entries=importSession?.plan?.entries;
  if(!entries?.length || $('confirmImport').disabled)return;
  $('confirmImport').disabled=true;
  try{
    await saveLocal(entries.map(row=>({type:'entry',key:row.id,before:null,after:row})));
    $('importer').close();
    const dest=importSession.plan.summary.customCount && !importSession.plan.summary.normalCount?'custom-ledger'
      :importSession.plan.summary.normalCount && !importSession.plan.summary.customCount?'direct-ledger'
      :(page==='ledger'?pathsFor(ledgerKind)+'-ledger':'direct-ledger');
    navigate(dest);
    orderStatus='all';platform='全部';$('search').value='';
    const thisMonth=dayOf().slice(0,7);
    if(entries.some(r=>r.date.slice(0,7)!==thisMonth))period='all';
    renderBook();
    toast('已导入 '+entries.length+' 笔记录');
  }catch(error){
    message('importNotice',error.message);
    $('confirmImport').disabled=false;
  }
};
$('lanSwitch').hidden=!lanHost;
$('importDesktop').hidden=!lanHost;
$('lan').hidden=lanHost!=='desktop';
text('lanInfo',lanHost?'账本默认保存在本机。启用后才连接当前地址的电脑服务。':'如需迁移先前电脑或手机上的记录，请从原入口导出，再从“备份迁移”导入。');
$('lanEnabled').onchange=async()=>{
  try{adopt(await setLAN($('lanEnabled').checked));void refresh();}
  catch(error){$('lanEnabled').checked=!!state?.lan;toast(error.message);}
};
$('importDesktop').onclick=async()=>{
  try{
    const remote=await api('book');
    if(!await confirmAction('导入电脑账本？','将合并 '+remote.book.entries.length+' 笔记录并导入电脑定价预设。'))return;
    adopt(await restoreBackup(remote.book,[],true));toast('电脑账本已合并到本机');
  }catch(error){toast(error.message);}
};
let normalShare;
async function sharePhone(payload) {
  const btn=$('share');
  btn.disabled=true;
  try {
    const {link,phone}=await api('share',payload);
    normalShare=link;
    const active=phone || link;
    $('shared').hidden=!active;
    $('share').hidden=!!phone;
    text('phoneLink',active?.url ?? '');
    if(active)$('phoneQR').src=active.qr;
    text('share',link?'关闭在线试用':'开启 30 分钟在线试用');
    text('phoneStatus',phone
      ? '在同一 Wi-Fi 下扫码，用 Safari 打开并添加到主屏幕。首次请先信任电脑生成的根证书。应用打开后等待离线准备完成。'
      : '离线版需要先在电脑配置稳定的 HTTPS 地址。临时二维码仅支持在线试用，请使用可信 Wi-Fi。');
  } catch(error){text('phoneStatus',error.message);}
  finally{btn.disabled=false;}
}
$('lan').onclick=()=>{openDialog($('phone'));void sharePhone();};
$('share').onclick=()=>sharePhone({on:!normalShare});

function adopt(next) {
  const initialRead=!state;
  const oldRate=book.rates[PLATFORMS.indexOf(estimate.dataset.platform)];
  state=next;
  book=next.book;
  if(next.recoveryFailed)recoveryError=true;
  if(book.entries.length)$('recoveryNotice').hidden=true;
  if(!estimate.rateSet && oldRate!==book.rates[PLATFORMS.indexOf(estimate.dataset.platform)])defaultsFor(estimate);
  $('lanEnabled').checked=state.lan;
  $('syncNow').hidden=!state.lan;
  if(!state.lan)text('syncText','已保存到本机');
  if(initialRead || !currentArt || !allArt().some(item=>item.id===currentArt))setArt(readPreference('salebook.art'),false);
  updateQuote();renderBook();renderHome();
  if(page==='chooser' && route)renderChooser(route.split('/')[0]);
  renderConflicts();
  scheduleCloudBackup();
}
function renderConflicts() {
  const host=$('conflicts');
  host.replaceChildren();
  host.hidden=!state?.conflicts.length;
  for(const conflict of state?.conflicts ?? []) {
    const item=mk('div',null,'conflict');
    const actions=mk('div',null,'actions');
    const keep=mk('button','保留本机修改','secondary');
    const discard=mk('button','采用电脑版本','secondary');
    const decide=async choice=>{
      try {adopt(await resolveConflict(conflict,choice));await refresh();}
      catch(error){toast(error.message);}
    };
    keep.onclick=()=>decide(true);discard.onclick=()=>decide(false);
    actions.append(keep,discard);
    item.append(mk('p',(conflict.title || '未命名交易')+' 在两端有冲突'),actions);
    host.append(item);
  }
}
async function refresh() {
  if(!storeOK || !state?.lan || pendingUpdate)return;
  pendingUpdate=true;
  try {
    const next=await sync();
    if(!next)return;
    adopt(next);
    text('syncText',next.conflicts.length?'有 '+next.conflicts.length+' 笔修改需要确认':next.pending?'待同步 '+next.pending+' 项':'已同步');
    if(next.pending && !next.conflicts.length)setTimeout(refresh,0);
  } catch {
    text('syncText','离线 · '+(state?.pending?state.pending+' 项待同步':'可继续记账'));
  } finally {pendingUpdate=false;}
}
$('syncNow').onclick=refresh;
setupEditor(estimate,()=>{updateQuote();saveDraft();});
setupEditor(form,showEntryPreview);
attachCalendar($('datePicker'),one(form,'date'),$('pickDate'),openDialog);
document.addEventListener('focusin',event=>{
  const input=event.target;
  if(input instanceof HTMLInputElement && input.inputMode==='decimal' && input.value) {
    requestAnimationFrame(()=>{if(document.activeElement===input)input.select();});
  }
});
document.addEventListener('click',event=>{
  const input=event.target;
  if(input instanceof HTMLInputElement && input.inputMode==='decimal' && input.value && window.matchMedia('(pointer: coarse)').matches)input.select();
});
paint();
applyTheme();
setArt(readPreference('salebook.art'),false);
showPage(currentRoute());
async function start() {
  try {
    await openStorage();
    const first=await localBook();
    storeOK=true;
    adopt(first);
    subscribe(async()=>{try{adopt(await localBook());}catch{}});
    if(recoveryAvailable()){
      try{await saveRecovery(prepareRecovery(first.book));}
      catch{recoveryError=true;}
    }
    await refreshRecovery();
    if(lanHost && !state.initialized && !recoveryPoints.length){
      void api('book').then(remote=>seedDesktop(remote.book,remote.revision)).then(adopt).catch(()=>{});
    }
    void refresh();
    if(inNative)await nativeCall('bootReady',{sequence:current.sequence});
  } catch {
    storeOK=false;
    storageReadFailed=true;
    if(inNative)void nativeCall('bootFailed').catch(()=>{});
    message('startup','本机账本读取失败。仍可定价，也可去备份迁移中检查已有恢复点。');
    renderBook();
    await refreshRecovery();
  }
  void requestPersistentStorage().then(granted=>text('persistenceState',granted?
    '系统已启用持久存储。':'系统未授予持久存储，请定期把备份存到“文件”。'))
    .catch(()=>text('persistenceState','无法确认持久存储，请定期把备份存到“文件”。'));
  void startUpdates();
}
$('checkUpdates').onclick=()=>void checkUpdates(true);
document.querySelectorAll('[data-apply-update]').forEach(button=>button.onclick=async()=>{
  try{saveDraft();await flushPreferences();await installUpdate();}
  catch(error){toast(error.message);}
});
window.addEventListener('online',refresh);
window.addEventListener('online',scheduleCloudBackup);
window.addEventListener('pageshow',refresh);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)void refresh();});
setInterval(()=>{if(!document.hidden)void refresh();},6500);
void start();
