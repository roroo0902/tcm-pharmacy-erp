export const CLOUD_SHEETS=['科達單方','科達複方','天明單方','天明複方','富田單方','富田複方'];
export function cloudDraft(input) {
 const d=typeof input==='string'?JSON.parse(input):input;
 if(!d||d.kind!=='tcm-cloud'||![1,2].includes(d.version)||!['建檔','進貨','訂貨','沖銷','取消訂貨'].includes(d.action))throw Error('不支援的雲端交易');
 if(d.version===2&&(!['進貨','沖銷','訂貨','取消訂貨'].includes(d.action)||d.currency!=='TWD'))throw Error('單價交易須為新台幣進貨、訂貨或更正');
 if(typeof d.id!=='string'||!/^ERP-[a-zA-Z0-9-]{8,80}$/.test(d.id))throw Error('交易編號無效');
 if(!/^\d{4}-\d{2}-\d{2}$/.test(d.date)||isNaN(Date.parse(d.date))||new Date(d.date).toISOString().slice(0,10)!==d.date)throw Error('日期無效');
 if(typeof d.actor!=='string'||!d.actor.trim()||d.actor.length>80)throw Error('經手人必填，最多80字');
 if(typeof d.note!=='string'||d.note.length>500)throw Error('備註最多500字');
 if(!Array.isArray(d.lines)||!d.lines.length||d.lines.length>100)throw Error('每批1至100項');
 const seen=new Set(),newNames=new Set(),orderNames=new Map();
 const lines=d.lines.map(l=>{
  const manual=l.manual===true;
  if(manual&&(d.version!==2||/[\[\]:*?\/\\]/.test(l.sheet)))throw Error('手動訂貨廠商或交易版本無效');
  if(manual&&!['訂貨','取消訂貨'].includes(d.action))throw Error('手動訂貨品項不能直接異動庫存');
  if((!CLOUD_SHEETS.includes(l.sheet)&&!(typeof l.sheet==='string'&&/^[^|\r\n]{1,60}(?:單方|複方|OTC)$/.test(l.sheet)))||typeof l.code!=='string'||(!manual&&!l.code.trim()&&(l.create||!['進貨','沖銷'].includes(d.action)))||l.code.length>60||typeof l.name!=='string'||!l.name.trim()||l.name.length>120||/[\x00-\x1f|]/.test(l.code+l.name))throw Error('藥品編號、名稱或分頁無效');
  if(!Number.isInteger(l.quantity)||l.quantity<0||l.quantity>1000000||(['進貨','訂貨'].includes(d.action)&&!l.quantity))throw Error('瓶數須為整數；進貨、訂貨須大於0');
  const key=JSON.stringify([l.sheet,l.code.trim()||'name:'+l.name.trim()]),nameKey=JSON.stringify([l.sheet,'name',l.name.normalize('NFKC').replace(/\s/g,'')]);if(seen.has(key)||(orderNames.has(nameKey)&&(manual||orderNames.get(nameKey))))throw Error('同批品項重複');seen.add(key);orderNames.set(nameKey,manual);
  if(Object.hasOwn(l,'create')&&(l.create!==true||!['進貨','沖銷'].includes(d.action)))throw Error('新品項標記無效');
  if(l.create){const nk=l.sheet+'|'+l.name.trim();if(newNames.has(nk))throw Error('同批新品項名稱重複');newNames.add(nk);}
  const price=Object.hasOwn(l,'unitPriceCents');
  if(price&&(d.version!==2||!Number.isSafeInteger(l.unitPriceCents)||l.unitPriceCents<0||l.unitPriceCents>100000000))throw Error('單價須為0至1,000,000元，最多兩位小數');
  return {sheet:l.sheet,code:l.code.trim(),name:l.name.trim(),quantity:l.quantity,...(manual?{manual:true}:{}),...(l.create?{create:true}:{}),...(price?{unitPriceCents:l.unitPriceCents}:{})};
 });
 if(['沖銷','取消訂貨'].includes(d.action)&&(!/^ERP-[a-zA-Z0-9-]{8,80}$/.test(d.reverses||'')||!d.note.trim()))throw Error('沖銷須提供原交易與原因');
 const total=lines.reduce((n,l)=>n+(l.unitPriceCents??0)*l.quantity,0);if(!Number.isSafeInteger(total))throw Error('金額超出可精確計算範圍');
 const shortageLinks=['沖銷','取消訂貨'].includes(d.action)?[]:Array.isArray(d.shortageLinks)?d.shortageLinks:[];
 if(shortageLinks.length>100)throw Error('缺藥關聯過多');const linked=new Set();
 for(const a of shortageLinks){const l=lines.find(l=>l.sheet===a.sheet&&l.code===a.code);if(!a.code||!['訂貨','進貨'].includes(d.action)||!/^SH-[0-9a-f-]{36}$/i.test(a.shortageId)||!l||!Number.isInteger(a.quantity)||a.quantity<1||a.quantity>l.quantity||linked.has(a.sheet+'|'+a.code))throw Error('缺藥關聯無效');linked.add(a.sheet+'|'+a.code);}
 return {kind:d.kind,version:d.version,...(d.version===2?{currency:'TWD'}:{}),...(shortageLinks.length?{shortageLinks:shortageLinks.map(a=>({shortageId:a.shortageId,sheet:a.sheet,code:a.code,quantity:a.quantity}))}:{}),id:d.id,action:d.action,date:d.date,actor:d.actor.trim(),note:d.note.trim(),lines,...(['沖銷','取消訂貨'].includes(d.action)?{reverses:d.reverses}:{})};
}
function receiptReversalFields(line,row,events,original){
 const sameItem=item=>item.sheet===line.sheet&&item.code===line.code&&item.name===line.name;
 const reversed=new Set(events.filter(e=>e.draft.action==='沖銷').map(e=>e.draft.reverses));
 const index=events.indexOf(original);
 const writes=(event,after)=>{
  if(event.draft.action!=='進貨')return undefined;
  const item=event.lines?.find(sameItem);
  if(item?.[after]!==undefined)return item;
  if(item&&after==='updateDateAfter')return {updateDateAfter:{stringValue:event.draft.date.replaceAll('-','/')}};
 };
 const newer=after=>events.slice(index+1).some(e=>!reversed.has(e.draft.id)&&writes(e,after));
 const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 function restore(before,after,current){
  const first=writes(original,after);
  if(first?.[before]===undefined||!equal(first[after],current)||newer(after))return undefined;
  let previous=first[before];
  // Skip earlier reversed writes when their value is still in this receipt's snapshot.
  for(let i=index-1;i>=0;i--){
   const prior=writes(events[i],after);
   if(!prior)continue;
   if(!reversed.has(events[i].draft.id)||prior[before]===undefined||!equal(prior[after],previous))break;
   previous=prior[before];
  }
  return previous;
 }
 const price=restore('priceBefore','priceAfter',row.price??'');
 const newerDate=row.lastLossAt>original.time||events.slice(index+1).some(e=>
  (e.draft.action==='建檔'||(e.draft.action==='沖銷'&&!e.lines?.some(item=>item.receiptDateResult)))&&e.lines?.some(sameItem));
 const date=newerDate?undefined:restore('updateDateBefore','updateDateAfter',row.updateDate);
 return {
  ...(!row.priceFormula&&price!==undefined?{priceBefore:row.price??'',priceAfter:price}:{}),
  ...(date===undefined?{receiptDateResult:'preserved'}:{receiptDateResult:'restored',updateDateBefore:row.updateDate,updateDateAfter:date})
 };
}
export function cloudPlan(d,rows,events=[]) {
 const old=events.find(e=>e.draft.id===d.id);
 if(old){if(JSON.stringify(old.draft)!==JSON.stringify(d))throw Error('同交易編號內容不同，停止寫入');return {duplicate:true,lines:old.lines};}
 let original;
 if(['沖銷','取消訂貨'].includes(d.action)){
  original=events.find(e=>e.draft.id===d.reverses);
  if(!original||original.draft.action!==(d.action==='沖銷'?'進貨':'訂貨'))throw Error('找不到可更正的原交易');
  if(events.some(e=>e.draft.reverses===d.reverses))throw Error('原交易已更正');
  if(JSON.stringify(d.lines)!==JSON.stringify(original.draft.lines))throw Error('沖銷品項須與原交易相同');
 }
 if(d.action==='取消訂貨'){
  // The original order is historical. Rebuild its display from the current
  // catalog and let the weekly planner attach only this cancellation's edits.
  const lines=d.lines.map(l=>{
   const matches=rows.filter(r=>r.sheet===l.sheet&&r.code===l.code);
   const row=!l.manual&&matches.length===1&&matches[0].name===l.name?matches[0]:null;
   const stock=l.manual?'未建檔':row&&Number.isInteger(row.stock)&&row.stock>=0&&!row.formula?row.stock:'待核對';
   return {...l,before:stock,after:stock,
    ...(l.unitPriceCents===undefined?{}:{amountCents:l.unitPriceCents*l.quantity}),
    ...(row?{row:row.row,sheetId:row.sheetId}:{})};
  });
  return {duplicate:false,lines};
 }
 const lines=d.lines.map(l=>{
  if(l.manual){
   if(rows.some(r=>r.sheet===l.sheet&&((l.code&&r.code===l.code)||r.name.normalize('NFKC').replace(/\s/g,'')===l.name.normalize('NFKC').replace(/\s/g,''))))throw Error(l.name+' 已有庫存品項，請重新同步並使用原品項');
   return {...l,before:'未建檔',after:'未建檔',...(l.unitPriceCents===undefined?{}:{amountCents:l.unitPriceCents*l.quantity})};
  }
  const matches=rows.filter(r=>r.sheet===l.sheet&&(l.code?r.code===l.code:r.name===l.name));
  if(d.action==='建檔'||(d.action==='進貨'&&l.create)){
   if(matches.length||rows.some(r=>r.sheet===l.sheet&&r.name===l.name))throw Error(l.code+' 編號或藥名已存在');
   return {...l,before:0,after:l.quantity,...(d.action==='進貨'?{updateDateBefore:{},updateDateAfter:{stringValue:d.date.replaceAll('-','/')}}:{}),...(l.unitPriceCents===undefined?{}:{amountCents:l.unitPriceCents*l.quantity,priceBefore:'',priceAfter:l.unitPriceCents/100})};
  }
  if(matches.length!==1||matches[0].code!==l.code||matches[0].name!==l.name)throw Error(l.code+' 編號或藥名不符，請重新同步');
  const r=matches[0];if(!Number.isInteger(r.stock)||r.stock<0||r.formula)throw Error(l.code+' 庫存未填、含公式或非整數，請先核對');
  const delta=d.action==='進貨'?l.quantity:d.action==='沖銷'?-l.quantity:0;
  const priceUpdate=d.action==='進貨'&&l.unitPriceCents!==undefined;
  if(priceUpdate&&r.priceFormula)throw Error(l.code+' E欄含公式，請先核對價格設定，尚未入帳');
  const after=r.stock+delta;if(after<0||after>1000000)throw Error('入帳後庫存超出範圍');
  return {...l,...(Object.hasOwn(l,'unitPriceCents')?{amountCents:l.unitPriceCents*l.quantity}:{}),...(priceUpdate?{priceBefore:r.price??'',priceAfter:l.unitPriceCents/100}:{}),
   ...(d.action==='進貨'&&r.updateDate?{updateDateBefore:r.updateDate,updateDateAfter:{stringValue:d.date.replaceAll('-','/')}}:{}),
   ...(d.action==='沖銷'?receiptReversalFields(l,r,events,original):{}),row:r.row,sheetId:r.sheetId,before:r.stock,after};
 });
 return {duplicate:false,lines};
}
