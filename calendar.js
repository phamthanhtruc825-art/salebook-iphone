import {dayOf} from './pricing.js';

export function attachCalendar(dialog,input,trigger,openDialog) {
  const title=dialog.querySelector('#calMonth');
  const grid=dialog.querySelector('#calDays');
  let month;
  const valid=value=>/^\d{4}-\d{2}-\d{2}$/.test(value) && dayOf(new Date(value+'T12:00:00'))===value;
  function render(moveFocus=false) {
    title.textContent=month.getFullYear()+' 年 '+(month.getMonth()+1)+' 月';
    const pad=month.getDay();
    const count=new Date(month.getFullYear(),month.getMonth()+1,0).getDate();
    const cells=Array.from({length:pad},()=>document.createElement('span'));
    for(let day=1;day<=count;day++) {
      const date=dayOf(new Date(month.getFullYear(),month.getMonth(),day));
      const button=document.createElement('button');
      button.type='button';
      button.textContent=day;
      button.setAttribute('aria-label',date);
      button.setAttribute('aria-pressed',String(input.value===date));
      if (date===dayOf())button.setAttribute('aria-current','date');
      button.onclick=()=>{
        input.value=date;
        input.dispatchEvent(new Event('input',{bubbles:true}));
        dialog.close();
      };
      cells.push(button);
    }
    grid.replaceChildren(...cells);
    if (moveFocus) (grid.querySelector('[aria-pressed=true]') ?? grid.querySelector('button'))?.focus();
  }
  function move(delta) {
    month.setMonth(month.getMonth()+delta);
    render();
  }
  trigger.onclick=()=>{
    const selected=valid(input.value)?new Date(input.value+'T12:00:00'):new Date();
    month=new Date(selected.getFullYear(),selected.getMonth(),1);
    render();openDialog(dialog);render(true);
  };
  dialog.querySelector('#calPrev').onclick=()=>move(-1);
  dialog.querySelector('#calNext').onclick=()=>move(1);
  dialog.querySelector('#calToday').onclick=()=>{
    input.value=dayOf();
    input.dispatchEvent(new Event('input',{bubbles:true}));
    dialog.close();
  };
}
