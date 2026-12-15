// A delivery is finalized per order and supplier sheet. Only this journal is writable.
const ARRIVAL_LOG='藥庫_到貨結單';
function arrivalGroups_(orders,receipts,events){
 const live=(list,action,reverse)=>{
  const undone=new Set(list.filter(e=>e.draft.action===reverse).map(e=>e.draft.reverses));
  const seen=new Set();
  return list.filter(({draft:d})=>{
   if(d.action!==action||undone.has(d.id))return false;
   if(!d.id||seen.has(d.id))throw Error('交易編號重複或遺失，請先核對');
   seen.add(d.id);return true;
  });
 };
 const id=(...fields)=>JSON.stringify(fields);
 const valid=l=>l.sheet&&l.code&&l.name&&Number.isSafeInteger(l.quantity)&&l.quantity>0&&!l.manual&&
  !(l.sheet==='科達單方'&&l.code==='QA20261120A');
 const groups=new Map(),supply=new Map(),byItem=new Map(),latest=new Map();
 for(const e of events)latest.set(e.key,e);
 for(const {draft:d,time} of live(orders,'訂貨','取消訂貨')){
  for(const l of d.lines.filter(valid)){
   const {sheet,code,name,quantity}=l,key=id(d.id,sheet);
   if(!groups.has(key))groups.set(key,{key,sheet,id:d.id,date:d.date,time,legacy:!time||time<'2026-12-15T15:38:00.000Z',closed:false,lines:[]});
   const g=groups.get(key),prior=g.lines.find(line=>line.code===code);
   if(prior){if(prior.name!==name)throw Error('同一訂單編號對應多個藥名');prior.quantity+=quantity;}
   else g.lines.push({code,name,quantity,received:0,choices:[]});
  }
 }
 for(const {draft:d,time} of live(receipts,'進貨','沖銷')){
  for(const l of d.lines.filter(valid)){
   const item=id(l.sheet,l.code,l.name),key=id(item,d.id);
   if(!byItem.has(item))byItem.set(item,[]);
   if(!supply.has(key)){
    const lot={id:d.id,date:d.date,time,quantity:0,candidates:[]};
    byItem.get(item).push(lot);supply.set(key,lot);
   }
   supply.get(key).quantity+=l.quantity;
  }
 }
 for(const g of groups.values()){
  const saved=latest.get(g.key);
  g.revision=saved?.operationId||'';
  if(saved?.kind!=='close')continue;
  const links=saved.used.map(([code,receipt,n])=>{
   const line=g.lines.find(l=>l.code===code);
   const lot=line&&supply.get(id(id(g.sheet,code,line.name),receipt));
   return {line,lot,n};
  });
  // A reversal invalidates the entire decision. Do not turn a correction into a shortage.
  if(links.some(x=>!x.lot)){g.review=true;continue;}
  for(const {line,lot,n} of links){
   lot.quantity-=n;line.received+=n;
   if(lot.quantity<0||line.received>line.quantity||!Number.isSafeInteger(n)||n<1)throw Error('結單分配數量異常');
   line.choices.push({id:lot.id,date:lot.date,quantity:n});
  }
  g.closed=true;
 }
 for(const g of groups.values())if(!g.closed)for(const line of g.lines){
  for(const lot of byItem.get(id(g.sheet,line.code,line.name))||[]){
   if(lot.quantity>0&&lot.date>=g.date)lot.candidates.push({line,g});
  }
 }
 for(const lot of supply.values())for(const {line,g} of lot.candidates){
  const ambiguous=lot.candidates.length>1||lot.time<g.time;
  line.choices.push({id:lot.id,date:lot.date,quantity:lot.quantity,ambiguous});
 }
 return [...groups.values()].sort((a,b)=>b.date.localeCompare(a.date)||b.time.localeCompare(a.time));
}
function arrivalState_(){
 const t=shortageReadTables_(ERP.inventory,[ERP.log,ARRIVAL_LOG]);
 const orders=shortageReadTables_(ERP.orders,[ERP.orderLog])[ERP.orderLog];
 const events=t[ARRIVAL_LOG],groups=arrivalGroups_(orders,t[ERP.log],events);
 const revision=Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,JSON.stringify(groups),Utilities.Charset.UTF_8));
 return {groups,revision,events};
}
function arrivalRead_(){
 const {groups,revision}=arrivalState_();return {groups,revision};
}
function arrivalCheck_(g,kind,used){
 if(!g||!['open','close'].includes(kind)||g.closed!==(kind==='open')||!Array.isArray(used)||kind==='open'&&used.length)throw Error('結單狀態已變更，請重新讀取');
 const totals=new Map(),seen=new Set();
 for(const tuple of used){
  if(!Array.isArray(tuple)||tuple.length!==3)throw Error('配對格式錯誤');
  const [code,rid,n]=tuple,line=g.lines.find(l=>l.code===code),lot=line?.choices.find(c=>c.id===rid);
  const key=JSON.stringify([code,rid]),sum=(totals.get(code)||0)+n;
  if(!lot||seen.has(key)||!Number.isSafeInteger(n)||n<=0||n>lot.quantity||sum>line.quantity)throw Error('到貨數量超過可配對範圍或重複');
  seen.add(key);totals.set(code,sum);
 }
}
function arrivalSave_(input){
 const lock=LockService.getScriptLock();
 if(!lock.tryLock(30000))throw Error('其他交易處理中，請稍後再核對');
 try{
  const {operationId,key,revision,kind,used}=input||{};
  if(!/^AR-[a-f0-9-]{36}$/i.test(operationId))throw Error('結單編號無效');
  const state=arrivalState_(),prior=state.events.find(e=>e.operationId===operationId);
  if(prior){
   if(prior.key!==key||prior.kind!==kind||JSON.stringify(prior.used)!==JSON.stringify(used))throw Error('結單編號衝突');
   return {operationId};
  }
  if(revision!==state.revision)throw Error('交易已有更新，請重新核對後再結單');
  arrivalCheck_(state.groups.find(g=>g.key===key),kind,used);
  const now=new Date().toISOString(),data=JSON.stringify({key,kind,used,operationId,time:now,actor:Session.getActiveUser().getEmail()});
  if(data.length>48000||state.events.length>=9999)throw Error('結單紀錄過大，請分開核對');
  const ss=SpreadsheetApp.openById(ERP.inventory),sh=ss.getSheetByName(ARRIVAL_LOG);
  let sheetId=sh?.getSheetId();
  const requests=[],row=cols=>({values:cols.map(stringValue=>({userEnteredValue:{stringValue}}))});
  if(!sh){
   const ids=new Set(ss.getSheets().map(s=>s.getSheetId()));sheetId=904295010;while(ids.has(sheetId))sheetId++;
   requests.push({addSheet:{properties:{sheetId,title:ARRIVAL_LOG,gridProperties:{rowCount:2,columnCount:3,frozenRowCount:1}}}},
    {updateCells:{start:{sheetId,rowIndex:0,columnIndex:0},rows:[row(['事件編號','資料JSON','更新時間'])],fields:'userEnteredValue'}});
  }
  requests.push({appendCells:{sheetId,rows:[row([operationId,data,now])],fields:'userEnteredValue'}});
  Sheets.Spreadsheets.batchUpdate({requests},ERP.inventory);
  return {operationId};
 }finally{lock.releaseLock();}
}
