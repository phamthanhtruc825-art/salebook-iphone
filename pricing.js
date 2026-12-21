import {CUSTOM_TARGETS,SPEC,presetAmounts,specLabel} from './catalog.js';

// 货币一律以分计，只有平台费率使用基点。
const BASE = 10000;
export const LIMIT = 999999999;
export const FIELDS = ['cost','shipping','extra','rate'];
export const INITIAL = [1000,2000,3000];
export const MAX_TIERS = 10;
export const PLATFORMS = ['淘宝','抖音','闲鱼','微信','其他'];
export const PARTS = ['车漆','轮毂','内饰','卡钳','配件','拉花','车标','其他定制'];
export const LEGACY_LABOR = '人工';
export const SCALES = ['1:64','1:43','1:24','1:18'];
export const STATUS = {making:'制作中',delivered:'已交付'};
export const partTotal = order => Object.values(order.parts ?? {}).reduce((a,b) => a+b,0);
export const fresh = () => ({app:'salebook',version:2,entries:[],targets:[...INITIAL],customTargets:[...CUSTOM_TARGETS],rates:PLATFORMS.map(()=>0),defaults:PARTS.map(()=>0)});
export function decimal(raw, cap = LIMIT) {
  const s = String(raw).normalize('NFKC').trim().replace('。', '.');
  if (!/^(?:[0-9]{1,7}(?:\.[0-9]{0,2})?|\.[0-9]{1,2})$/.test(s)) return null;
  const [units, part = ''] = s.split('.');
  const value = Number(units) * 100 + Number(part.padEnd(2, '0'));
  return value <= cap ? value : null;
}

export const cash = cents => (cents / 100).toFixed(2);
export const percent = bp => String(bp / 100) + '%';
export const amount = cents => (cents < 0 ? '−' : '') + '¥' + cash(Math.abs(cents));
export const margin = ({price,profit}) => price ? (profit/price*100).toFixed(2)+'%' : '—';
export const gain = cents => (cents > 0 ? '+' : '') + amount(cents);

export const validNumber = (n, max = LIMIT) => Number.isSafeInteger(n) && n >= 0 && n <= max;


export function settingsOK(values) {
  return Array.isArray(values) && values.length > 0 && values.length <= MAX_TIERS &&
    values.every((v,i) => validNumber(v) && v > (values[i-1] ?? 0));
}
function valuesOK(order) {
  const {kind,platform,parts} = order || {};
  return ['normal','custom'].includes(kind) && PLATFORMS.includes(platform) &&
    parts && typeof parts === 'object' && !Array.isArray(parts) &&
    Object.entries(parts).every(([k,v])=>kind === 'custom' && (PARTS.includes(k) || k === LEGACY_LABOR) && validNumber(v)) &&
    FIELDS.every(k => validNumber(order[k], k === 'rate' ? 9999 : LIMIT));
}
export function settle(order, price) {
  if (!valuesOK(order) || !validNumber(price)) throw new RangeError('金额或费率超出范围');
  const service = Math.floor((price * order.rate + 5000) / BASE);
  const custom = partTotal(order);
  const spent = order.cost + order.shipping + order.extra + custom + service;
  return {price, service, custom, spent, profit:price - spent};
}

// 售价 - 四舍五入的服务费 = floor((售价 × (10000 - 费率) + 4999) / 10000)。
// 倒推满足目标利润的最低整分售价，含目标为零的保本情况。
export function suggest(order, targetCents) {
  if (!valuesOK(order) || !validNumber(targetCents)) throw new RangeError('请检查费用和目标利润');
  const needed = order.cost + order.shipping + order.extra + partTotal(order) + targetCents;
  const price = Math.max(0,Math.ceil((needed * BASE - 4999) / (BASE - order.rate)));
  return price > LIMIT ? null : settle(order, price);
}

export function dayOf(date = new Date()) {
  return [date.getFullYear(), date.getMonth()+1, date.getDate()]
    .map(v => String(v).padStart(2,'0')).join('-');
}
function optionalText(value,max=60) {
  return value==null || typeof value==='string' && value.length<=max;
}

function validCustomDetails(item) {
  if (item.baseQuote!=null && (item.kind!=='custom' || !validNumber(item.baseQuote))) return false;
  const validMap=(map,check)=>map==null || typeof map==='object' && !Array.isArray(map) &&
    Object.entries(map).every(([k,v])=>item.kind==='custom' && PARTS.includes(k) &&
      Object.hasOwn(item.parts,k) && check(k,v));
  return validMap(item.partQuotes,(_k,v)=>validNumber(v)) &&
    validMap(item.specs,(k,v)=>typeof v==='string' && !!specLabel(k,v));
}

export function preferencesValid(value) {
  const ids=Object.values(SPEC).flat().map(spec=>spec.id);
  const presets=value?.customPresets;
  return !!value && settingsOK(value.targets) &&
    (value.customTargets==null || settingsOK(value.customTargets)) &&
    Array.isArray(value.rates) && value.rates.length===PLATFORMS.length && value.rates.every(n=>validNumber(n,9999)) &&
    (value.defaults==null || Array.isArray(value.defaults) && value.defaults.length===PARTS.length && value.defaults.every(n=>validNumber(n))) &&
    (presets==null || typeof presets==='object' && !Array.isArray(presets) &&
      Object.entries(presets).every(([id,v])=>ids.includes(id) && v && validNumber(v.cost) && validNumber(v.quote)));
}

export function activeTargets(book,kind) {
  return kind==='custom' ? book.customTargets ?? CUSTOM_TARGETS : book.targets;
}

export function quoteSum(order) {
  if (order.kind!=='custom' || !validNumber(order.baseQuote ?? 0)) return null;
  const total=(order.baseQuote ?? 0)+Object.values(order.partQuotes ?? {}).reduce((sum,n)=>sum+n,0);
  return validNumber(total)?total:null;
}

export function isEntry(item) {
  return !!valuesOK(item) && validNumber(item.price) && validCustomDetails(item) &&
    optionalText(item.brand) && optionalText(item.color) &&
    (item.scale == null || item.scale === '' || SCALES.includes(item.scale)) &&
    (item.status == null || (item.kind === 'custom' && Object.hasOwn(STATUS,item.status))) &&
    (item.freeShipping == null || typeof item.freeShipping === 'boolean') &&
    (item.customer == null || typeof item.customer === 'string' && item.customer.length <= 60) &&
    (item.note == null || typeof item.note === 'string' && item.note.length <= 200) &&
    typeof item.title === 'string' && item.title.length <= 60 &&
    typeof item.id === 'string' && /^[a-f0-9]{32}$/.test(item.id) &&
    typeof item.date === 'string' && /^\d{4}-\d\d-\d\d$/.test(item.date) &&
    dayOf(new Date(item.date + 'T12:00:00')) === item.date &&
    validNumber(item.time, 8640000000000000);
}
export function totals(rows) {
  const result = {price:0, spent:0, profit:0, service:0, custom:0};
  for (const row of rows) {
    const sale = settle(row, row.price);
    for (const k in result) result[k] += sale[k];
  }
  return result;
}


export function validate(book) {
  if (book?.app !== 'salebook' || book.version !== 2 || !preferencesValid(book) ||
      !Array.isArray(book.entries) || !book.entries.every(isEntry) ||
      new Set(book.entries.map(x=>x.id)).size !== book.entries.length) throw new Error('账本格式错误，未保存');
  return book;
}

export function decode(text) {
  const raw=JSON.parse(text);
  if (raw?.app === 'chengji' && raw.version === 1 && Array.isArray(raw.entries)) {
    // 第一版的目标是百分比，单笔交易中的费率和历史成交金额原样保留。
    return validate({...fresh(),entries:raw.entries.map(row=>({...row,platform:'其他',kind:'normal',parts:{}}))});
  }
  return validate(raw);
}
// Only buyer-facing fields cross this boundary. A missing price is never inferred from cost.
export function publicItems(order) {
  const lines=[];
  if(order.baseQuote!=null)lines.push({label:'底车',price:amount(order.baseQuote)});
  for(const key of PARTS){
    if(!Object.hasOwn(order.parts,key))continue;
    const spec=specLabel(key,order.specs?.[key]);
    const label=spec && spec!==key?key+' · '+spec:key;
    const price=order.partQuotes?.[key];
    lines.push({label,price:price==null?'待确认':amount(price)});
  }
  return lines;
}

export function customerQuote(order,price,showPrices=true) {
  const {title,scale,freeShipping,brand,color}=order;
  const quote={
    title:[brand,title.trim() || '定制车模',color,scale].filter(Boolean).join(' · '),
    items:publicItems(order).map(item=>showPrices?item:{label:item.label}),
    shipping:freeShipping?'包邮':'运费由买家承担，另行确认',
    total:amount(price)
  };
  if(!quote.items.length)quote.items.push(showPrices?{label:'基础车模',price:quote.total}:{label:'基础车模'});
  const subtotal=quoteSum(order);
  if(showPrices && subtotal!=null && price!==subtotal && quote.items[0].label!=='基础车模' &&
      quote.items.every(item=>item.price!=='待确认')){
    quote.adjustment=[
      {label:'分项合计',price:amount(subtotal)},
      {label:price<subtotal?'整单优惠':'整单调价',price:(price>subtotal?'+':'')+amount(price-subtotal)}
    ];
  }
  return quote;
}

export function quoteText(quote) {
  const lines=quote.items.map(({label,price})=>'• '+label+(price?'  '+price:''));
  const adjustment=(quote.adjustment ?? []).map(row=>row.label+'  '+row.price);
  return ['定制车模报价单',quote.title,'定制项目',...lines,...adjustment,quote.shipping,'定制总报价 '+quote.total].join('\n');
}

export function toCSV(rows) {
  const cell = value => '"'+String(value ?? '').replace(/^\s*(?=[=+\-@＝＋－＠])/, "'").replaceAll('"', '""')+'"';
  const columns = [...PARTS,LEGACY_LABOR];
  const data = rows.map(row => {
    const {service,custom,profit} = settle(row, row.price);
    return [row.date,cell(row.title),row.platform,row.kind === 'custom'?'汽车模型定制':'普通',
      cash(row.price),cash(row.cost),...columns.map(k => row.parts[k] == null ? '' : cash(row.parts[k])),
      ...[custom,row.shipping,row.extra,row.rate,service,profit].map(cash),cell(row.scale),
      row.kind==='custom'?STATUS[row.status ?? 'delivered']:'',cell(row.customer),cell(row.note),
      row.freeShipping ?? row.shipping>0 ? '是' : '否'].join(',');
  });
  return '\uFEFF日期,商品名称,平台,类型,成交价,基础成本,'+columns.join(',')+',定制合计,卖家运费,其他费用,平台费率(%),平台服务费,利润,比例,排单状态,客户昵称,定金或客户备注,包邮\r\n'+data.join('\r\n');
}

export function ledgerColumns(kind) {
  const customized=kind==='custom';
  const columns=[
    ['日期',row=>row.date],
    ...(customized?[
      ['排单状态',row=>STATUS[row.status ?? 'delivered']],
      ['客户昵称',row=>row.customer],
      ['定金或备注',row=>row.note]
    ]:[]),
    ['品牌',row=>row.brand],['车型',row=>row.title],['颜色',row=>row.color],
    ['比例',row=>row.scale],['平台',row=>row.platform],
    [customized?'底车成本':'进货成本',row=>cash(row.cost)]
  ];
  if (customized) {
    columns.push(['底车对客价',row=>row.baseQuote==null?'':cash(row.baseQuote)]);
    columns.push(['定制规格 / 成本 / 对客价',row=>[
      ...PARTS.filter(part=>Object.hasOwn(row.parts,part)).map(part=>{
        const spec=specLabel(part,row.specs?.[part]);
        const quote=row.partQuotes?.[part];
        return [part,spec && spec!==part?spec:'','成本 '+cash(row.parts[part]),quote==null?'':'对客 '+cash(quote)].filter(Boolean).join(' / ');
      }),
      ...(row.parts[LEGACY_LABOR]!=null?['历史人工 / 成本 '+cash(row.parts[LEGACY_LABOR])]:[])
    ].join('；')]);
  }
  columns.push(['卖家运费',row=>cash(row.shipping)],['包装及其他',row=>cash(row.extra)],
    ['服务费率',row=>percent(row.rate)],['服务费',(_row,calculation)=>cash(calculation.service)],
    ['成交价',row=>cash(row.price)],['净利润',(_row,calculation)=>cash(calculation.profit)]);
  return columns;
}

export function ledgerCSV(rows,kind) {
  const fields=ledgerColumns(kind).flatMap(([name,value])=>{
    if(name!=='定制规格 / 成本 / 对客价')return [[name,value]];
    return [
      ...PARTS.flatMap(part=>[
        [part+'规格',row=>specLabel(part,row.specs?.[part]) ?? (Object.hasOwn(row.parts,part)?part:'')],
        [part+'内部成本',row=>row.parts[part]==null?'':cash(row.parts[part])],
        [part+'对客报价',row=>row.partQuotes?.[part]==null?'':cash(row.partQuotes[part])]
      ]),
      ['历史人工成本',row=>row.parts[LEGACY_LABOR]==null?'':cash(row.parts[LEGACY_LABOR])]
    ];
  });
  const cell=value=>{
    if(value==null)return '""';
    const raw=String(value);
    const safe=/^\s*[=+@＝＋－＠]/.test(raw) || (/^\s*-/.test(raw) && !/^-?\d+(\.\d+)?$/.test(raw)) ? "'"+raw:raw;
    return '"'+safe.replaceAll('"','""')+'"';
  };
  return '\uFEFF'+[fields.map(([name])=>cell(name)).join(','),...rows.filter(row=>row.kind===kind).map(row=>{
    const calculation=settle(row,row.price);
    return fields.map(([,value])=>cell(value(row,calculation))).join(',');
  })].join('\r\n');
}
