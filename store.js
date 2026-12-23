export {download,shareFile} from './device.js';

import {PARTS,LEGACY_LABOR,PLATFORMS,SCALES,STATUS,LIMIT,decimal,dayOf,settle,isEntry,decode} from './pricing.js';
import {SPEC} from './catalog.js';

export const IMPORT_FIELDS=[
  ['title','车型 / 商品名称'],
  ['cost','进货 / 底车成本'],
  ['price','成交价 / 卖价'],
  ['profit','净利润（可反推缺失项）'],
  ['date','成交日期'],
  ['brand','品牌'],
  ['color','颜色'],
  ['scale','比例'],
  ['platform','销售平台'],
  ['kind','交易类型（直售/定制）'],
  ['shipping','卖家运费'],
  ['extra','包装及其他费用'],
  ['rate','平台费率 (%)'],
  ['serviceFee','平台服务费（金额）'],
  ['customCost','改装总成本（单列）'],
  ['status','排单状态'],
  ['customer','客户昵称'],
  ['note','定金或备注']
];

const HEADER_RULES=[
  ['title',['车型','商品名称','商品','名称','品名','车名','车模','宝贝','标题','款式','型号','车款','model','title','name','item']],
  ['brand',['品牌','厂家','厂商','厂牌','制造商','brand','maker']],
  ['color',['颜色','配色','涂装','漆面','车身颜色','外观','color','colour']],
  ['scale',['比例','车模比例','尺寸','尺码','scale']],
  ['cost',['进货成本','底车成本','基础成本','拿货价','进货价','进价','底价','原价','购入价','买入价','车成本','成本价','成本','cost']],
  ['price',['成交价','成交金额','销售价','卖出价','实收金额','实收','收款','售价','卖价','订单金额','总卖价','总报价','总价','价格','金额','单价','price','amount','revenue']],
  ['profit',['净利润','净利','毛利','利润','盈亏','净赚','收益','赚','profit','gain']],
  ['date',['成交日期','交易日期','售出日期','下单日期','下单时间','付款时间','日期','时间','date','time']],
  ['platform',['销售平台','成交平台','交易平台','平台','渠道','来源','店铺','platform','channel']],
  ['kind',['交易类型','账本类型','业务类型','类型','分类','业务','kind','type']],
  ['shipping',['卖家运费','快递费','邮费','物流费','运费','shipping','freight']],
  ['extra',['包装及其他','其他费用','包装费','包材费','包材','杂费','附加费','extra','other']],
  ['rate',['服务费率','平台费率(%)','平台费率','手续费率','费率','扣点','抽成','rate']],
  ['serviceFee',['平台服务费','平台扣费','服务费','手续费','佣金','扣费','技术服务费','fee','commission']],
  ['customCost',['定制合计','改装成本','改装费','定制成本','改件成本','总改装费']],
  ['status',['排单状态','交付状态','订单状态','制作状态','状态','进度','status']],
  ['customer',['客户昵称','买家昵称','客户姓名','收件人','客户','买家','顾客','昵称','customer','buyer']],
  ['note',['定金或备注','定金或客户备注','客户备注','订单备注','定金','备注','说明','留言','note','remark']]
];

const SUMMARY_WORDS=/^(?:合计|总计|小计|汇总|本月合计|累计|total|subtotal|sum)$/i;
const SCALE_RE=/1\s*[:：]\s*(64|43|24|18)/;

const cleanHeader=s=>String(s ?? '').normalize('NFKC').trim().toLocaleLowerCase().replace(/[\s_()（）【】[\]·/\\:：\-]+/g,'');
const normText=s=>String(s ?? '').normalize('NFKC').trim();
const normKey=s=>normText(s).toLocaleLowerCase();

function decodeBytes(bytes){
  try{
    return new TextDecoder('utf-8',{fatal:true}).decode(bytes);
  }catch{
    try{return new TextDecoder('gb18030').decode(bytes);}
    catch{return new TextDecoder().decode(bytes);}
  }
}

function unescapeXML(s){
  return s.replace(/&(#x?[0-9a-fA-F]+|amp|lt|gt|quot|apos);/g,(_,code)=>{
    if(code==='amp')return '&';
    if(code==='lt')return '<';
    if(code==='gt')return '>';
    if(code==='quot')return '"';
    if(code==='apos')return "'";
    const n=code.startsWith('#x') || code.startsWith('#X')?parseInt(code.slice(2),16):parseInt(code.slice(1),10);
    return Number.isFinite(n)?String.fromCodePoint(n):'';
  });
}

function colIndex(ref){
  const letters=(ref.match(/^[A-Z]+/i)?.[0] ?? '').toUpperCase();
  let n=0;
  for(let i=0;i<letters.length;i++)n=n*26+(letters.charCodeAt(i)-64);
  return Math.max(0,n-1);
}

async function inflateRaw(bytes){
  if(typeof DecompressionStream==='function'){
    const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  const {inflateRawSync}=await import('node:zlib');
  return new Uint8Array(inflateRawSync(bytes));
}

async function unzipXLSX(buffer){
  const bytes=new Uint8Array(buffer);
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  let eocd=-1;
  for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--){
    if(view.getUint32(i,true)===0x06054b50){eocd=i;break;}
  }
  if(eocd<0)throw Error('Excel 文件已损坏或不是标准 .xlsx 格式（旧版 .xls 请另存为 .xlsx 或 .csv）');
  const count=view.getUint16(eocd+10,true);
  const cdOffset=view.getUint32(eocd+16,true);
  const files=new Map();
  let ptr=cdOffset;
  const utf8=new TextDecoder('utf-8');
  for(let i=0;i<count;i++){
    if(view.getUint32(ptr,true)!==0x02014b50)break;
    const method=view.getUint16(ptr+10,true);
    const compSize=view.getUint32(ptr+20,true);
    const nameLen=view.getUint16(ptr+28,true);
    const extraLen=view.getUint16(ptr+30,true);
    const commentLen=view.getUint16(ptr+32,true);
    const localOffset=view.getUint32(ptr+42,true);
    const name=utf8.decode(bytes.subarray(ptr+46,ptr+46+nameLen));
    ptr+=46+nameLen+extraLen+commentLen;
    if(!/^xl\/(?:sharedStrings\.xml|workbook\.xml|_rels\/workbook\.xml\.rels|worksheets\/sheet\d+\.xml)$/i.test(name))continue;
    if(view.getUint32(localOffset,true)!==0x04034b50)continue;
    const lName=view.getUint16(localOffset+26,true);
    const lExtra=view.getUint16(localOffset+28,true);
    const start=localOffset+30+lName+lExtra;
    const slice=bytes.subarray(start,start+compSize);
    const raw=method===0?slice:method===8?await inflateRaw(slice):null;
    if(raw)files.set(name,utf8.decode(raw));
  }
  return files;
}

function parseSharedStrings(xml=''){
  const list=[];
  for(const si of xml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)){
    const cleaned=si[1].replace(/<rPh\b[^>]*>[\s\S]*?<\/rPh>/g,'');
    let value='';
    for(const t of cleaned.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g))value+=unescapeXML(t[1]);
    list.push(value);
  }
  return list;
}

function parseSheetXML(xml,shared){
  const rows=[];
  for(const rowMatch of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)){
    const row=[];
    let nextCol=0;
    for(const cellMatch of rowMatch[1].matchAll(/<c\b([^>]*)(?:\/>|>([\s\S]*?)<\/c>)/g)){
      const attrs=cellMatch[1],inner=cellMatch[2] ?? '';
      const ref=attrs.match(/\br="([A-Z]+\d+)"/i)?.[1];
      const type=attrs.match(/\bt="([^"]+)"/)?.[1] ?? '';
      const col=ref?colIndex(ref):nextCol;
      nextCol=col+1;
      let text='';
      if(type==='inlineStr'){
        for(const t of inner.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g))text+=unescapeXML(t[1]);
      }else{
        const v=inner.match(/<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/)?.[1];
        if(v!=null){
          const raw=unescapeXML(v);
          text=type==='s'?(shared[Number(raw)] ?? ''):type==='b'?(raw==='1'?'是':'否'):raw;
        }
      }
      while(row.length<=col)row.push('');
      row[col]=normText(text);
    }
    if(row.some(Boolean))rows.push(row);
  }
  return rows;
}

export async function parseXLSXBuffer(buffer){
  const files=await unzipXLSX(buffer);
  const shared=parseSharedStrings(files.get('xl/sharedStrings.xml'));
  const sheetKeys=[...files.keys()].filter(k=>/^xl\/worksheets\/sheet\d+\.xml$/i.test(k))
    .sort((a,b)=>Number(a.match(/\d+/)[0])-Number(b.match(/\d+/)[0]));
  for(const key of sheetKeys){
    const rows=parseSheetXML(files.get(key),shared);
    if(rows.length)return trimGrid(rows);
  }
  throw Error('Excel 表格中没有可读取的数据行');
}

function detectDelimiter(text){
  const sample=text.split(/\r?\n/).map(s=>s.trim()).filter(Boolean).slice(0,10);
  const candidates=['\t',',',';','|'];
  let best=',',bestScore=0;
  for(const delim of candidates){
    let counts=[];
    for(const line of sample){
      let inQuote=false,c=0;
      for(let i=0;i<line.length;i++){
        const ch=line[i];
        if(ch==='"')inQuote=!inQuote;
        else if(!inQuote && ch===delim)c++;
      }
      if(c>0)counts.push(c);
    }
    if(!counts.length)continue;
    const consistent=counts.length>=Math.min(2,sample.length) && counts.every(c=>c===counts[0])?2:1;
    const score=counts.reduce((a,b)=>a+b,0)*consistent;
    if(score>bestScore){bestScore=score;best=delim;}
  }
  return bestScore>0?best:null;
}

export function parseDelimited(text,delimiter){
  const rows=[];
  let row=[],cell='',inQuote=false;
  for(let i=0;i<text.length;i++){
    const ch=text[i];
    if(inQuote){
      if(ch==='"'){
        if(text[i+1]==='"'){cell+='"';i++;}
        else inQuote=false;
      }else cell+=ch;
    }else if(ch==='"'){
      inQuote=true;
    }else if(ch===delimiter){
      row.push(cleanCell(cell));cell='';
    }else if(ch==='\r' || ch==='\n'){
      if(ch==='\r' && text[i+1]==='\n')i++;
      row.push(cleanCell(cell));cell='';
      if(row.some(Boolean))rows.push(row);
      row=[];
    }else cell+=ch;
  }
  row.push(cleanCell(cell));
  if(row.some(Boolean))rows.push(row);
  return trimGrid(rows);
}

function cleanCell(raw){
  let s=normText(raw);
  if(s.startsWith("'") && (/^'[=+@\-＝＋－＠]/.test(s) || /^'\d/.test(s)))s=s.slice(1);
  return s;
}

function trimGrid(rows){
  if(!rows.length)return [];
  const width=Math.max(...rows.map(r=>r.length));
  const padded=rows.map(r=>{
    const copy=r.slice();
    while(copy.length<width)copy.push('');
    return copy;
  });
  const keepCols=[];
  for(let c=0;c<width;c++){
    if(padded.some(r=>r[c]!==''))keepCols.push(c);
  }
  return padded.map(r=>keepCols.map(c=>r[c]));
}

function parseFreeformLines(text){
  const lines=text.split(/\r?\n/).map(s=>normText(s)).filter(Boolean);
  const rows=[];
  for(const line of lines){
    let rest=line;
    let date='';
    const dm=rest.match(/\b(20\d{2}[-/.年]\d{1,2}[-/.月]\d{1,2}日?)\b/);
    if(dm){date=dm[1];rest=rest.replace(dm[0],' ');}
    let scale='';
    const sm=rest.match(SCALE_RE);
    if(sm){scale='1:'+sm[1];rest=rest.replace(sm[0],' ');}
    let platform='';
    for(const [kw,target] of [['闲鱼','闲鱼'],['咸鱼','闲鱼'],['淘宝','淘宝'],['天猫','淘宝'],['抖音','抖音'],['抖店','抖音'],['微信','微信'],['朋友圈','微信']]){
      if(rest.includes(kw)){platform=target;rest=rest.replace(kw,' ');break;}
    }
    let cost='',price='';
    const cm=rest.match(/(?:成本|进货|进价|底车|拿货|进)\s*[:：¥￥]?\s*(\d+(?:\.\d{1,2})?)/);
    if(cm){cost=cm[1];rest=rest.replace(cm[0],' ');}
    const pm=rest.match(/(?:成交价|成交|售价|卖价|实收|卖|出)\s*[:：¥￥]?\s*(\d+(?:\.\d{1,2})?)/);
    if(pm){price=pm[1];rest=rest.replace(pm[0],' ');}
    if(!cost || !price){
      const slash=rest.match(/(?:^|\s)[¥￥]?(\d+(?:\.\d{1,2})?)\s*[/／]\s*[¥￥]?(\d+(?:\.\d{1,2})?)(?=\s|$)/);
      if(slash && !cost && !price){
        cost=slash[1];price=slash[2];rest=rest.replace(slash[0],' ');
      }else{
        const nums=[...rest.matchAll(/(?:^|\s)[¥￥]?(\d+(?:\.\d{1,2})?)(?:元)?(?=\s|$)/g)];
        if(!cost && !price && nums.length>=2){
          cost=nums[0][1];price=nums[1][1];
          rest=rest.replace(nums[0][0],' ').replace(nums[1][0],' ');
        }else if(!price && nums.length===1){
          price=nums[0][1];rest=rest.replace(nums[0][0],' ');
        }
      }
    }
    const title=rest.replace(/^[\s,，;；|·\-]+|[\s,，;；|·\-]+$/g,'').replace(/\s{2,}/g,' ').trim();
    if(cost || price)rows.push([date,title || '导入车模',scale,platform,cost,price]);
  }
  if(!rows.length)return [];
  return [['成交日期','车型','比例','销售平台','进货成本','成交价'],...rows];
}

function jsonToSource(raw){
  if(raw?.format==='salebook-portable' || raw?.app==='salebook' || raw?.app==='chengji'){
    const data=decode(JSON.stringify(raw.format==='salebook-portable'?raw.book:raw));
    return {type:'backup',portable:raw.format==='salebook-portable',raw,book:data};
  }
  const list=Array.isArray(raw)?raw:[raw?.entries,raw?.data,raw?.rows,raw?.list,raw?.items,raw?.records].find(Array.isArray);
  if(!list?.length || typeof list[0]!=='object' || list[0]===null)throw Error('JSON 文件中未找到可导入的记录列表');
  const keys=[];
  const seen=new Set();
  for(const item of list){
    if(!item || typeof item!=='object')continue;
    for(const k of Object.keys(item))if(!seen.has(k) && (typeof item[k]!=='object' || item[k]===null)){seen.add(k);keys.push(k);}
  }
  const rows=list.filter(x=>x && typeof x==='object').map(item=>keys.map(k=>item[k]==null?'':String(item[k])));
  return {type:'table',grid:trimGrid([keys,...rows])};
}

export function parseImportText(rawText){
  const text=String(rawText ?? '').replace(/^\uFEFF/,'').replace(/^sep=.\r?\n/i,'').trim();
  if(!text)throw Error('请先选择文件或粘贴需要导入的数据');
  if(text.startsWith('{') || text.startsWith('[')){
    try{return jsonToSource(JSON.parse(text));}catch{}
  }
  const delim=detectDelimiter(text);
  if(delim){
    const grid=parseDelimited(text,delim);
    if(grid.length)return {type:'table',grid};
  }
  const free=parseFreeformLines(text);
  if(free.length)return {type:'table',grid:free};
  const single=parseDelimited(text,',');
  if(single.length)return {type:'table',grid:single};
  throw Error('未能识别出有效的表格或记账文本');
}

export async function parseImportFile(file){
  if(file.size>25*1024*1024)throw Error('文件超过 25 MB 上限');
  const name=(file.name ?? '').toLowerCase();
  const buffer=await file.arrayBuffer();
  const bytes=new Uint8Array(buffer);
  const isZip=bytes.length>4 && bytes[0]===0x50 && bytes[1]===0x4b && bytes[2]===0x03 && bytes[3]===0x04;
  if(isZip || name.endsWith('.xlsx')){
    const grid=await parseXLSXBuffer(buffer);
    return {type:'table',grid,sourceName:file.name};
  }
  if(name.endsWith('.xls'))throw Error('暂不支持旧版二进制 .xls，请在表格软件中另存为 .xlsx 或 .csv 后导入');
  const parsed=parseImportText(decodeBytes(bytes));
  return {...parsed,sourceName:file.name};
}

function matchFieldForHeader(header){
  const h=cleanHeader(header);
  if(!h)return null;
  for(const part of PARTS){
    const p=cleanHeader(part);
    if(h===p+'规格' || h===p+'内部成本' || h===p+'对客报价' || h===p)return null;
  }
  if(h==='历史人工成本' || h==='人工' || h==='底车对客价')return null;
  for(const [field,aliases] of HEADER_RULES){
    for(const alias of aliases){
      if(h===cleanHeader(alias))return field;
    }
  }
  for(const [field,aliases] of HEADER_RULES){
    for(const alias of aliases){
      const target=cleanHeader(alias);
      if(target.length>=2 && h.includes(target))return field;
    }
  }
  return null;
}

export function analyzeTable(grid){
  if(!grid?.length)return {hasHeader:true,headers:[],mapping:{},partColumns:{}};
  const first=grid[0];
  let matchedCount=0,numericInFirst=0;
  for(const cell of first){
    if(matchFieldForHeader(cell) || PARTS.some(p=>cell.includes(p)))matchedCount++;
    if(parseMoney(cell)!=null && /^\d/.test(cell.trim()))numericInFirst++;
  }
  const hasHeader=matchedCount>0 || (grid.length>1 && numericInFirst===0);
  const headers=first.map((cell,i)=>hasHeader && cell?cell:'第 '+(i+1)+' 列');
  const mapping={};
  const usedCols=new Set();
  const partColumns={baseQuote:-1,legacyLabor:-1,parts:{}};

  if(hasHeader){
    headers.forEach((raw,col)=>{
      const h=cleanHeader(raw);
      if(h==='底车对客价'){partColumns.baseQuote=col;usedCols.add(col);return;}
      if(h==='历史人工成本' || h==='人工'){partColumns.legacyLabor=col;usedCols.add(col);return;}
      for(const part of PARTS){
        const p=cleanHeader(part);
        if(h===p+'规格'){partColumns.parts[part]={...(partColumns.parts[part]??{}),spec:col};usedCols.add(col);return;}
        if(h===p+'内部成本' || h===p){partColumns.parts[part]={...(partColumns.parts[part]??{}),cost:col};usedCols.add(col);return;}
        if(h===p+'对客报价'){partColumns.parts[part]={...(partColumns.parts[part]??{}),quote:col};usedCols.add(col);return;}
      }
    });
    for(const [field,aliases] of HEADER_RULES){
      const idx=headers.findIndex((h,col)=>!usedCols.has(col) && aliases.some(a=>cleanHeader(h)===cleanHeader(a)));
      if(idx>=0){mapping[field]=idx;usedCols.add(idx);}
    }
    headers.forEach((h,col)=>{
      if(usedCols.has(col))return;
      const field=matchFieldForHeader(h);
      if(field && mapping[field]==null){mapping[field]=col;usedCols.add(col);}
    });
  }

  // Fallback positional inference for headerless tables (e.g. [车型, 成本, 卖价] or [日期, 车型, 成本, 卖价])
  const sampleRows=grid.slice(hasHeader?1:0,hasHeader?8:7);
  if(mapping.cost==null && mapping.price==null && sampleRows.length){
    const colScores=headers.map((_,col)=>{
      if(usedCols.has(col))return {col,dates:0,nums:0,texts:0,avg:0};
      let dates=0,nums=0,texts=0,sum=0;
      for(const r of sampleRows){
        const v=r[col] ?? '';
        if(!v)continue;
        if(parseDateValue(v,false)){dates++;continue;}
        const m=parseMoney(v);
        if(m!=null){nums++;sum+=m;continue;}
        texts++;
      }
      return {col,dates,nums,texts,avg:nums?sum/nums:0};
    });
    if(mapping.date==null){
      const dateCol=colScores.find(s=>s.dates>=Math.ceil(sampleRows.length*0.5));
      if(dateCol){mapping.date=dateCol.col;usedCols.add(dateCol.col);}
    }
    if(mapping.title==null){
      const textCol=colScores.find(s=>!usedCols.has(s.col) && s.texts>0);
      if(textCol){mapping.title=textCol.col;usedCols.add(textCol.col);}
    }
    const numCols=colScores.filter(s=>!usedCols.has(s.col) && s.nums>0);
    if(numCols.length>=2){
      const [a,b]=numCols;
      if(a.avg<=b.avg){mapping.cost=a.col;mapping.price=b.col;}
      else{mapping.price=a.col;mapping.cost=b.col;}
    }else if(numCols.length===1){
      mapping.price=numCols[0].col;
    }
  }
  return {hasHeader,headers,mapping,partColumns};
}

export function parseMoney(raw,allowNegative=false){
  if(raw==null)return null;
  let s=String(raw).normalize('NFKC').trim();
  if(!s || s==='—' || s==='--')return null;
  s=s.replace(/[¥￥$元,\s]/g,'');
  let neg=false;
  if(s.startsWith('+'))s=s.slice(1);
  else if(s.startsWith('-') || s.startsWith('−')){
    if(!allowNegative)return null;
    neg=true;s=s.slice(1);
  }
  const num=Number(s);
  if(Number.isFinite(num) && /\.\d{3,}$/.test(s))s=num.toFixed(2);
  const cents=decimal(s,LIMIT);
  if(cents==null)return null;
  return neg?-cents:cents;
}

function parseRateBP(raw){
  if(raw==null)return null;
  let s=String(raw).normalize('NFKC').trim().replace(/[%％\s]/g,'');
  if(!s)return null;
  const num=Number(s);
  if(Number.isFinite(num) && /\.\d{3,}$/.test(s))s=num.toFixed(2);
  return decimal(s,9999);
}

export function parseDateValue(raw,fallbackToday=true){
  const s=normText(raw);
  if(!s)return fallbackToday?dayOf():null;
  // Excel date serial number (e.g. 40000 ~ 60000)
  if(/^\d{5}(?:\.\d+)?$/.test(s)){
    const serial=Math.floor(Number(s));
    if(serial>=30000 && serial<=65000){
      const utc=new Date(Date.UTC(1899,11,30)+serial*86400000);
      const iso=[utc.getUTCFullYear(),utc.getUTCMonth()+1,utc.getUTCDate()].map(n=>String(n).padStart(2,'0')).join('-');
      if(dayOf(new Date(iso+'T12:00:00'))===iso)return iso;
    }
  }
  const full=s.match(/(20\d{2}|19\d{2})\s*[-/.年]\s*(\d{1,2})\s*[-/.月]\s*(\d{1,2})/);
  if(full){
    const iso=[full[1],full[2].padStart(2,'0'),full[3].padStart(2,'0')].join('-');
    if(dayOf(new Date(iso+'T12:00:00'))===iso)return iso;
  }
  const compact=s.match(/^(20\d{2})(\d{2})(\d{2})$/);
  if(compact){
    const iso=[compact[1],compact[2],compact[3]].join('-');
    if(dayOf(new Date(iso+'T12:00:00'))===iso)return iso;
  }
  const short=s.match(/^(\d{1,2})\s*[-/.月]\s*(\d{1,2})日?$/);
  if(short){
    const year=String(new Date().getFullYear());
    const iso=[year,short[1].padStart(2,'0'),short[2].padStart(2,'0')].join('-');
    if(dayOf(new Date(iso+'T12:00:00'))===iso)return iso;
  }
  return fallbackToday?dayOf():null;
}

function normalizePlatform(raw){
  const s=normText(raw);
  if(!s)return '其他';
  if(PLATFORMS.includes(s))return s;
  if(/闲鱼|咸鱼|xianyu/i.test(s))return '闲鱼';
  if(/淘宝|天猫|taobao|tmall/i.test(s))return '淘宝';
  if(/抖音|抖店|douyin|tiktok/i.test(s))return '抖音';
  if(/微信|微店|朋友圈|私域|wechat/i.test(s))return '微信';
  return '其他';
}

function normalizeScale(raw,title=''){
  const m=String(raw || title).match(SCALE_RE);
  if(m){
    const candidate='1:'+m[1];
    if(SCALES.includes(candidate))return candidate;
  }
  return '';
}

function normalizeStatus(raw){
  const s=normText(raw);
  if(!s)return 'delivered';
  if(/制作|进行|排单|待交|待发|未交|making|pending|wip/i.test(s))return 'making';
  return 'delivered';
}

function matchSpecId(part,label){
  const clean=normText(label);
  if(!clean)return null;
  const list=SPEC[part] ?? [];
  const exact=list.find(item=>item.label===clean || item.id===clean);
  if(exact)return exact.id;
  const fuzzy=list.find(item=>clean.includes(item.label) || item.label.includes(clean));
  return fuzzy?.id ?? list[0]?.id ?? null;
}

export function entryFingerprint(row){
  const cleanTitle=normKey(row.title).replace(/\s*(?:[·|]\s*)?1:(?:64|43|24|18)$/,'').trim();
  return [row.kind,row.date,normKey(row.brand),cleanTitle,normKey(row.color),row.cost,row.price,row.platform].join('|');
}

export function buildImportPlan({grid,hasHeader,mapping,partColumns={},targetKind='auto',skipDuplicates=true,existingEntries=[],makeId}){
  const dataRows=grid.slice(hasHeader?1:0);
  const existingSet=new Set(existingEntries.map(entryFingerprint));
  const seenInBatch=new Set();
  const entries=[];
  let skippedSummary=0,skippedInvalid=0,duplicates=0;
  const now=Date.now();

  dataRows.forEach((cells,idx)=>{
    if(!cells.some(c=>normText(c)!==''))return;
    const get=field=>mapping[field]!=null && mapping[field]>=0 ? normText(cells[mapping[field]] ?? '') : '';
    const firstNonEmpty=cells.find(c=>normText(c)!=='') ?? '';
    if(SUMMARY_WORDS.test(normText(firstNonEmpty)) || SUMMARY_WORDS.test(get('title'))){
      skippedSummary++;
      return;
    }

    const parts={},specs={},partQuotes={};
    let hasPartData=false;
    for(const [part,cols] of Object.entries(partColumns.parts ?? {})){
      const cVal=cols.cost!=null?parseMoney(cells[cols.cost]):null;
      const qVal=cols.quote!=null?parseMoney(cells[cols.quote]):null;
      const sRaw=cols.spec!=null?normText(cells[cols.spec]):'';
      if(cVal!=null || qVal!=null || sRaw){
        parts[part]=cVal ?? 0;
        if(qVal!=null)partQuotes[part]=qVal;
        const sid=matchSpecId(part,sRaw);
        if(sid)specs[part]=sid;
        hasPartData=true;
      }
    }
    if(partColumns.legacyLabor>=0){
      const labor=parseMoney(cells[partColumns.legacyLabor]);
      if(labor!=null && labor>0){parts[LEGACY_LABOR]=labor;hasPartData=true;}
    }
    const singleCustom=parseMoney(get('customCost'));
    if(singleCustom!=null && singleCustom>0 && !Object.keys(parts).length){
      parts['其他定制']=singleCustom;
      hasPartData=true;
    }
    const baseQuote=partColumns.baseQuote>=0?parseMoney(cells[partColumns.baseQuote]):null;

    let kind=targetKind==='normal' || targetKind==='custom'?targetKind:'normal';
    if(targetKind==='auto'){
      const rawKind=get('kind');
      if(/定制|改装|custom/i.test(rawKind))kind='custom';
      else if(/直售|普通|常规|normal|direct/i.test(rawKind))kind='normal';
      else if(hasPartData || baseQuote!=null || get('customer') || get('status'))kind='custom';
    }

    const activeParts=kind==='custom'?parts:{};
    const customSum=Object.values(activeParts).reduce((a,b)=>a+b,0);
    const shipping=parseMoney(get('shipping')) ?? 0;
    let extra=parseMoney(get('extra')) ?? 0;
    let rate=parseRateBP(get('rate'));
    const feeAmount=parseMoney(get('serviceFee'));

    let cost=parseMoney(get('cost'));
    let price=parseMoney(get('price'));
    const profit=parseMoney(get('profit'),true);

    if(price==null && cost!=null && profit!=null){
      const candidate=cost+shipping+extra+customSum+(feeAmount ?? 0)+profit;
      if(candidate>=0 && candidate<=LIMIT)price=candidate;
    }
    if(rate==null){
      if(feeAmount!=null && feeAmount>0 && price && price>0){
        const bp=Math.min(9999,Math.max(0,Math.round(feeAmount*10000/price)));
        const implied=Math.floor((price*bp+5000)/10000);
        if(Math.abs(implied-feeAmount)<=1)rate=bp;
        else{rate=0;extra=Math.min(LIMIT,extra+feeAmount);}
      }else{
        rate=0;
        if(feeAmount!=null && feeAmount>0 && rate===0)extra=Math.min(LIMIT,extra+feeAmount);
      }
    }
    if(cost==null && price!=null && profit!=null){
      const service=Math.floor((price*rate+5000)/10000);
      const candidate=price-profit-shipping-extra-customSum-service;
      if(candidate>=0 && candidate<=LIMIT)cost=candidate;
    }
    if(cost==null && price!=null)cost=0;
    if(price==null || cost==null){
      skippedInvalid++;
      return;
    }

    let rawTitle=get('title');
    const scale=normalizeScale(get('scale'),rawTitle);
    if(rawTitle && scale){
      rawTitle=rawTitle.replace(/\s*(?:[·|]\s*)?1\s*[:：]\s*(?:64|43|24|18)\s*$/,'').trim();
    }
    const brand=get('brand').slice(0,60);
    const color=get('color').slice(0,60);
    const title=(rawTitle || [brand,'导入车模'].filter(Boolean).join(' ')).slice(0,60);
    const date=parseDateValue(get('date'),true);
    const platform=normalizePlatform(get('platform'));

    const entry={
      id:makeId(),
      kind,
      platform,
      brand,
      color,
      title,
      scale,
      cost,
      shipping,
      extra,
      rate,
      freeShipping:shipping>0,
      parts:activeParts,
      price,
      date,
      time:now+idx
    };
    if(kind==='custom'){
      entry.status=normalizeStatus(get('status'));
      entry.customer=get('customer').slice(0,60);
      entry.note=get('note').slice(0,200);
      if(baseQuote!=null)entry.baseQuote=baseQuote;
      if(Object.keys(specs).length)entry.specs=specs;
      if(Object.keys(partQuotes).length)entry.partQuotes=partQuotes;
    }
    if(!isEntry(entry)){
      skippedInvalid++;
      return;
    }
    const fp=entryFingerprint(entry);
    if(existingSet.has(fp) || seenInBatch.has(fp)){
      duplicates++;
      if(skipDuplicates)return;
    }
    seenInBatch.add(fp);
    entries.push(entry);
  });

  const summary=entries.reduce((acc,row)=>{
    const calc=settle(row,row.price);
    acc.price+=row.price;
    acc.spent+=calc.spent;
    acc.profit+=calc.profit;
    if(row.kind==='custom')acc.customCount++;
    else acc.normalCount++;
    return acc;
  },{price:0,spent:0,profit:0,normalCount:0,customCount:0});

  return {entries,duplicates,skippedSummary,skippedInvalid,totalRows:dataRows.length,summary};
}

export function sampleImportCSV(kind='normal'){
  if(kind==='custom'){
    return '\uFEFF日期,排单状态,客户昵称,品牌,车型,颜色,比例,销售平台,底车成本,改装总成本,卖家运费,服务费率,成交价,定金或备注\r\n'
      +dayOf()+',制作中,示例客户,NOREV,宝马 M4 G82,银灰,1:18,闲鱼,320.00,440.00,0.00,0.6%,1180.00,定金 300\r\n';
  }
  return '\uFEFF日期,品牌,车型,颜色,比例,销售平台,进货成本,卖家运费,包装及其他,服务费率,成交价\r\n'
    +dayOf()+',NOREV,宝马 M4 G82,白色,1:18,闲鱼,320.00,12.00,3.00,0.6%,458.00\r\n';
}
