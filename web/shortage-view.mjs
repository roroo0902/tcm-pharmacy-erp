import {parseSheet} from './sheets-data.mjs?v=stockread20261119';
import {arrivalFields,arrivalIndex} from './arrival-fields.mjs';

// Read the same rows and the same newest valid order as 庫存總覽. The order
// service removes cancellations and sorts by order date before building groups.
export function shortageInventory(snapshot,groups,now=new Date()){
 if(!Array.isArray(snapshot?.sources)||!snapshot.sheets)throw Error('庫存來源未完整讀取');
 const today=now.toLocaleDateString('sv-SE',{timeZone:'Asia/Taipei'});
 const day=new Date(today+'T00:00:00Z');
 const thisWeek=new Set([today]);
 while(day.getUTCDay()!==1){
  day.setUTCDate(day.getUTCDate()-1);
  thisWeek.add(day.toISOString().slice(0,10));
 }
 const weekStart=day.toISOString().slice(0,10);
 const index=groups===null?null:arrivalIndex(groups);
 const rows=snapshot.sources.flatMap(source=>{
  const values=snapshot.sheets[source.name];
  if(!Array.isArray(values))throw Error('來源缺少 '+source.name);
  return parseSheet(values,source).map(row=>{
   const fields=arrivalFields(index,row);
   const orders=fields.arrivalKey?index.get(fields.arrivalKey):[];
   const current=orders[0];
   const weekly=orders.find(({g,line})=>thisWeek.has(g.date)&&line.name===row.drug&&Number.isSafeInteger(line.quantity)&&line.quantity>0);
   return {...row,...fields,weeklyOrderDate:weekly?.g.date||'',orderDate:current?.g.date||'',
    ordered:current?.line.quantity,received:fields.rate===null?null:current.line.received};
  });
 });
 return {rows,weekStart,today};
}

export function delivery(row){
 if(!['缺藥','部分缺藥'].includes(row?.stockout)||!row.shortage)return '';
 // The overview rounds the label to one decimal, but compares the raw rate.
 return row.stockout+' '+(row.rate>30&&row.shortage==='30%'?'>30%':row.shortage);
}

// Pending follow-ups keep their original workflow. Each of the other three
// views is a separate inventory filter, so a row can belong to all three.
export function shortageMetric({row,record,open},key){
 if(!open)return false;
 if(key==='pending')return record?record.status==='pending':Boolean(row.code);
 if(key==='unavailable')return row?.bottles===0;
 const short=Number.isFinite(row?.rate)&&row.rate>30;
 if(key==='low')return short;
 return key==='arrival'&&short&&Boolean(row.weeklyOrderDate);
}
