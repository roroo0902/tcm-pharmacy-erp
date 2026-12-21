import {arrivalResult_} from '../src/arrival-summary.mjs';
const toPercent=new Intl.NumberFormat('zh-TW',{style:'percent',maximumFractionDigits:1});
export const arrivalPercent=rate=>rate===null?'':toPercent.format(rate);
const itemKey=(sheet,code)=>JSON.stringify([sheet,code]);
export function arrivalIndex(groups){
 const index=new Map();
 for(const g of groups)for(const line of g.lines){
  const key=itemKey(g.sheet,line.code);
  if(!index.has(key))index.set(key,[]);
  index.get(key).push({g,line});
 }
 return index;
}
export function arrivalStatus(entry){
 return arrivalResult_(entry).status;
}
export function arrivalFields(index,row){
 const key=itemKey(row.name,row.code),entry=index?.get(key)?.[0];
 const none=stockout=>({stockout,rate:null,shortage:'',arrivalKey:''});
 if(!index)return none('比對中');
 if(!entry)return none('');
 if(!row.code||/重複/.test(row.warning||'')||entry.line.name!==row.drug)return none('待核對');
 const {status,rate}=arrivalResult_(entry);
 return {stockout:status,rate:rate===null?null:rate*100,shortage:arrivalPercent(rate),arrivalKey:key};
}
export function arrivalCell(row,esc,mode='both'){
 const status=esc(row.stockout||'—'),rate=esc(row.shortage||'—');
 const hue={'缺藥':'#ac3027','部分缺藥':'#995000','待到貨':'#215795','到齊':'#176448'}[row.stockout]||'#536373';
 const flag='<span style="color:'+hue+';font-weight:600">'+status+'</span>';
 const value=mode==='status'?flag:mode==='rate'?rate:flag+(row.shortage?'<br>'+rate:'');
 if(!row.arrivalKey||mode==='status'&&row.shortage||mode==='rate'&&!row.shortage)return value;
 return '<button type="button" data-arrival-history="'+esc(row.arrivalKey)+'" data-arrival-name="'+esc(row.drug)+'" title="查看訂貨與到貨紀錄" style="color:#174b76;background:none;border:0;box-shadow:none;padding:3px 0;min-width:0;min-height:28px;font:inherit;white-space:normal;text-decoration:underline;text-underline-offset:3px">'+value+'</button>';
}
export function arrivalDefaults(line){
 let need=line.quantity;
 return line.choices.map(c=>{
  if(c.ambiguous)return 0;
  const n=Math.min(need,c.quantity);need-=n;return n;
 });
}
