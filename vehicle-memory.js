import {readPreference,storePreference} from './device.js';
import {cash} from './pricing.js';

const KEY='salebook.vehicle-memory.v1';
const fields=['brand','title','color'];
const labels={brand:'品牌',title:'车型',color:'颜色'};
const norm=value=>value.normalize('NFKC').trim().toLocaleLowerCase();

function load() {
  try {
    const stored=JSON.parse(readPreference(KEY));
    if(stored?.terms && stored?.removed)return stored;
  }catch{}
  return {terms:{brand:[],title:[],color:[]},removed:{brand:[],title:[],color:[]}};
}

function save(state) {
  try {storePreference(KEY,JSON.stringify(state));} catch {}
}

export function attachVehicleMemory(root,getBook,titleParts,changed) {
  const host=root.querySelector('.vehicleMemory');
  const input=key=>root.querySelector('[name="'+key+'"]');
  const popup=document.createElement('div');
  popup.className='memoryPopup';
  popup.hidden=true;
  host.append(popup);
  let active=null;
  const edited=new Set();

  function history() {
    return [...getBook().entries].sort((a,b)=>b.date.localeCompare(a.date)||b.time-a.time);
  }
  const currentBrand=()=>input('brand').value.trim();
  function matches(field,row) {
    return field==='title'?titleParts(row).name:(row[field] ?? '');
  }
  function remember(field) {
    const value=input(field).value.trim();
    if(!value || !edited.has(field)) return;
    edited.delete(field);
    const state=load();
    const normalized=norm(value);
    state.removed[field]=state.removed[field].filter(x=>x!==normalized);
    const brand=field==='title'?currentBrand():'';
    const previous=state.terms[field].filter(item=>norm(item.value)!==normalized || norm(item.brand)!==norm(brand));
    state.terms[field]=[{value,brand},...previous].slice(0,160);
    save(state);
  }
  function suggest(field,filter) {
    active=field;
    const state=load(), rows=history();
    const query=filter?norm(input(field).value):'';
    const brand=currentBrand();
    const candidates=[...state.terms[field],...rows.map(row=>({value:matches(field,row),brand:row.brand ?? ''}))];
    if(field==='title' && brand) candidates.sort((a,b)=>Number(norm(b.brand)===norm(brand))-Number(norm(a.brand)===norm(brand)));
    const seen=new Set();
    popup.replaceChildren();
    for(const item of candidates) {
      const key=norm(item.value);
      if(!key || !key.includes(query) || state.removed[field].includes(key) || seen.has(key))continue;
      seen.add(key);
      const option=document.createElement('div');
      option.className='memoryOption';
      const choose=document.createElement('button');
      choose.type='button';
      choose.textContent=item.value;
      if (field==='title' && item.brand) {
        const small=document.createElement('small');
        small.textContent=item.brand;
        choose.append(small);
      }
      const remove=document.createElement('button');
      remove.type='button';
      remove.className='memoryRemove';
      remove.textContent='×';
      remove.setAttribute('aria-label','移除历史'+labels[field]+' '+item.value);
      // Avoid blur changing the dropdown before the user can choose or remove.
      for(const button of [choose,remove])button.addEventListener('mousedown',event=>event.preventDefault());
      choose.onclick=()=>{
        input(field).value=item.value;
        if (field==='title') {
          if (!brand && item.brand)input('brand').value=item.brand;
          const matching=rows.filter(row=>norm(matches(field,row))===key);
          const dimensions=[['brand',input('brand').value],['color',input('color').value],['scale',root.dataset.scale]];
          const score=row=>dimensions.reduce((value,[name,selected],i)=>value+
            (selected && norm(name==='scale'?titleParts(row).scale:row[name] ?? '')===norm(selected)?8>>i:0),0)
            +(row.kind===root.dataset.kind?1:0);
          matching.sort((a,b)=>score(b)-score(a));
          const reference=matching[0];
          if (reference && (!input('brand').value || !reference.brand || norm(reference.brand)===norm(input('brand').value))) {
            root.querySelector('[name=cost]').value=cash(reference.cost);
          }
        }
        edited.add(field);
        remember(field);
        close();
        changed();
      };
      remove.onclick=()=>{
        const current=load();
        current.terms[field]=current.terms[field].filter(x=>norm(x.value)!==key);
        current.removed[field]=[...new Set([...current.removed[field],key])];
        save(current);
        suggest(field,filter);
        if (!popup.hidden) popup.querySelector('button')?.focus();
        else input(field).focus();
      };
      option.append(choose,remove);
      popup.append(option);
      if(seen.size===7)break;
    }
    popup.hidden=!popup.children.length;
    input(field).setAttribute('aria-expanded',String(!popup.hidden));
  }
  function close() {
    if(active)input(active).setAttribute('aria-expanded','false');
    active=null;popup.hidden=true;
  }
  for(const field of fields) {
    const target=input(field);
    target.setAttribute('aria-expanded','false');
    target.addEventListener('focus',()=>suggest(field,false));
    target.addEventListener('click',()=>{if(active!==field || popup.hidden)suggest(field,false);});
    target.addEventListener('input',()=>{edited.add(field);suggest(field,true);});
    target.addEventListener('change',()=>remember(field));
    target.addEventListener('keydown',event=>{
      if (event.key==='Escape' && !popup.hidden) {
        event.preventDefault();event.stopPropagation();close();
      }
      if (event.key==='ArrowDown' && !popup.hidden) {
        event.preventDefault();popup.querySelector('button')?.focus();
      }
      if (event.key==='Enter') {
        event.preventDefault();remember(field);close();
      }
    });
  }
  host.addEventListener('focusout',event=>{
    if(event.relatedTarget && !host.contains(event.relatedTarget))close();
  });
  document.addEventListener('pointerdown',event=>{
    if(!host.contains(event.target))close();
  });
  return {close,rememberAll:()=>fields.forEach(remember)};
}
