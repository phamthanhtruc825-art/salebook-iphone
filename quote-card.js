export function renderQuote(preview,quote) {
  const heading=document.createElement('h3');
  heading.textContent=quote.title;
  const label=document.createElement('p');
  label.className='caption';
  label.textContent='包含的定制项目';
  const list=document.createElement('ul');
  for (const item of quote.items.length?quote.items:['基础车模']) {
    const row=document.createElement('li');
    row.textContent=item;
    list.append(row);
  }
  const shipping=document.createElement('p');
  shipping.textContent=quote.shipping;
  const price=document.createElement('strong');
  price.textContent='总报价 '+quote.total;
  const note=document.createElement('p');
  note.className='caption';
  note.textContent=quote.packageNote ?? '';
  note.hidden=!quote.packageNote;
  preview.replaceChildren(heading,label,list,shipping,note,price);
}

export function quoteImage(quote) {
  const canvas=document.createElement('canvas');
  const ctx=canvas.getContext('2d');
  const fontSize=42;
  const width=900;
  ctx.font='600 '+fontSize+'px sans-serif';
  const lines=[''];
  for(const char of quote.title) {
    const last=lines.length-1;
    if (ctx.measureText(lines[last]+char).width>770) lines.push(char);
    else lines[last]+=char;
  }
  const items=quote.items.length?quote.items:['基础车模'];
  const bodyY=160+lines.length*55;
  const totalY=bodyY+items.length*49+133+(quote.packageNote?39:0);
  canvas.width=width;
  canvas.height=totalY+80;
  ctx.fillStyle='#fff';
  ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.fillStyle='#111';
  ctx.strokeStyle='#111';
  ctx.lineWidth=2;
  ctx.strokeRect(26,26,canvas.width-52,canvas.height-52);
  ctx.font='28px sans-serif';
  ctx.fillText('定制车模报价单',65,87);
  ctx.font='600 '+fontSize+'px sans-serif';
  lines.forEach((line,i)=>ctx.fillText(line,65,152+i*55));
  ctx.font='30px sans-serif';
  ctx.fillText('包含的定制项目',65,bodyY);
  items.forEach((item,i)=>ctx.fillText('· '+item,65,bodyY+49*(i+1)));
  ctx.font='26px sans-serif';
  ctx.fillText(quote.shipping,65,totalY-(quote.packageNote?114:76));
  if(quote.packageNote)ctx.fillText(quote.packageNote,65,totalY-76);
  ctx.fillStyle='#dedede';
  ctx.fillRect(65,totalY-54,770,2);
  ctx.fillStyle='#111';
  ctx.font='600 42px sans-serif';
  ctx.fillText('总报价 '+quote.total,65,totalY+7);
  return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('无法生成图片')),'image/png'));
}
