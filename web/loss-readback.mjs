import {parseSupplierCatalog} from './supplier-catalog.mjs?v=googlesync20261114';
export function verifiedLossCatalog(data,date){
 if(data?.date!==date||!Array.isArray(data.loss))throw Error('耗損日期核對失敗，請重新讀取');
 const catalog=parseSupplierCatalog(data),map=new Map();for(const x of data.loss){const key=JSON.stringify([x.sheet,x.code,x.row]);if(map.has(key))throw Error('耗損核對結果重複');map.set(key,x);}
 return {...catalog,rows:catalog.rows.map(r=>{
  const x=map.get(JSON.stringify([r.name,r.code,r.row]));
  if(!x||x.name!==r.drug)throw Error('品項位置變更，請重新讀取');
  // An RPC can omit null fields. Show the same pending records as the initial JSON.
  return {...r,bottles:x.stock??null,posted:x.error?null:x.posted??null,postedError:x.error||'',pendingFormula:!!(x.error&&x.pendingFormula),pendingPrice:!!x.pendingPrice};
 }),readAt:data.readAt,completion:data.completion};
}
// A late formula result can fill in reference prices and locked stock,
// never a booked count, a draft, or an item that has moved.
export function fillLossFormulaDisplays(rows,fresh){
 const byId=new Map(fresh.map(row=>[row.id,row]));
 for(const row of rows){
  const next=byId.get(row.id);
  const matches=next&&['name','code','drug'].every(k=>row[k]===next[k]);
  if(row.pendingPrice){
   row.pendingPrice=false;
   if(matches&&!next.pendingPrice){
    row.unitPriceCents=next.unitPriceCents;
    row.priceWarning=next.priceWarning;
   }else row.priceWarning='單價待核對';
  }
  if(!row.pendingFormula)continue;
  row.pendingFormula=false;
  if(!matches||!row.postedError||row.postedError!==next.postedError||next.pendingFormula||next.posted!==null||
     !Number.isInteger(next.bottles))continue;
  row.bottles=next.bottles;
 }
}
export function lossEntryIssue(row){
 if(row.postedError)return row.postedError;
 if(row.warning?.includes('編號'))return '編號缺少或重複';
 if(!Number.isInteger(row.posted)||row.posted<0||row.posted>1000000)return '累計待核對';
 if('bottles' in row&&(!Number.isInteger(row.bottles)||row.bottles<0||row.bottles>1000000))return '庫存或更新日期無法核對';
 return '';
}
export function lossEntryNotice(rows){
 const blocked=rows.map(lossEntryIssue).filter(Boolean);
 const reasons=new Map();
 for(const reason of blocked){
  reasons.set(reason,(reasons.get(reason)||0)+1);
 }
 const details=[...reasons].map(([reason,n])=>reason+' '+n+' 項').join('、');
 return '暫不能填量 '+blocked.length+' 項'+(details?'（'+details+'）':'');
}

// The input is today's total. Only the increase consumes the current stock.
export function assertLossAvailable(value,row){
 const item=row.name+' '+row.code+' '+row.drug;
 const issue=lossEntryIssue(row);
 if(issue||!Number.isInteger(row.bottles))throw Error(item+'：'+(issue||'請先核對庫存與已入帳累計'));
 const change=lossCalculation(value,row);
 if(change.insufficient)throw Error(item+'：庫存不足，請核對當日累計或重新讀取工作表。');
 if(change.overflow)throw Error(item+'：加回後超出庫存上限 100 萬瓶，請先核對庫存。');
}

export function lossCalculation(value,row){
 if(value==null||value==='')return {delta:'—',after:'—',insufficient:false};
 const n=Number(value);if(!Number.isInteger(n)||n<0||n>1000000)return {delta:'數量無效',after:'—',insufficient:false};
 if(row.posted===null||row.bottles===null||row.postedError)return {delta:'無法核對',after:'待核對',insufficient:false};
 const delta=n-row.posted,after=row.bottles-delta;
 if(after>1000000)return {delta:'加回 '+(-delta)+' 瓶',after:'超出庫存上限',insufficient:false,overflow:true};
 return {delta:delta===0?'不變':delta>0?'扣 '+delta+' 瓶':'加回 '+(-delta)+' 瓶',after:after+' 瓶',insufficient:after<0};
}

// Rapid supplier switches share one in-flight read of the same complete daily catalog.
export function createLossLoader(read){const pending=new Map();return date=>{if(!pending.has(date)){const p=Promise.resolve().then(()=>read(date)).finally(()=>pending.delete(date));pending.set(date,p);}return pending.get(date);};}

// Bound the wait so a stalled cloud read cannot leave the loading dialog open.
export function readLossWithTimeout(read,timeoutMs=60000){
 let timer;
 const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('讀取逾時')),timeoutMs);});
 return Promise.race([Promise.resolve().then(read),timeout]).finally(()=>clearTimeout(timer));
}
