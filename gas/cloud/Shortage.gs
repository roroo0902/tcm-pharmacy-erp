const Shortage=(function(){
const UUID='[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
function text(value,label,max){if(typeof value!=='string'||!value.trim()||value.trim().length>max||/[\u0000-\u001f]/.test(value))throw Error(label+'格式無效');return value.trim();}
function integer(value,label,min=0){if(!Number.isSafeInteger(value)||value<min||value>1000000)throw Error(label+'須為有效整數');return value;}
function choice(value,values,label){if(!values.includes(value))throw Error(label+'無效');return value;}
function identifier(value,prefix){if(typeof value!=='string'||!new RegExp('^'+prefix+'-'+UUID+'$','i').test(value))throw Error('紀錄編號無效');return value;}
function revision(value){if(!Number.isSafeInteger(value)||value<0)throw Error('版本無效');return value;}
function item(value){if(!value||typeof value!=='object')throw Error('品項無效');return {sheet:text(value.sheet,'分頁',100),code:text(value.code,'藥品編號',60),name:text(value.name,'藥品名稱',120)};}
function note(value){if(typeof value!=='string'||value.length>2000||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value))throw Error('備註格式無效');return value.trim();}
function date(value){if(value==='')return '';if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||!Number.isFinite(Date.parse(value))||new Date(value).toISOString().slice(0,10)!==value)throw Error('預計到貨日期無效');return value;}
function normalizeShortage(input){
 if(!input||typeof input!=='object')throw Error('缺藥紀錄無效');
 const r={id:identifier(input.id,'SH'),revision:revision(input.revision),...item(input),need:integer(input.need,'待補數量'),threshold:integer(input.threshold,'補貨門檻'),priority:choice(input.priority,['normal','urgent'],'優先順序'),status:choice(input.status,['pending','confirmed','sufficient','closed','cancelled','deferred'],'處理狀態'),supply:choice(input.supply,['unknown','available','unavailable'],'供貨狀態'),eta:date(input.eta),note:note(input.note),actor:text(input.actor,'經手人',80)};
 if(['closed','cancelled','deferred'].includes(r.status)&&!r.note)throw Error('結案、取消或暫不補貨須填寫原因');return r;
}
function normalizeSubstitution(input){
 if(!input||typeof input!=='object')throw Error('替代設定無效');
 const r={id:identifier(input.id,'SU'),revision:revision(input.revision),from:item(input.from),to:item(input.to),priority:integer(input.priority,'替代優先順序',1),note:note(input.note),status:choice(input.status,['pending','confirmed','disabled'],'確認狀態'),actor:text(input.actor,'經手人',80)};
 if(r.from.sheet===r.to.sheet&&r.from.code===r.to.code)throw Error('替代品項不得與缺藥品項相同');
 if(r.status==='confirmed'&&!r.note)throw Error('確認替代設定前須填寫適用條件與限制');return r;
}
function allocationShape(input){if(!input||typeof input!=='object')throw Error('交易關聯無效');return {shortageId:identifier(input.shortageId,'SH'),kind:choice(input.kind,['order','receipt'],'交易關聯種類'),transactionId:text(input.transactionId,'交易編號',100),sheet:text(input.sheet,'分頁',100),code:text(input.code,'藥品編號',60),quantity:integer(input.quantity,'關聯數量',1)};}
function transactionLine(a,orderEvents,receiptEvents){
 const events=a.kind==='order'?orderEvents:receiptEvents,action=a.kind==='order'?'訂貨':'進貨',reverse=a.kind==='order'?'取消訂貨':'沖銷';
 const found=events.filter(e=>e?.draft?.id===a.transactionId&&e.draft.action===action);
 if(found.length!==1)throw Error('找不到唯一已入帳交易');
 if(events.some(e=>e?.draft?.action===reverse&&e.draft.reverses===a.transactionId))throw Error('原交易已取消或沖銷');
 const lines=(found[0].draft.lines||[]).filter(l=>l.sheet===a.sheet&&l.code===a.code);
 if(lines.length!==1||!Number.isSafeInteger(lines[0].quantity)||lines[0].quantity<=0)throw Error('交易品項或數量無效');return lines[0];
}
function validateAllocation(input,allocations=[],orderEvents=[],receiptEvents=[]){
 const a=allocationShape(input),line=transactionLine(a,orderEvents,receiptEvents);
 let used=0;for(const x of allocations){if(x.kind===a.kind&&x.transactionId===a.transactionId&&x.sheet===a.sheet&&x.code===a.code){integer(x.quantity,'既有關聯數量',1);used+=x.quantity;}}
 if(used+a.quantity>line.quantity)throw Error('關聯數量超過原交易數量');return a;
}
function shortageProgress(record,allocations=[],orderEvents=[],receiptEvents=[]){
 const r=normalizeShortage(record);let ordered=0,received=0,invalidAllocations=0;
 // Validate global totals, not just this shortage: another record may share a transaction.
 for(let i=0;i<allocations.length;i++){const input=allocations[i];if(input.shortageId!==r.id)continue;
  try{const a=validateAllocation(input,allocations.filter((_,j)=>j!==i),orderEvents,receiptEvents),line=transactionLine(a,orderEvents,receiptEvents);if(a.sheet!==r.sheet||a.code!==r.code||line.name!==r.name)throw Error('藥品身分不符');if(a.kind==='order')ordered+=a.quantity;else received+=a.quantity;}catch{invalidAllocations++;}}
 const outstanding=Math.max(0,ordered-received),toOrder=Math.max(0,r.need-Math.max(ordered,received));
 return {ordered,received,outstanding,toOrder,progress:received>0?(outstanding>0||toOrder>0?'partial':'arrived'):ordered>0?'pending':'unordered',invalidAllocations};
}

return {normalizeShortage,normalizeSubstitution,validateAllocation,shortageProgress};})();
// Shortage records are append-only revisions. Never modifies inventory cells.
const SHORTAGE_TABLES={records:'缺藥管理',substitutions:'缺藥替代設定',events:'缺藥追蹤紀錄'};
function shortageRows_(ss,title){const sh=ss.getSheetByName(title);if(!sh)return [];if(sh.getRange(1,1,1,3).getDisplayValues()[0].join('|')!=='事件編號|資料JSON|更新時間')throw Error(title+' 表頭不符');if(sh.getLastRow()>10000)throw Error(title+' 超過讀取上限');return sh.getLastRow()<2?[]:sh.getRange(2,1,sh.getLastRow()-1,3).getValues().filter(r=>r.some(v=>v!==''&&v!==null)).map(r=>JSON.parse(r[1]));}
function shortageLatest_(rows){const m=new Map();rows.forEach(r=>m.set(r.id,r));return [...m.values()];}
function shortageLog_(id,title){const ss=SpreadsheetApp.openById(id),sh=ss.getSheetByName(title);if(!sh)return [];if(sh.getRange(1,1).getValue()!=='交易編號'||sh.getLastRow()>10000)throw Error('交易紀錄格式或範圍異常');return sh.getLastRow()<2?[]:sh.getRange(2,1,sh.getLastRow()-1,3).getValues().filter(r=>r.some(v=>v!==''&&v!==null)).map(r=>JSON.parse(r[1]));}
function shortageRead_(){const ss=SpreadsheetApp.openById(ERP.inventory),orders=shortageLog_(ERP.orders,ERP.orderLog),receipts=shortageLog_(ERP.inventory,ERP.log),events=shortageRows_(ss,SHORTAGE_TABLES.events);for(const [kind,list] of [['order',orders],['receipt',receipts]])for(const event of list)for(const a of event.draft.shortageLinks||[])events.push({targetId:a.shortageId,kind:'allocation',actor:event.draft.actor,time:event.time,request:JSON.stringify(event.draft),allocation:{...a,kind,transactionId:event.draft.id}});return {records:shortageLatest_(shortageRows_(ss,SHORTAGE_TABLES.records)),substitutions:shortageLatest_(shortageRows_(ss,SHORTAGE_TABLES.substitutions)),events,orders,receipts};}

// The initial checklist needs exact progress across all dates, but not transaction
// payloads or historical notes. Read the append-only tables once per workbook.
function shortageReadTables_(bookId,titles){
 const tables=Object.fromEntries(titles.map(title=>[title,[]]));
 if(!titles.length)return tables;
 const read=names=>{
  const ranges=names.map(title=>"'"+title.replace(/'/g,"''")+"'!A:C");
  return Sheets.Spreadsheets.Values.batchGet(bookId,{ranges,valueRenderOption:'UNFORMATTED_VALUE'});
 };
 let present=titles,response;
 try{response=read(titles);}catch(error){
  // Tabs are created on first write. Only probe for missing tabs on a range error.
  if(!/Unable to parse range|無法(?:剖析|解析)範圍/i.test(String(error?.message||error)))throw error;
  const names=new Set(SpreadsheetApp.openById(bookId).getSheets().map(sheet=>sheet.getName()));
  present=titles.filter(title=>names.has(title));
  if(present.length===titles.length)throw error;
  if(!present.length)return tables;
  response=read(present);
 }
 if(response.valueRanges?.length!==present.length)throw Error('缺藥資料未完整讀取，請重新讀取');
 present.forEach((title,index)=>{
  const values=response.valueRanges[index].values||[];
  if(values.length>10000)throw Error(title+' 超過讀取上限');
  const log=title===ERP.orderLog||title===ERP.log;
  const valid=log?values[0]?.[0]==='交易編號':values[0]?.join('|')==='事件編號|資料JSON|更新時間';
  if(!valid)throw Error(title+' 表頭不符');
  tables[title]=values.slice(1).filter(row=>row.some(v=>v!==''&&v!==null)).map(row=>JSON.parse(row[1]));
 });
 return tables;
}
function shortageSummary_(){
 const {records,substitutions,events}=SHORTAGE_TABLES;
 const tables=shortageReadTables_(ERP.inventory,[records,substitutions,events,ERP.log]);
 const latest=shortageLatest_(tables[records]);
 const progress={};
 if(latest.length){
  const orders=shortageReadTables_(ERP.orders,[ERP.orderLog])[ERP.orderLog],receipts=tables[ERP.log];
  const allocations=tables[events].filter(event=>event.allocation).map(event=>event.allocation);
  for(const [kind,transactions] of [['order',orders],['receipt',receipts]]){
   for(const {draft} of transactions){
    for(const link of draft.shortageLinks||[])allocations.push({...link,kind,transactionId:draft.id});
   }
  }
  for(const record of latest)progress[record.id]=Shortage.shortageProgress(record,allocations,orders,receipts);
 }
 return {records:latest,substitutions:shortageLatest_(tables[substitutions]),progress};
}

function shortageItem_(item){const sources=erpOrderSources_();if(!sources.some(s=>s.name===item.sheet))throw Error('廠商來源未啟用');const v=SpreadsheetApp.openById(ERP.inventory).getSheetByName(item.sheet).getDataRange().getDisplayValues().slice(2);const matches=v.filter(r=>String(r[1]).trim()===item.code);if(matches.length!==1||String(matches[0][3]).trim()!==item.name)throw Error('藥品編號或名稱已變動，請重新讀取');}
function shortageSave_(input){
 const lock=LockService.getScriptLock();if(!lock.tryLock(30000))throw Error('其他操作處理中，請重試');
 try{
 if(!input||!/^SE-[a-zA-Z0-9-]{8,80}$/.test(input.operationId||''))throw Error('操作編號無效');
 const ss=SpreadsheetApp.openById(ERP.inventory),state=shortageRead_();const oldEvent=state.events.find(e=>e.operationId===input.operationId);if(oldEvent){if(oldEvent.request!==JSON.stringify(input))throw Error('同操作編號內容不同');return {id:oldEvent.targetId,operationId:input.operationId};}
 let value,table;
 if(input.kind==='record'){value=Shortage.normalizeShortage(input.value);shortageItem_(value);table='records';if(!['closed','cancelled'].includes(value.status)&&state.records.some(r=>r.id!==value.id&&r.sheet===value.sheet&&r.code===value.code&&!['closed','cancelled'].includes(r.status)))throw Error('此藥品已有追蹤紀錄，請更新原紀錄');}
 else if(input.kind==='substitution'){value=Shortage.normalizeSubstitution(input.value);shortageItem_(value.from);shortageItem_(value.to);table='substitutions';if(state.substitutions.some(r=>r.id!==value.id&&r.from.sheet===value.from.sheet&&r.from.code===value.from.code&&r.to.sheet===value.to.sheet&&r.to.code===value.to.code))throw Error('此替代關係已存在，請更新原設定');}
 else if(input.kind==='allocation'){
 value=input.value;const record=state.records.find(r=>r.id===value.shortageId);if(!record)throw Error('缺藥紀錄不存在');if(!['order','receipt'].includes(value.kind))throw Error('關聯種類無效');if(value.sheet!==record.sheet||value.code!==record.code)throw Error('關聯品項不符');
 value=Shortage.validateAllocation(value,state.events.filter(e=>e.allocation).map(e=>e.allocation),state.orders,state.receipts);const transaction=(value.kind==='order'?state.orders:state.receipts).find(e=>e.draft.id===value.transactionId);if(transaction.draft.lines.find(l=>l.sheet===value.sheet&&l.code===value.code).name!==record.name)throw Error('交易品項名稱不符');
 if(!input.actor||String(input.actor).length>80)throw Error('經手人必填');
 }else throw Error('不支援的缺藥操作');
 if(table){const prev=state[table].find(r=>r.id===value.id);if(table==='records'&&prev&&(prev.sheet!==value.sheet||prev.code!==value.code||prev.name!==value.name))throw Error('已有紀錄不得變更藥品身分');if(value.revision!==(prev?.revision||0))throw Error('其他人已更新，請重新讀取後修改');value={...value,revision:value.revision+1,updatedAt:new Date().toISOString(),updatedBy:Session.getActiveUser().getEmail()};}
 const event={operationId:input.operationId,targetId:value.id||value.shortageId,kind:input.kind,actor:value.actor||input.actor,request:JSON.stringify(input),time:new Date().toISOString(),...(input.kind==='allocation'?{allocation:value}:{})};
 const requests=[],used=new Set(ss.getSheets().map(s=>s.getSheetId()));
 const append=(name,data)=>{let sh=ss.getSheetByName(name),id=sh?.getSheetId();if(!sh){id=904295000;while(used.has(id))id++;used.add(id);requests.push({addSheet:{properties:{sheetId:id,title:name,gridProperties:{rowCount:2,columnCount:3,frozenRowCount:1}}}});requests.push({updateCells:{start:{sheetId:id,rowIndex:0,columnIndex:0},rows:[{values:['事件編號','資料JSON','更新時間'].map(v=>({userEnteredValue:{stringValue:v}}))}],fields:'userEnteredValue'}});}requests.push({appendCells:{sheetId:id,rows:[{values:[input.operationId,JSON.stringify(data),event.time].map(v=>({userEnteredValue:{stringValue:v}}))}],fields:'userEnteredValue'}});};
 if(table)append(SHORTAGE_TABLES[table],value);append(SHORTAGE_TABLES.events,event);
 Sheets.Spreadsheets.batchUpdate({requests},ERP.inventory);return {id:event.targetId,operationId:input.operationId};
 }finally{lock.releaseLock();}
}


// Shared by the web UI and the private Apps Script projection. Rates are fractions.
function arrivalResult_({g,line}){
 const pending=status=>({status,rate:null});
 if(!g.closed&&!line.confirmed)return pending(g.review||line.review||g.legacy?'待核對':'待到貨');
 const {quantity,received}=line;
 if(!Number.isSafeInteger(quantity)||quantity<=0||!Number.isSafeInteger(received)||received<0)return pending('待核對');
 const missing=Math.max(quantity-received,0);
 return {status:received===0?'缺藥':missing?'部分缺藥':'到齊',rate:missing/quantity};
}

// Groups are ordered newest first. A newer pending order must hide any older rate.
function arrivalRows_(groups){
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
function arrivalLegacyRows_(groups){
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

// Historical records without a receipt need an explicit decision before
// they can be treated as zero received.
function arrivalLegacyDecision_(entry,mode,used=[],paper=null){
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
 const groups=new Map(),supply=new Map(),byItem=new Map(),latest=new Map(),byLine=new Map(),inputs=new Map(),history=new Map();
 manual.forEach(([sheet,code,name,quantity,received,,,date,order,,validated],i)=>{
  const key=id(order,sheet,code);
  // Duplicate rows must never apply the first (or last) amount by accident.
  inputs.set(key,inputs.has(key)?null:{name,quantity,received,validated,date,row:i+3});
 });
 for(const e of events){
  if(e.kind==='quantities'){
   // E and M are live spreadsheet cells, not permanent allocation decisions.
   for(const x of e.items)if(x.target==='history')history.set(id(x.key,x.code),x);
  }else if(e.kind==='legacy'){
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
     const inputKey=id(g.id,g.sheet,line.code),match=inputs.get(inputKey);
     const savedAmount=history.get(id(g.key,line.code));
     if(!inputs.has(inputKey)&&savedAmount&&savedAmount.value!==null){
      if(savedAmount.name!==line.name||savedAmount.quantity!==line.quantity||savedAmount.date!==g.date||
         !arrivalMValid_(savedAmount.value)){line.review=true;continue;}
      line.received=savedAmount.value;line.confirmed=true;line.historyConfirmed=true;
      continue;
     }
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
// M is a cumulative observation, not a second inventory transaction. H:I on
// the hidden index are live. P:V preserve M when the current order changes.
// J:O contain unrelated historical data and are never touched here.
const ARRIVAL_M_HEADERS=['M 欄有效實收','M 欄到貨批次','M 分頁與編號','M 藥品名稱','M 原訂單','M 原值','M 後續訂單','M 切換時間','M 原單同批已到'];
const ARRIVAL_M_NOTE='新訂單的累計實收瓶數。訂 10 瓶先收 7 填 7，補齊改成 10。未收到填 0，清空回到網站進貨結果。與網站同時有數量時取較大值，不相加。只更新缺藥狀態和缺藥率，不會增加庫存。';
function arrivalMBatch_(id,sheet){return id+'|'+sheet.replace(/(?:單方|複方|OTC)$/,'');}
function arrivalMSlot_(key,name,id){return JSON.stringify([key,name,id]);}
function arrivalMValid_(n){return Number.isSafeInteger(n)&&n>=0&&n<Math.pow(2,53);}
function arrivalMValidation_(sheetId){
 return {setDataValidation:{range:{sheetId,startRowIndex:2,startColumnIndex:12,endColumnIndex:13},
  rule:{condition:{type:'CUSTOM_FORMULA',values:[{userEnteredValue:'=OR(ISBLANK(M3),IFERROR(AND(ISNUMBER(M3),NOT(ISFORMULA(M3)),NOT(ISDATE(M3)),M3>=0,M3=INT(M3),M3<2^53),FALSE))'}]},
   strict:true,inputMessage:'請填這張訂單的累計實收整瓶數。未收到填 0，清空回到網站進貨結果。'}}};
}
function arrivalMRead_(orders){
 if(!orders.some(e=>e.draft.action==='訂貨'&&Date.parse(e.time)>=Date.parse(ARRIVAL_AUTO_FROM)))return null;
 const tab=SpreadsheetApp.openById(ERP.inventory).getSheetByName(ARRIVAL_INDEX);
 if(!tab||tab.getMaxColumns()<22)return null;
 const [head,...rows]=tab.getRange(1,1,tab.getLastRow(),22).getValues();
 if(head.slice(7,9).concat(head.slice(15,22)).join('|')!==ARRIVAL_M_HEADERS.join('|'))throw Error('缺藥比對 M 欄標題有異動');
 const active=new Map(),saved=new Map(),positive=new Set();
 let next=1,indexEnd=1;
 rows.forEach((r,i)=>{
  if(r[0])indexEnd=i+2;
  if(r[8]){
   const [key,name,,,,,id,value,batch]=r;
   if(!key||!name||!id||active.has(key)||batch!==arrivalMBatch_(id,key.split('|')[0]))throw Error('缺藥比對 M 欄訂單識別有異動');
   active.set(key,{key,name,id,value,batch,row:i+2});
   if(arrivalMValid_(value)&&value>0)positive.add(batch);
  }
  if(r[15]){
   const [key,name,id,value,,,sibling]=r.slice(15);
   if(!name||(value!==''&&!arrivalMValid_(value)))throw Error('M 欄存檔數量有異動');
   saved.set(arrivalMSlot_(key,name,id),{value,sibling:sibling===true});
   next=i+2;
  }
 });
 return {active,saved,positive,next,indexEnd};
}
// Link each visible item only to the order used by K/L. Historical orders
// keep their saved M, including explicit zero, even when new receipts arrive.
function arrivalMPlan_(groups,state){
 if(!state)return null;
 const targets=new Map(),seen=new Set(),archived=new Set(),values=new Map();
 for(const g of groups)for(const line of g.lines){
  const key=g.sheet+'|'+line.code,first=!seen.has(key);
  seen.add(key);
  if(!g.autoOrder||g.closed)continue;
  const batch=arrivalMBatch_(g.id,g.sheet),slot=arrivalMSlot_(key,line.name,g.id);
  const active=state.active.get(key);
  const current=active?.id===g.id&&active.name===line.name;
  const source=current?{value:active.value,sibling:state.positive.has(batch)}:state.saved.get(slot)||{value:''};
  values.set(slot,{...source,first});
  if(first)targets.set(key,{key,id:g.id,name:line.name,batch,review:!!(g.review||line.review)});
  else if(!g.review&&!line.review&&arrivalMValid_(source.value)&&source.value>0)archived.add(batch);
 }
 return {targets,values,archived};
}
function arrivalMApply_(groups,state){
 const plan=arrivalMPlan_(groups,state);
 if(!plan)return groups;
 const {values,archived}=plan,batches=new Set(archived);
 for(const t of plan.targets.values()){
  const {value}=values.get(arrivalMSlot_(t.key,t.name,t.id));
  if(!t.review&&arrivalMValid_(value)&&value>0)batches.add(t.batch);
 }
 return groups.map(g=>{
  if(!g.autoOrder||g.closed||g.review)return g;
  const batch=arrivalMBatch_(g.id,g.sheet),hasDelivery=batches.has(batch);
  const lines=g.lines.map(l=>{
   if(l.review)return l;
   const slot=arrivalMSlot_(g.sheet+'|'+l.code,l.name,g.id);
   const {value,sibling,first}=values.get(slot);
   if(value!==''&&!arrivalMValid_(value))return {...l,confirmed:false,review:true,columnInvalid:true};
   if(value!=='')return {...l,columnReceived:value,postedReceived:l.received,received:Math.max(l.received,value),confirmed:true,automatic:true};
   if(!l.confirmed&&(first?hasDelivery:sibling))return {...l,confirmed:true,automatic:true,columnSibling:true};
   return l;
  });
  return {...g,lines,...(hasDelivery?{autoReceived:true}:{})};
 });
}
// The order identity and M archive are changed in the SAME batch as the
// index, so retrying a sync never clears a value typed for an existing order.
function arrivalMSwitch_(ss,tab,state,plan){
 const changes=[],tabs=new Map(),now=new Date().toISOString();
 for(const key of new Set([...state.active.keys(),...plan.targets.keys()])){
  const prior=state.active.get(key),target=plan.targets.get(key);
  if(prior&&target&&prior.id===target.id&&prior.name===target.name)continue;
  const [sheet,code]=key.split('|'),name=(target||prior).name;
  if(!tabs.has(sheet)){
   const sh=ss.getSheetByName(sheet),last=sh?.getLastRow()||0;
   if(!sh||last<3||String(sh.getRange(2,13).getDisplayValue()).trim()!=='入貨量')throw Error('請核對「'+sheet+'」的 M 欄');
   const rows=sh.getRange(3,2,last-2,3).getDisplayValues();
   const col=sh.getRange(3,13,last-2,1);
   tabs.set(sheet,{sheetId:sh.getSheetId(),rows,amounts:col.getValues(),formulas:col.getFormulas()});
  }
  const {sheetId,rows,amounts,formulas}=tabs.get(sheet);
  const matches=rows.map((r,i)=>String(r[0]).trim()===code?i:-1).filter(i=>i>=0);
  const pos=matches[0];
  if(matches.length!==1||String(rows[pos][2]).trim()!==name||prior&&prior.name!==name)throw Error('M 欄編號或藥名不符，請檢查 '+key);
  if(formulas[pos][0]||amounts[pos][0]!==''&&!arrivalMValid_(amounts[pos][0]))throw Error('請先核對 '+sheet+' 的 M'+(pos+3));
  const oldId=prior?.id||'',id=target?.id||'';
  const restore=state.saved.get(arrivalMSlot_(key,name,id))?.value??'';
  const from={sheetId,startRowIndex:pos+2,endRowIndex:pos+3,startColumnIndex:12,endColumnIndex:13};
  const archived=[key,name,oldId,'',id,now].map(v=>v===''?{}:{userEnteredValue:{stringValue:v}});
  archived.push({userEnteredValue:{boolValue:!!prior&&state.positive.has(prior.batch)}});
  changes.push({from,archived,restore});
 }
 if(!changes.length)return [];
 const sheetId=tab.getSheetId();
 const requests=[{updateCells:{start:{sheetId,rowIndex:state.next,columnIndex:15},rows:changes.map(c=>({values:c.archived})),fields:'userEnteredValue'}}];
 changes.forEach(({from,restore},i)=>{
  // Copy the current source value rather than a stale snapshot from a read.
  const row=state.next+i;
  requests.push({copyPaste:{source:from,destination:{sheetId,startRowIndex:row,endRowIndex:row+1,startColumnIndex:18,endColumnIndex:19},pasteType:'PASTE_VALUES'}});
  requests.push({repeatCell:{range:from,cell:restore===''?{}:{userEnteredValue:{numberValue:restore}},fields:'userEnteredValue'}});
 });
 return requests;
}
function arrivalMCells_(row,target,received,archived){
 const sheet="'"+target.key.split('|')[0].replace(/'/g,"''")+"'!";
 const codes=sheet+'$B$3:$B',names=sheet+'$D$3:$D',m=sheet+'$M$3:$M';
 const cell='INDEX('+m+',pos)',code='MID(A'+row+',FIND("|",A'+row+')+1,LEN(A'+row+'))';
 const live='=IFERROR(LET(itemcode,'+code+',pos,XMATCH(itemcode,ARRAYFORMULA(TRIM('+codes+')),0),amt,'+cell+',IF(OR(COUNTIF('+codes+',itemcode)<>1,NOT(EXACT(TRIM(INDEX('+names+',pos)),B'+row+'))),"核對",IF(ISBLANK('+cell+'),"",IF(AND(ISNUMBER(amt),NOT(ISFORMULA('+cell+')),NOT(ISDATE('+cell+')),amt>=0,amt=INT(amt),amt<2^53),amt,"核對")))),"核對")';
 const actual='H'+row,got='D'+row;
 const fallback=received!==''?String(received):archived?'0':'IF(COUNTIFS($I$2:$I,I'+row+',$H$2:$H,">0")>0,0,"")';
 const result=target.review?'=""':'=IFERROR(IF(ISNUMBER('+actual+'),MAX('+(received||0)+','+actual+'),IF('+actual+'="",'+fallback+',"")),"")';
 const status='=IFERROR(IF(ISNUMBER('+got+'),IF('+got+'=0,"缺藥",IF('+got+'<C'+row+',"部分缺藥","到齊")),IF('+actual+'="","待到貨","待核對")),"待核對")';
 const f=formulaValue=>({userEnteredValue:{formulaValue}});
 return [f(result),f(status),f(target.review?'="核對"':live),{userEnteredValue:{stringValue:target.batch}}];
}
// The overview edits the same cumulative quantities as the spreadsheet. Only
// the current order may own E or M. Older, unseeded pre-migration orders have
// no cell: their value lives on the exact order line in the arrival journal.
function arrivalQuantityAccess_(groups,base,manual,column){
 const seeded=new Set(manual.rows.map(r=>JSON.stringify([r[8],r[0],r[1]])));
 const seen=new Set(),plan=arrivalMPlan_(base,column),positive=new Map();
 for(const t of plan?.targets.values()||[]){
  const {value}=plan.values.get(arrivalMSlot_(t.key,t.name,t.id));
  if(!t.review&&arrivalMValid_(value)&&value>0)positive.set(t.batch,(positive.get(t.batch)||0)+1);
 }
 groups.forEach((g,gi)=>g.lines.forEach((l,li)=>{
  const key=g.sheet+'|'+l.code,first=!seen.has(key);
  seen.add(key);
  if(g.review||l.review||l.decisionId||!Number.isSafeInteger(l.quantity)||l.quantity<=0)return;
  if(g.byItem){
   if(first&&l.sheetRow){
    const r=manual.rows[l.sheetRow-3];
    if(Number.isSafeInteger(r[9])&&r[9]>1&&(r[4]===''||l.sheetConfirmed)&&!String(r[5]).startsWith('網頁')){
     l.edit={target:'E',value:l.sheetConfirmed?l.received:null};
    }
   }else if(!first&&!seeded.has(JSON.stringify([g.id,g.sheet,l.code]))){
    l.edit={target:'history',value:l.historyConfirmed?l.received:null};
   }
   return;
  }
  if(!first||!g.autoOrder||g.closed||!plan)return;
  const active=column.active.get(key);
  if(!active||active.id!==g.id||active.name!==l.name)return;
  // Compute what would still be confirmed if THIS M cell were cleared.
  const posted=base[gi].lines[li],batch=active.batch;
  const sibling=plan.archived.has(batch)||(positive.get(batch)||0)>(active.value>0?1:0);
  l.edit={target:'M',value:active.value===''?null:active.value,
   fallback:posted.confirmed?posted.received:sibling?0:null};
 }));
}

function arrivalQuantityCell_(ss,g,l,column){
 const key=g.sheet+'|'+l.code,old=l.edit.value??'';
 if(l.edit.target==='E'){
  const sh=ss.getSheetByName(ARRIVAL_MANUAL),r=l.sheetRow;
  const range=sh.getRange(r,1,1,11),row=range.getValues()[0],formulas=range.getFormulas()[0];
  const pos=row[9];
  if(row[0]!==g.sheet||row[1]!==l.code||row[2]!==l.name||row[3]!==l.quantity||
     row[4]!==old||row[7]!==g.date||row[8]!==g.id||!Number.isSafeInteger(pos)||pos<2||
     formulas[4]||!formulas[9]||!formulas[10]||row[10]!==old||String(row[5]).startsWith('網頁')){
   throw Error('舊單實收已變更，請重新核對');
  }
  const link=ss.getSheetByName(ARRIVAL_INDEX).getRange(pos,1,1,7);
  const [k,name,n,,,date,id]=link.getValues()[0],f=link.getFormulas()[0];
  if(k!==key||name!==l.name||n!==l.quantity||date!==g.date||id!==g.id||
    !f[3].includes(ARRIVAL_MANUAL)||!f[4])throw Error('舊單實收的訂單連結已變更，請先更新缺藥率');
  return {sheetId:sh.getSheetId(),rowIndex:r-1,columnIndex:4};
 }
 const active=column.active.get(key);
 const link=ss.getSheetByName(ARRIVAL_INDEX).getRange(active.row,1,1,9);
 const [k,name,n,,,date,id,amount,batch]=link.getValues()[0],f=link.getFormulas()[0];
 if(k!==key||name!==l.name||n!==l.quantity||date!==g.date||id!==g.id||amount!==old||
    batch!==active.batch||!f[3]||!f[4]||!f[7].includes('$M$3:$M')||!f[7].includes(g.sheet.replace(/'/g,"''")+"'!")){
  throw Error('M 欄的訂單連結已變更，請先更新缺藥率');
 }
 const sh=ss.getSheetByName(g.sheet),last=sh?.getLastRow()||0;
 if(last<3||String(sh.getRange(2,13).getDisplayValue()).trim()!=='入貨量')throw Error('請核對廠商分頁的 M 欄');
 const rows=sh.getRange(3,2,last-2,3).getDisplayValues();
 const matches=rows.map((r,i)=>String(r[0]).trim()===l.code?i:-1).filter(i=>i>=0);
 const i=matches[0];
 if(matches.length!==1||String(rows[i][2]).trim()!==l.name)throw Error('編號重複或藥名不符，無法更新 M 欄');
 const cell=sh.getRange(i+3,13);
 if(cell.getFormula()||cell.getValues()[0][0]!==old)throw Error('M 欄已變更或含有公式，請重新核對');
 return {sheetId:sh.getSheetId(),rowIndex:i+2,columnIndex:12};
}

// Never accept row numbers, tab names or ranges from a client. Validate every
// line under the same lock before issuing a single atomic Sheets request.
function arrivalQuantityPlan_(ss,state,items){
 if(!Array.isArray(items)||!items.length||items.length>10)throw Error('每次請儲存 1 至 10 筆到貨量');
 const first=state.groups.find(g=>g.key===items[0]?.key);
 const product=first?.lines.find(l=>l.code===items[0].code);
 if(!product)throw Error('訂單品項已變更');
 const available=new Map(),requests=[];
 for(const g of state.groups){
  if(g.sheet!==first.sheet)continue;
  const l=g.lines.find(x=>x.code===product.code&&x.name===product.name);
  if(l)available.set(g.key,{g,l});
  if(available.size===10)break;
 }
 const journal=items.map(item=>{
  const {key,code,target}=item||{};
  const value=item?.value==='clear'?null:item?.value;
  const match=available.get(key);
  if(!match||code!==product.code||!match.l.edit||target!==match.l.edit.target||
     Object.keys(item).sort().join('|')!=='code|key|target|value')throw Error('請重新核對訂單和實收欄位');
  available.delete(key);
  const {g,l}=match;
  if(value!==null&&(!arrivalMValid_(value)||value>=1e15))throw Error('到貨量請填 0 或正整數，最多 15 位');
  if(value===l.edit.value)throw Error('這筆到貨量沒有變更');
  if(target!=='history'){
   const start=arrivalQuantityCell_(ss,g,l,state.column);
   const cell=value===null?{}:{userEnteredValue:{numberValue:value}};
   requests.push({updateCells:{start,rows:[{values:[cell]}],fields:'userEnteredValue'}});
  }
  return {key,code,target,value,name:l.name,quantity:l.quantity,date:g.date,previous:l.edit.value};
 });
 return {journal,requests};
}

function arrivalSameQuantities_(a,b){
 return Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((x,i)=>
  x.key===b[i]?.key&&x.code===b[i].code&&x.target===b[i].target&&x.value===(b[i].value==='clear'?null:b[i].value));
}

function arrivalState_(){
 const t=shortageReadTables_(ERP.inventory,[ERP.log,ARRIVAL_LOG]);
 const orders=shortageReadTables_(ERP.orders,[ERP.orderLog])[ERP.orderLog];
 const manual=arrivalManualRead_(),events=t[ARRIVAL_LOG],base=arrivalGroups_(orders,t[ERP.log],events,manual.rows);
 const column=arrivalMRead_(orders),groups=arrivalMApply_(base,column);
 arrivalQuantityAccess_(groups,base,manual,column);
 const revision=Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,JSON.stringify(groups),Utilities.Charset.UTF_8));
 return {groups,revision,events,orders,receipts:t[ERP.log],manual,base,column};
}
function arrivalPublic_({groups,revision,manual}){
 return manual.url?{groups,revision,manualUrl:manual.url}:{groups,revision};
}
function arrivalRead_(){return arrivalPublic_(arrivalState_());}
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
   if(prior.key!==key||prior.kind!==kind||JSON.stringify(prior.used)!==JSON.stringify(used)||
      !(kind==='quantities'?arrivalSameQuantities_:arrivalSameItems_)(prior.items,items))throw Error('結單編號衝突');
   return {operationId};
  }
  if(revision!==state.revision)throw Error(kind==='quantities'?'到貨資料已有更新，本次未寫入':'交易已有更新，請重新核對後再結單');
  let payload,quantityPlan;
  if(kind==='quantities'){
   if(key!==undefined||used!==undefined)throw Error('到貨量格式錯誤');
   quantityPlan=arrivalQuantityPlan_(SpreadsheetApp.openById(ERP.inventory),state,items);
   payload={kind,items:quantityPlan.journal};
  }else if(kind==='legacy'){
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
  if(quantityPlan){
   // Current K/L already follow E and M via formulas. Older observations must
   // not rewrite the latest order or switch any other supplier's M column.
   requests.push(...quantityPlan.requests);
  }else{
   const after=arrivalGroups_(state.orders,state.receipts,[...state.events,JSON.parse(data)],state.manual.rows);
   requests.push(...arrivalProjection_(ss,after,state.column));
  }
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
function arrivalProjection_(ss,groups,column=null){
 const tab=ss.getSheetByName(ARRIVAL_INDEX);
 if(!tab||tab.getRange(1,1,1,7).getDisplayValues()[0].join('|')!==ARRIVAL_HEADERS.join('|'))throw Error('缺藥比對表頭異常，請先核對');
 const sheetId=tab.getSheetId(),rows=arrivalRows_(groups),max=tab.getMaxRows(),last=column?.indexEnd??tab.getLastRow();
 const plan=arrivalMPlan_(groups,column);
 const switches=plan?arrivalMSwitch_(ss,tab,column,plan):[];
 const requests=[];
 const required=Math.max(rows.length+1,switches.length?column.next+switches[0].updateCells.rows.length:0);
 if(required>max)requests.push({appendDimension:{sheetId,dimension:'ROWS',length:required-max}});
 requests.push(...switches);
 const range=(startRowIndex,endRowIndex)=>({sheetId,startColumnIndex:0,endColumnIndex:plan?9:7,startRowIndex,endRowIndex});
 const cell=v=>v===''?{}:{userEnteredValue:typeof v==='number'?{numberValue:v}:{stringValue:v}};
 const linked=new Set(arrivalLegacyRows_(groups).filter(r=>r.line.sheetRow).map(r=>r.g.sheet+'|'+r.line.code));
 const data=rows.map((r,i)=>{
  const values=r.map(cell);
  if(linked.has(r[0]))values.splice(3,2,...arrivalManualCells_(i+2));
  const target=plan?.targets.get(r[0]);
  if(target){
   const [qty,status,live,batch]=arrivalMCells_(i+2,target,r[3],plan.archived.has(target.batch));
   values.splice(3,2,qty,status);values.push(live,batch);
  }else if(plan)values.push({},{});
  return {values};
 });
 if(rows.length)requests.push({updateCells:{range:range(1,rows.length+1),rows:data,fields:'userEnteredValue'}});
 if(last>rows.length+1)requests.push({repeatCell:{range:range(rows.length+1,last),cell:{},fields:'userEnteredValue'}});
 return requests;
}
function arrivalRebuildLocked_(){
 const state=arrivalState_();
 const requests=arrivalProjection_(SpreadsheetApp.openById(ERP.inventory),state.base,state.column);
 if(requests.length)Sheets.Spreadsheets.batchUpdate({requests},ERP.inventory);
 return arrivalPublic_(state);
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
  note:i?'缺少瓶數 ÷ 訂購瓶數。待到貨、待核對或無訂單留白。':'依最新有效訂單。網站入帳或填寫 M 欄後自動更新，同單同廠已開始到貨時，未送的品項顯示缺藥。歷史待核對項目請填「舊單實收」E 欄。'}));
 values.push({userEnteredValue:{stringValue:'入貨量'},note:ARRIVAL_M_NOTE});
 return [{updateCells:{start:{sheetId,rowIndex:1,columnIndex:10},rows:[{values}],fields:'userEnteredValue,note'}},
  {repeatCell:{range:{sheetId,startRowIndex:2,startColumnIndex:11,endColumnIndex:12},cell:{userEnteredFormat:{numberFormat:{"type":"PERCENT","pattern":"[=1]0%;[=0]0%;0.0%"}}},fields:'userEnteredFormat.numberFormat'}},
  arrivalMValidation_(sheetId)];
}
