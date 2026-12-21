// 金额使用整数分，费率使用基点。名称和顺序用于显示，规格 ID 持久化。
export const CUSTOM_TARGETS = [10000,20000,30000];
export const QUICK_TARGETS = {
  normal: [10,15,20,30,50,80,100,150,200],
  custom: [50,100,150,200,250,300,400,500,800,1000]
};
export const QUICK_STEPS = {normal:[10,20,30,50],custom:[50,100,150,200]};
export const RATE_PRESETS = {
  '闲鱼': [['个人基础',60],['常规/鱼小铺（不开无忧卖）',160],['开通无忧卖',260]],
  '淘宝': [['中小商免返',0],['基础服务费',60],['含花呗/信用卡',160]],
  '抖音': [['新商优惠',100],['模玩常规',200],['模玩标准',300],['收藏类目',500]],
  '微信': [['私域转账',0],['商业收款码',60],['微信小店新商',100],['微信小店常规',200]],
  '其他': [['线下/免佣',0],['微店/小红书',60],['综合平台',300],['寄售鉴定',500]]
};

export const SPEC = {
  '车漆': [
    {id:'paint-solid',label:'单色车漆',cost:22000,quote:45000},
    {id:'paint-pearl',label:'珍珠白车漆',cost:24000,quote:48000},
    {id:'paint-two-tone',label:'双拼色',cost:28000,quote:50000}
  ],
  '轮毂': [
    {id:'wheel-single',label:'单层轮毂',cost:20000,quote:30000},
    {id:'wheel-composite',label:'复合轮毂',cost:20000,quote:35000}
  ],
  '内饰': [
    {id:'interior-solid',label:'内饰单色',cost:13000,quote:28000},
    {id:'interior-two-tone',label:'内饰双拼',cost:16000,quote:32000}
  ],
  '卡钳': [{id:'calipers',label:'卡钳',cost:3000,quote:8000}],
  '配件': [{id:'accessories',label:'配件',cost:0,quote:0}],
  '拉花': [{id:'livery',label:'拉花',cost:0,quote:0}],
  '车标': [{id:'badge',label:'车标代做',cost:4500,quote:8000}],
  '其他定制': [{id:'misc',label:'其他定制',cost:0,quote:0}]
};

export function presetAmounts(book) {
  const values={};
  for (const [part,specs] of Object.entries(SPEC)) {
    for (const spec of specs) {
      const oldDefault=spec.cost===0?book.defaults?.[Object.keys(SPEC).indexOf(part)]:undefined;
      values[spec.id]=book.customPresets?.[spec.id] ?? {cost:oldDefault ?? spec.cost,quote:spec.quote};
    }
  }
  return values;
}

export function specLabel(part,id) {
  return SPEC[part]?.find(item=>item.id===id)?.label;
}

export function createTiers(count,start,step,max) {
  if (!Number.isInteger(count) || count<1 || count>max ||
      !Number.isSafeInteger(start) || start<=0 || !Number.isSafeInteger(step) || step<=0) return null;
  const amounts=Array.from({length:count},(_,i)=>start+i*step);
  return amounts.at(-1)<=999999999?amounts:null;
}
