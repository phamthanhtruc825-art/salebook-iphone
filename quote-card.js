export function renderQuote(preview,quote) {
  function element(tag,value){
    const node=document.createElement(tag);
    node.textContent=value;
    return node;
  }
  const list=document.createElement('ul');
  for(const item of [...quote.items,...(quote.adjustment ?? [])]){
    const row=document.createElement('li');
    row.append(element('span',item.label));
    if(item.price)row.append(element('b',item.price));
    list.append(row);
  }
  const heading=element('h3',quote.title);
  const label=element('p',quote.items[0].price?'项目与规格':'定制项目');
  if(quote.items[0].price)label.append(element('span','报价'));
  preview.replaceChildren(heading,label,list,element('p',quote.shipping),element('strong','定制总报价 '+quote.total));
}

export function quoteImage(quote) {
  const canvas=document.createElement('canvas');
  const ctx=canvas.getContext('2d');
  const width=900, left=64, right=width-left, titleFont='600 42px sans-serif';
  const lines=[''];
  ctx.font=titleFont;
  for(const char of quote.title){
    if(ctx.measureText(lines.at(-1)+char).width>right-left)lines.push(char);
    else lines[lines.length-1]+=char;
  }
  const rows=[...quote.items,...(quote.adjustment ?? [])];
  const start=164+lines.length*56;
  const bottom=start+rows.length*68;
  const totalY=bottom+158;
  canvas.width=width*2;
  canvas.height=(totalY+72)*2;
  ctx.scale(2,2);
  ctx.fillStyle='#fff';
  ctx.fillRect(0,0,width,totalY+72);
  function print(value,y,font,align='left',color='#141414',max=right-left){
    ctx.fillStyle=color;
    ctx.font=font;
    ctx.textAlign=align;
    ctx.fillText(value,align==='left'?left:right,y,max);
  }
  function rule(y,color='#dedede'){
    ctx.fillStyle=color;
    ctx.fillRect(left,y,right-left,2);
  }
  print('定制车模报价单',75,'28px sans-serif','left','#555');
  lines.forEach((line,i)=>print(line,148+i*56,titleFont));
  print('项目与规格',start,'26px sans-serif','left','#555');
  if(quote.items[0].price)print('报价',start,'26px sans-serif','right','#555');
  rule(start+20,'#141414');
  rows.forEach(({label,price},i)=>{
    const y=start+68*(i+1);
    print(label,y,'30px sans-serif','left','#141414',470);
    if(price)print(price,y,'600 30px sans-serif','right','#141414',280);
    rule(y+20);
  });
  print(quote.shipping,bottom+72,'26px sans-serif','left','#555');
  print('定制总报价',totalY,'600 32px sans-serif');
  print(quote.total,totalY,'700 48px sans-serif','right','#141414',530);
  return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('无法生成图片')),'image/png'));
}
