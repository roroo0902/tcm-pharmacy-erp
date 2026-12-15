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
export function arrivalStatus({g,line}){
 if(!g.closed)return g.legacy||g.review?'待核對':'待到貨';
 return !line.received?'缺貨':line.received<line.quantity?'部分缺貨':'正常';
}
export function arrivalFields(index,row){
 const key=itemKey(row.name,row.code),history=index?.get(key)||[];
 const none=stockout=>({stockout,rate:null,shortage:'',arrivalKey:''});
 if(!index)return none('比對中');
 if(!row.code||/重複/.test(row.warning||''))return none('待核對');
 if(!history.length)return none('未叫藥');
 const entries=history.filter(x=>x.line.name===row.drug);
 if(!entries.length)return none('待核對');
 const done=entries.filter(x=>x.g.closed).slice(0,10);
 const n=done.length,m=done.filter(({line})=>line.received<line.quantity).length;
 return {stockout:arrivalStatus(entries[0]),rate:n?m*100/n:null,shortage:n?Math.round(m*100/n)+'%（'+m+'/'+n+'）':'',arrivalKey:key};
}
export function arrivalCell(row,esc,mode='both'){
 const status=esc(row.stockout||'—'),rate=esc(row.shortage||'—');
 const hue={'缺貨':'#ac3027','部分缺貨':'#995000','待到貨':'#215795','正常':'#176448'}[row.stockout]||'#536373';
 const flag='<span style="color:'+hue+';font-weight:600">'+status+'</span>';
 const value=mode==='status'?flag:mode==='rate'?rate:flag+(row.shortage?'<br>'+rate:'');
 if(!row.arrivalKey||mode==='status')return value;
 return '<button type="button" data-arrival-history="'+esc(row.arrivalKey)+'" data-arrival-name="'+esc(row.drug)+'" title="查看訂貨與到貨紀錄" style="color:#174b76;background:none;border:0;box-shadow:none;padding:3px 0;min-width:0;min-height:28px;font:inherit;white-space:normal;text-decoration:underline;text-underline-offset:3px">'+value+'</button>';
}
export function arrivalDefaults(line){
 let need=line.quantity;
 return line.choices.map(c=>{
  if(c.ambiguous)return 0;
  const n=Math.min(need,c.quantity);need-=n;return n;
 });
}
