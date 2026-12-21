// New orders follow posted receipts. Existing historical decisions stay intact.
const ARRIVAL_LOG='藥庫_到貨結單';
const ARRIVAL_LEGACY_BEFORE='2026-12-15T15:38:00.000Z';
// Switch on posting time, not a possibly backdated invoice or the current clock.
const ARRIVAL_AUTO_FROM='2026-12-21T15:18:30.000Z';
const ARRIVAL_MANUAL='舊單實收';
// This sheet is a fixed list of historical orders. E is the only input. K
// rejects invalid values (including formula results); empty is distinct from 0.
function arrivalManualRead_(){
 const tab=SpreadsheetApp.openById(ERP.inventory).getSheetByName(ARRIVAL_MANUAL);
 if(!tab)return {rows:[]};
 const last=tab.getLastRow();
 if(last<2||last>10000)throw Error('舊單實收範圍異常，請檢查工作表');
 const [header,...rows]=tab.getRange(2,1,last-1,11).getValues();
 if(header.join('|')!=='廠商分頁|編號|藥品名稱|訂購（瓶）|實收（瓶）|核對結果|缺藥率|訂貨日|訂單編號|比對列|有效實收')throw Error('舊單實收表頭不符，請檢查第 2 列');
 return {rows,url:'https://docs.google.com/spreadsheets/d/'+ERP.inventory+'/edit#gid='+tab.getSheetId()};
}
// Assign each receipt to the newest matching order that existed when it was
// posted. Replaying a later order (or cancelling it) must not move earlier lots.
function arrivalAutomatic_(orders,groups,supply,valid,id){
 const start=Date.parse(ARRIVAL_AUTO_FROM),routes=new Map(),cancelled=new Map();
 for(const {draft:d,time} of orders)if(d.action==='取消訂貨')cancelled.set(d.reverses,Date.parse(time));
 for(const [position,{draft:d,time}] of orders.entries()){
  const posted=Date.parse(time);
  if(d.action!=='訂貨'||!(posted>=start))continue;
  const end=cancelled.get(d.id)||Infinity;
  for(const l of d.lines.filter(valid)){
   const k=id(l.sheet,l.code),key=id(d.id,l.sheet);
   if(!routes.has(k))routes.set(k,[]);
   routes.get(k).push({key,date:d.date,posted,end,position});
  }
 }
 // A combined order can contain several suppliers. Only the supplier that
 // actually delivered an ordered item starts a shortage calculation.
 const batches=new Map();
 const batch=g=>id(g.id,g.sheet.replace(/(?:單方|複方|OTC)$/,''));
 for(const list of routes.values())list.sort((a,b)=>b.date.localeCompare(a.date)||b.posted-a.posted||b.position-a.position);
 const ownerAt=(sheet,code,date,posted)=>routes.get(id(sheet,code))?.find(o=>o.date<=date&&o.posted<=posted&&posted<o.end);
 for(const lot of supply.values()){
  const posted=Date.parse(lot.time);
  if(!(posted>=start)||!Number.isFinite(Date.parse(lot.date)))continue;
  const owner=ownerAt(lot.sheet,lot.code,lot.date,posted);
  const g=owner&&groups.get(owner.key);
  // If the original owner was later cancelled, do not backfill an older order.
  if(!g||g.review||g.closed||!lot.quantity)continue;
  const line=g.lines.find(l=>l.code===lot.code);
  if(line.name!==lot.name){line.review=true;continue;}
  const key=batch(g);
  if(!batches.has(key))batches.set(key,new Map());
  batches.get(key).set(lot.id,{date:lot.date,posted});
  line.received+=lot.quantity;
  line.choices.push({id:lot.id,date:lot.date,quantity:lot.quantity,ambiguous:false});
 }
 for(const g of groups.values())if(g.autoOrder&&!g.closed&&!g.review){
  // Keep this live, not journal-closed. Later deliveries and reversals
  // recompute every line, including a missing item in a partially filled batch.
  const deliveries=Array.from(batches.get(batch(g))?.values()||[]),marked=g.noDelivery;
  if(deliveries.length){g.autoReceived=true;delete g.noDelivery;}
  if(!g.autoReceived&&!g.noDelivery)continue;
  for(const line of g.lines){
   if(line.review)continue;
   // A delivery for a different item must not newly mark an older, already
   // superseded line as missing. Keep its result as of its own delivery.
   const matched=line.received||deliveries.some(lot=>ownerAt(g.sheet,line.code,lot.date,lot.posted)?.key===g.key);
   if(!matched&&!marked)continue;
   line.confirmed=true;line.automatic=!!matched;
  }
 }
}
function arrivalGroups_(orders,receipts,events,manual=[]){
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
  !/^QA(?:[-_]|\d{8})/i.test(l.code)&&!/^校正專用/.test(l.sheet)&&!/不供調劑|驗收專用|非藥品/.test(l.name);
 const groups=new Map(),supply=new Map(),byItem=new Map(),latest=new Map(),byLine=new Map(),inputs=new Map();
 manual.forEach(([sheet,code,name,quantity,received,,,date,order,,validated],i)=>{
  const key=id(order,sheet,code);
  // Duplicate rows must never apply the first (or last) amount by accident.
  inputs.set(key,inputs.has(key)?null:{name,quantity,received,validated,date,row:i+3});
 });
 for(const e of events){
  if(e.kind==='legacy'){
   for(const entry of e.items)byLine.set(id(entry.key,entry.code),{...entry,operationId:e.operationId});
  }else latest.set(e.key,e);
 }
 for(const {draft:d,time} of live(orders,'訂貨','取消訂貨')){
  for(const l of d.lines.filter(valid)){
   const {sheet,code,name,quantity}=l,key=id(d.id,sheet);
   if(!groups.has(key))groups.set(key,{key,sheet,id:d.id,date:d.date,time,legacy:!time||time<ARRIVAL_LEGACY_BEFORE,closed:false,lines:[]});
   const g=groups.get(key),prior=g.lines.find(line=>line.code===code);
   if(Date.parse(time)>=Date.parse(ARRIVAL_AUTO_FROM))g.autoOrder=true;
   if(prior){if(prior.name!==name)throw Error('同一訂單編號對應多個藥名');prior.quantity+=quantity;}
   else g.lines.push({code,name,quantity,received:0,choices:[]});
  }
 }
 for(const {draft:d,time} of live(receipts,'進貨','沖銷')){
  for(const l of d.lines.filter(valid)){
   const item=id(l.sheet,l.code,l.name),key=id(item,d.id);
   if(!byItem.has(item))byItem.set(item,[]);
   if(!supply.has(key)){
    const lot={id:d.id,sheet:l.sheet,code:l.code,name:l.name,date:d.date,time,quantity:0,candidates:[]};
    byItem.get(item).push(lot);supply.set(key,lot);
   }
   supply.get(key).quantity+=l.quantity;
  }
 }
 for(const g of groups.values()){
  const saved=latest.get(g.key);
  g.revision=saved?.operationId||'';
  if(g.autoOrder&&saved?.kind==='missing')g.noDelivery=true;
  // Historical orders may contain a mix of verified and unknown lines. Each
  // decision reserves only its own receipts and can be reversed independently.
  if(g.legacy&&!saved){
   g.byItem=true;
   for(const line of g.lines){
    const item=byLine.get(id(g.key,line.code));
    if(!item){
     const match=inputs.get(id(g.id,g.sheet,line.code));
     if(!match||match.name!==line.name||match.quantity!==line.quantity||match.date!==g.date)continue;
     line.sheetRow=match.row;
     const n=match.received;
     if(Number.isSafeInteger(n)&&n>=0&&n===match.validated){
      line.received=n;line.confirmed=true;line.sheetConfirmed=true;
     }
     continue;
    }
    line.decisionId=item.operationId;
    if(item.mode==='reopen')continue;
    const links=item.used.map(([rid,n])=>({lot:supply.get(id(id(g.sheet,line.code,line.name),rid)),n}));
    if(links.some(({lot})=>!lot||lot.date<g.date)){line.review=true;continue;}
    if(item.paper!==null){
     if(links.length||!Number.isSafeInteger(item.paper)||item.paper<0||item.paper>line.quantity)throw Error('舊單實收數量異常');
     line.received=item.paper;line.paper=true;
    }
    for(const {lot,n} of links){
     if(!Number.isSafeInteger(n)||n<1||n>lot.quantity||line.received+n>line.quantity)throw Error('舊單進貨分配數量異常');
     lot.quantity-=n;line.received+=n;
     line.choices.push({id:lot.id,date:lot.date,quantity:n});
    }
    line.confirmed=true;line.automatic=item.mode==='exact';
   }
   g.closed=g.lines.every(l=>l.confirmed);
   continue;
  }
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
 arrivalAutomatic_(orders,groups,supply,valid,id);
 for(const g of groups.values())if(!g.closed&&!g.autoOrder)for(const line of g.lines){
  if(line.confirmed)continue;
  for(const lot of byItem.get(id(g.sheet,line.code,line.name))||[]){
   if(lot.quantity>0&&lot.date>=g.date&&!(Date.parse(lot.time)>=Date.parse(ARRIVAL_AUTO_FROM)))lot.candidates.push({line,g});
  }
 }
 for(const lot of supply.values())for(const {line,g} of lot.candidates){
  const ambiguous=lot.candidates.length>1||lot.time<g.time;
  const choice={id:lot.id,date:lot.date,quantity:lot.quantity,ambiguous};
  if(g.byItem)choice.historical=Boolean(g.time&&lot.time&&lot.time>=g.time&&lot.time<ARRIVAL_LEGACY_BEFORE&&
   Number.isFinite(Date.parse(g.time))&&Number.isFinite(Date.parse(lot.time))&&Number.isFinite(Date.parse(g.date))&&Number.isFinite(Date.parse(lot.date)));
  line.choices.push(choice);
 }
 // A timestamp tie on a new order goes to the last appended order, as above.
 const positions=new Map(orders.map(({draft:d},i)=>[d.id,i]));
 return [...groups.values()].sort((a,b)=>b.date.localeCompare(a.date)||
  (a.autoOrder&&b.autoOrder?Date.parse(b.time)-Date.parse(a.time)||positions.get(b.id)-positions.get(a.id):String(b.time||'').localeCompare(String(a.time||''))));
}
function arrivalState_(){
 const t=shortageReadTables_(ERP.inventory,[ERP.log,ARRIVAL_LOG]);
 const orders=shortageReadTables_(ERP.orders,[ERP.orderLog])[ERP.orderLog];
 const manual=arrivalManualRead_(),events=t[ARRIVAL_LOG],groups=arrivalGroups_(orders,t[ERP.log],events,manual.rows);
 const revision=Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,JSON.stringify(groups),Utilities.Charset.UTF_8));
 return {groups,revision,events,orders,receipts:t[ERP.log],manual};
}
function arrivalRead_(){
 const {groups,revision,manual}=arrivalState_();
 return manual.url?{groups,revision,manualUrl:manual.url}:{groups,revision};
}
function arrivalCheck_(g,kind,used){
 if(g?.byItem)throw Error('歷史訂單請改用「舊單核對」，逐項確認實收');
 if(g?.autoOrder){
  if(!Array.isArray(used)||used.length)throw Error('新單會自動計算，無須手動分配進貨');
  if(kind==='open'&&(g.noDelivery||g.closed||g.review))return;
  if(kind==='missing'&&!g.noDelivery&&!g.closed&&!g.review&&!g.autoReceived&&!g.lines.some(l=>l.review))return;
  throw Error('到貨狀態已變更，請重新讀取');
 }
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
function arrivalLegacyCheck_(groups,items){
 if(!Array.isArray(items)||!items.length||items.length>100)throw Error('每次請核對 1 至 100 項');
 const id=(key,code)=>JSON.stringify([key,code]);
 const pending=new Map(arrivalLegacyRows_(groups).map(r=>[id(r.g.key,r.line.code),r]));
 return items.map(item=>{
  const key=id(item.key,item.code),entry=pending.get(key);
  if(!entry)throw Error('品項重複或已非最新有效訂單');
  pending.delete(key);
  const next=arrivalLegacyDecision_(entry,item.mode,item.used,item.paper);
  if(JSON.stringify(next.used)!==JSON.stringify(item.used)||next.paper!==item.paper)throw Error('配對明細已變更');
  return next;
 });
}
function arrivalSameItems_(a,b){
 if(a===undefined||b===undefined)return a===b;
 const ordered=items=>items.map(x=>[x.key,x.code,x.mode,x.used,x.paper]);
 return Array.isArray(a)&&Array.isArray(b)&&JSON.stringify(ordered(a))===JSON.stringify(ordered(b));
}
function arrivalSave_(input){
 const lock=LockService.getScriptLock();
 if(!lock.tryLock(30000))throw Error('其他交易處理中，請稍後再核對');
 try{
  const {operationId,key,revision,kind,used,items}=input||{};
  if(!/^AR-[a-f0-9-]{36}$/i.test(operationId))throw Error('結單編號無效');
  const state=arrivalState_(),prior=state.events.find(e=>e.operationId===operationId);
  if(prior){
   if(prior.key!==key||prior.kind!==kind||JSON.stringify(prior.used)!==JSON.stringify(used)||!arrivalSameItems_(prior.items,items))throw Error('結單編號衝突');
   return {operationId};
  }
  if(revision!==state.revision)throw Error('交易已有更新，請重新核對後再結單');
  let payload;
  if(kind==='legacy'){
   if(key!==undefined||used!==undefined)throw Error('舊單核對格式錯誤');
   payload={kind,items:arrivalLegacyCheck_(state.groups,items)};
  }else{
   arrivalCheck_(state.groups.find(g=>g.key===key),kind,used);
   payload={key,kind,used};
  }
  const now=new Date().toISOString(),data=JSON.stringify({...payload,operationId,time:now,actor:Session.getActiveUser().getEmail()});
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
  const after=arrivalGroups_(state.orders,state.receipts,[...state.events,JSON.parse(data)],state.manual.rows);
  requests.push(...arrivalProjection_(ss,after));
  Sheets.Spreadsheets.batchUpdate({requests},ERP.inventory);
  return {operationId};
 }finally{lock.releaseLock();}
}

// Derived data only. J:O is the one-time archive of old handwritten values.
const ARRIVAL_INDEX='缺藥比對';
const ARRIVAL_HEADERS=['分頁與編號','藥品名稱','訂購量','實到量','狀態','訂貨日','訂單編號'];
// J resolves the current index row from the entire original order identity.
// Keep both cells live on every rebuild, even after a quantity was entered.
function arrivalManualCells_(row){
 const got="=IFERROR(XLOOKUP(ROW(),'舊單實收'!$J$3:$J,'舊單實收'!$K$3:$K,\"\",0),\"\")";
 const status='=IF(ISNUMBER(D'+row+'),IF(D'+row+'=0,"缺藥",IF(D'+row+'<C'+row+',"部分缺藥","到齊")),"待核對")';
 return [got,status].map(formulaValue=>({userEnteredValue:{formulaValue}}));
}
function arrivalProjection_(ss,groups){
 const tab=ss.getSheetByName(ARRIVAL_INDEX);
 if(!tab||tab.getRange(1,1,1,7).getDisplayValues()[0].join('|')!==ARRIVAL_HEADERS.join('|'))throw Error('缺藥比對表頭異常，請先核對');
 const sheetId=tab.getSheetId(),rows=arrivalRows_(groups),max=tab.getMaxRows(),last=tab.getLastRow();
 const requests=[];
 if(rows.length+1>max)requests.push({appendDimension:{sheetId,dimension:'ROWS',length:rows.length+1-max}});
 const range=(startRowIndex,endRowIndex)=>({sheetId,startColumnIndex:0,endColumnIndex:7,startRowIndex,endRowIndex});
 const cell=v=>v===''?{}:{userEnteredValue:typeof v==='number'?{numberValue:v}:{stringValue:v}};
 const linked=new Set(arrivalLegacyRows_(groups).filter(r=>r.line.sheetRow).map(r=>r.g.sheet+'|'+r.line.code));
 const data=rows.map((r,i)=>{
  const values=r.map(cell);
  if(linked.has(r[0]))values.splice(3,2,...arrivalManualCells_(i+2));
  return {values};
 });
 if(rows.length)requests.push({updateCells:{range:range(1,rows.length+1),rows:data,fields:'userEnteredValue'}});
 if(last>rows.length+1)requests.push({repeatCell:{range:range(rows.length+1,last),cell:{},fields:'userEnteredValue'}});
 return requests;
}
function arrivalRebuildLocked_(){
 const state=arrivalRead_();
 const requests=arrivalProjection_(SpreadsheetApp.openById(ERP.inventory),state.groups);
 if(requests.length)Sheets.Spreadsheets.batchUpdate({requests},ERP.inventory);
 return state;
}
// Orders and inventory live in different workbooks. Never report a verified order
// as failed if the derived view needs a refresh.
function arrivalAfterCommit_(action){
 if(!['訂貨','取消訂貨','進貨','沖銷'].includes(action))return {};
 try{arrivalRebuildLocked_();return {};}
 catch(e){return {warning:'本筆已入帳。請到庫存總覽按「更新缺藥率」重新同步 K、L 欄，勿重複入帳。'};}
}
function arrivalSync_(){
 const lock=LockService.getScriptLock();
 if(!lock.tryLock(30000))throw Error('其他交易處理中，請稍後再試');
 try{return arrivalRebuildLocked_();}finally{lock.releaseLock();}
}

// New supplier tabs receive the same header-anchored spill formulas as existing tabs.
function arrivalNewSheet_(sheetId,name){
 const forms=["=VSTACK(\"缺藥\",MAP(B3:B,D3:D,LAMBDA(code,drug,IF(OR(code=\"\",drug=\"\"),\"\",LET(pos,IFNA(XMATCH(\"NAME_HERE|\"&TRIM(code),'缺藥比對'!$A$2:$A,0),0),IF(pos=0,\"\",IF(OR(COUNTIF(B3:B,code)<>1,NOT(EXACT(INDEX('缺藥比對'!$B$2:$B,pos),TRIM(drug)))),\"待核對\",INDEX('缺藥比對'!$E$2:$E,pos))))))))","=VSTACK(\"缺藥率\",MAP(B3:B,K3:K,LAMBDA(code,st,IF(OR(st=\"缺藥\",st=\"部分缺藥\",st=\"到齊\"),LET(pos,IFNA(XMATCH(\"NAME_HERE|\"&TRIM(code),'缺藥比對'!$A$2:$A,0),0),qty,INDEX('缺藥比對'!$C$2:$C,pos),got,INDEX('缺藥比對'!$D$2:$D,pos),IF(AND(pos>0,ISNUMBER(qty),qty>0,ISNUMBER(got),got>=0),MAX(0,(qty-got)/qty),\"\")),\"\"))))"];
 const values=forms.map((f,i)=>({userEnteredValue:{formulaValue:f.replace('NAME_HERE',()=>name.replace(/"/g,'""'))},
  note:i?'缺少瓶數 ÷ 訂購瓶數。待到貨、待核對或無訂單留白。':'依最新有效訂單。新單進貨入帳後自動更新，同單同廠未送的品項顯示缺藥。分批到貨累加，沖銷會扣回。'}));
 return [{updateCells:{start:{sheetId,rowIndex:1,columnIndex:10},rows:[{values}],fields:'userEnteredValue,note'}},
  {repeatCell:{range:{sheetId,startRowIndex:2,startColumnIndex:11,endColumnIndex:12},cell:{userEnteredFormat:{numberFormat:{"type":"PERCENT","pattern":"[=1]0%;[=0]0%;0.0%"}}},fields:'userEnteredFormat.numberFormat'}}];
}
