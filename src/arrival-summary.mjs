// Shared by the web UI and the private Apps Script projection. Rates are fractions.
export function arrivalResult_({g,line}){
 const pending=status=>({status,rate:null});
 if(!g.closed&&!line.confirmed)return pending(g.review||g.legacy?'待核對':'待到貨');
 const {quantity,received}=line;
 if(!Number.isSafeInteger(quantity)||quantity<=0||!Number.isSafeInteger(received)||received<0)return pending('待核對');
 const missing=Math.max(quantity-received,0);
 return {status:received===0?'缺藥':missing?'部分缺藥':'到齊',rate:missing/quantity};
}

// Groups are ordered newest first. A newer pending order must hide any older rate.
export function arrivalRows_(groups){
 const result=new Map();
 for(const g of groups)for(const line of g.lines){
  const key=g.sheet+'|'+line.code;
  if(result.has(key))continue;
  const {status,rate}=arrivalResult_({g,line});
  result.set(key,[key,line.name,line.quantity,rate===null?'':line.received,status,g.date,g.id]);
 }
 return [...result.values()];
}

// Show the exact same order as K/L. Never substitute an older order that has
// better looking receipts, or silently reuse a previously reopened decision.
export function arrivalLegacyRows_(groups){
 const seen=new Set(),rows=[];
 for(const g of groups)for(const line of g.lines){
  const key=JSON.stringify([g.sheet,line.code]);
  if(seen.has(key))continue;
  seen.add(key);
  if(!g.byItem)continue;
  const total=line.choices.reduce((n,c)=>n+c.quantity,0);
  const ambiguous=line.choices.some(c=>c.ambiguous);
  const exact=!line.confirmed&&!line.decisionId&&!line.review&&!ambiguous&&
   total===line.quantity&&total>0&&line.choices.every(c=>c.historical===true);
  rows.push({g,line,total,ambiguous,exact});
 }
 return rows;
}

// Derive automatic allocations on both sides. A missing receipt is never a
// zero-quantity delivery without an explicit manual decision.
export function arrivalLegacyDecision_(entry,mode,used=[],paper=null){
 const {g,line,exact}=entry;
 if(line.sheetConfirmed)throw Error('請在「舊單實收」E 欄改填或清空實收瓶數');
 const base={key:g.key,code:line.code,mode};
 if(!['exact','confirm','reopen'].includes(mode)||!!line.confirmed!==(mode==='reopen'))throw Error('此品項的核對狀態已變更');
 if(mode==='reopen')return {...base,used:[],paper:null};
 if(mode==='exact'){
  if(!exact)throw Error('訂貨與進貨無法唯一配對');
  return {...base,used:line.choices.map(c=>[c.id,c.quantity]),paper:null};
 }
 if(!Array.isArray(used))throw Error('配對格式錯誤');
 if(!line.choices.length){
  if(used.length||!Number.isSafeInteger(paper)||paper<0||paper>line.quantity)throw Error('請填入舊單實收瓶數，確認未到才填 0');
  return {...base,used:[],paper};
 }
 if(paper!==null)throw Error('請按進貨紀錄分配瓶數');
 const seen=new Set();
 let total=0;
 for(const pair of used){
  if(!Array.isArray(pair)||pair.length!==2)throw Error('配對格式錯誤');
  const [id,n]=pair,lot=line.choices.find(c=>c.id===id);
  if(!lot||seen.has(id)||!Number.isSafeInteger(n)||n<=0||n>lot.quantity)throw Error('進貨重複或數量超過可分配瓶數');
  seen.add(id);total+=n;
 }
 if(total>line.quantity)throw Error('實收瓶數超過訂量');
 return {...base,used:used.map(([id,n])=>[id,n]),paper:null};
}
