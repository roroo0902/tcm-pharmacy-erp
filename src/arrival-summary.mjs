// Shared by the web UI and the private Apps Script projection. Rates are fractions.
export function arrivalResult_({g,line}){
 const pending=status=>({status,rate:null});
 if(!g.closed)return pending(g.review||g.legacy?'待核對':'待到貨');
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
