// Shares the existing loss deployment, authentication, and ScriptLock.
const ERP={inventory:LOSS3.inventory,orders:'1YcO7XRhN4T8wrL6wn-jD45lqif--rYQF4HCuBE-Nju8',log:'藥庫_同步紀錄',logId:904291001,orderLog:'藥庫_訂貨紀錄',orderLogId:904291002};
function erpEnteredCell_(value,formula='',timeZone){
 if(formula)return {formulaValue:formula};
 if(value instanceof Date){
  const wallTime=Utilities.formatDate(value,timeZone(),"yyyy-MM-dd'T'HH:mm:ss.SSS'Z'");
  value=(Date.parse(wallTime)-Date.UTC(1899,11,30))/86400000;
 }
 if(value===''||value==null)return {};
 if(typeof value==='number')return {numberValue:value};
 if(typeof value==='boolean')return {boolValue:value};
 return {stringValue:String(value)};
}
function erpRestoreCell_(id,row,col,value){
 return {updateCells:{start:{sheetId:id,rowIndex:row,columnIndex:col},rows:[{values:[Object.keys(value).length?{userEnteredValue:value}:{}]}],fields:'userEnteredValue'}};
}
function erpRead_(input,full=false){
 loss3Actor_();const draft=CloudTransaction.cloudDraft(input);
 let sources;
 if(['建檔','訂貨','取消訂貨'].includes(draft.action)||draft.lines.some(l=>l.create)){sources=erpOrderSources_();const allowed=sources.map(s=>s.name);if(draft.lines.some(l=>!l.manual&&!allowed.includes(l.sheet)&&draft.action!=='建檔'))throw Error('廠商來源未啟用或欄位格式不符');if(draft.action==='建檔')for(const l of draft.lines)if(!allowed.includes(l.sheet)){const inv=SpreadsheetApp.openById(ERP.inventory);if(inv.getSheetByName(l.sheet))throw Error('廠商來源未啟用或欄位格式不符');erpNewSupplierName_(l.sheet);}}
 if(draft.date>Utilities.formatDate(new Date(),'Asia/Taipei','yyyy-MM-dd'))throw Error('不可登錄未來日期');
 const order=['訂貨','取消訂貨'].includes(draft.action),bookId=order?ERP.orders:ERP.inventory,title=order?ERP.orderLog:ERP.log;
 const quick=!full&&erpQuickCapture_(draft,title,sources);
 const ss=quick?null:SpreadsheetApp.openById(bookId),log=ss?.getSheetByName(title);
 if(log&&log.getRange(1,1).getValue()!=='交易編號')throw Error('紀錄表頭異常');
 const events=quick?quick.events:log&&log.getLastRow()>1?log.getRange(2,2,log.getLastRow()-1,1).getValues().map(r=>JSON.parse(r[0])):[];
 const inv=quick?null:SpreadsheetApp.openById(ERP.inventory),tabs={},rows=[];
 const lastLoss=new Map();
 if(draft.action==='沖銷'){
  const loss=LOSS3.log&&inv?.getSheetByName(LOSS3.log);
  const updates=quick?quick.corrections:loss&&loss.getLastRow()>1?loss.getRange(2,4,loss.getLastRow()-1,11).getValues():[];
  for(const r of updates){
   const key=JSON.stringify(r.slice(0,3)),time=r[10] instanceof Date?r[10].toISOString():String(r[10]||'');
   if(time>(lastLoss.get(key)||''))lastLoss.set(key,time);
  }
 }
 for(const name of [...new Set(draft.lines.map(l=>l.sheet))]){
  const tab=quick?.tabs?.get(name),sh=inv?.getSheetByName(name);
  if(!tab&&!sh){
   if(draft.lines.filter(l=>l.sheet===name).every(l=>l.manual))continue;
   if(draft.action!=='建檔')throw Error('缺少庫存分頁');
   const supplier=erpNewSupplierName_(name),used=new Set(inv.getSheets().map(s=>s.getSheetId()).concat(Object.values(tabs).map(t=>t.sh.getSheetId()),[ERP.logId]));let id=100;while(used.has(id))id++;
   tabs[name]={isNew:true,supplier,sh:{getSheetId:()=>id,getMaxRows:()=>2},v:[],f:[]};continue;
  }
  const v=tab?.v||sh.getDataRange().getValues(),f=tab?.f||sh.getDataRange().getFormulas();
  if(v[0][1]!=='編號'||v[0][3]!=='藥品名稱'||v[1][6]!=='未拆封')throw Error('庫存欄位異常');
  if(draft.version===2&&v[0][4]!=='價格')throw Error('E欄價格表頭異常，尚未入帳');
  tabs[name]={sh,v,f};for(let r=2;r<v.length;r++)if(v[r][1]||v[r][3]){
   const code=String(v[r][1]).trim(),drug=String(v[r][3]).trim();
   rows.push({sheet:name,code,name:drug,stock:v[r][6],formula:f[r][6],price:v[r][4],priceFormula:f[r][4],row:r,sheetId:tab?.id??sh.getSheetId(),
    ...(['進貨','沖銷'].includes(draft.action)?{updateDate:erpEnteredCell_(v[r][5],f[r][5],()=>inv.getSpreadsheetTimeZone()),lastLossAt:lastLoss.get(JSON.stringify([name,code,drug]))}:{} )});
  }
 }
 if(draft.shortageLinks?.length&&!events.some(e=>e.draft.id===draft.id)){const state=shortageRead_(),allocations=state.events.filter(e=>e.allocation).map(e=>e.allocation);for(const a of draft.shortageLinks){const r=state.records.find(r=>r.id===a.shortageId),line=draft.lines.find(l=>l.sheet===a.sheet&&l.code===a.code);if(!r||r.sheet!==a.sheet||r.code!==a.code||r.name!==line.name||['closed','cancelled','deferred'].includes(r.status))throw Error('缺藥追蹤紀錄已變動，請重新確認');const progress=Shortage.shortageProgress(r,allocations,state.orders,state.receipts);if(a.quantity>(draft.action==='訂貨'?progress.toOrder:progress.outstanding))throw Error('關聯數量超過待補或待到貨數量，請回缺藥管理重新核對');}}

 const plan=CloudTransaction.cloudPlan(draft,rows,events);
 const weekly=erpWeeklyRead_(draft,ss,tabs,events,plan,quick?.weekly);
 const logId=quick?.logId??log?.getSheetId();
 return {draft,ss,bookId,title,log,logId,events,tabs,plan,weekly,token:loss3Hash_({draft,plan,rows,weekly})};
}
function erpPreview(input){const s=erpRead_(input);return {token:s.token,...s.plan};}
function erpCommit(input,token,reportConflict=false){
 const lock=LockService.getScriptLock();if(!lock.tryLock(30000))throw Error('其他交易處理中，請重新預覽');
 try{
  const s=erpRead_(input);if(s.plan.duplicate){const registration=erpFinishRegistration_(s.draft),time=s.events?.find(e=>e.draft.id===s.draft.id)?.time;return {...(typeof arrivalAfterCommit_==='function'?arrivalAfterCommit_(s.draft.action):{}),registration,message:'此交易已入帳，沒有重複寫入。'+(s.draft.action==='建檔'?'對應分頁已完成並讀回核對。':''),id:s.draft.id,displayId:CloudTransaction.transactionLabel(s.draft,time),lines:s.plan.lines,time};}
  if(!token||token!==s.token){
   // Only this branch can promise no write. Duplicate IDs were handled above under the same lock.
   if(token&&reportConflict===true)return {id:s.draft.id,rejected:'CLOUD_PREVIEW_CHANGED',written:false};
   throw Error('雲端資料已變動，請重新預覽');
  }
  erpRegistrationSheets_(s.draft,true);
  const requests=[],id=s.logId??s.log?.getSheetId()??(['訂貨','取消訂貨'].includes(s.draft.action)?ERP.orderLogId:ERP.logId);
  if(s.logId==null&&!s.log){requests.push({addSheet:{properties:{sheetId:id,title:s.title,gridProperties:{rowCount:1000,columnCount:9,frozenRowCount:1}}}});['交易編號','交易JSON','日期','操作','經手人','備註',s.draft.action==='訂貨'||s.draft.action==='取消訂貨'?'品項摘要':'執行說明','狀態','時間'].forEach((v,c)=>requests.push(loss3Cell_(id,0,c,v)));requests.push({repeatCell:{range:{sheetId:id,startRowIndex:0,endRowIndex:1},cell:{userEnteredFormat:{backgroundColor:{red:0.13,green:0.24,blue:0.34},textFormat:{bold:true,foregroundColor:{red:1,green:1,blue:1}}}},fields:'userEnteredFormat'}});}
  const guard='erp_'+loss3Hash_(s.draft.id);requests.push({addNamedRange:{namedRange:{namedRangeId:guard,name:guard,range:{sheetId:id,startRowIndex:0,endRowIndex:1,startColumnIndex:0,endColumnIndex:1}}}});
  const nextRows={};
  for(const [name,t] of Object.entries(s.tabs))if(t.isNew){
   // Sheets validates frozen rows immediately, before later requests in this batch.
   const sheetId=t.sh.getSheetId(),rowCount=t.sh.getMaxRows()+s.plan.lines.filter(l=>l.sheet===name).length;
   requests.push({addSheet:{properties:{sheetId,title:name,gridProperties:{rowCount,columnCount:26,frozenRowCount:2}}}});
   const headers=[['','編號','點藥','藥品名稱','價格','備貨量','備貨量','','','','有叫藥','','到貨'],['','編號','時間','','','時間','未拆封','','','','缺藥','缺藥率']];
   headers.forEach((r,i)=>r.forEach((v,j)=>requests.push(loss3Cell_(sheetId,i,j,v))));
   if(typeof arrivalNewSheet_==='function')requests.push(...arrivalNewSheet_(sheetId,name));
   const registry=s.ss.getSheetByName('廠商設定');if(registry)requests.push({appendCells:{sheetId:registry.getSheetId(),rows:[{values:[{userEnteredValue:{boolValue:true}},{userEnteredValue:{stringValue:t.supplier.brand}},{userEnteredValue:{stringValue:t.supplier.category}},{userEnteredValue:{numberValue:sheetId}},{userEnteredValue:{numberValue:registry.getLastRow()+sheetId}}]}],fields:'userEnteredValue'}});
  }

  for(const l of s.plan.lines){
   if(['訂貨','取消訂貨'].includes(s.draft.action))continue;
   const t=s.tabs[l.sheet];
   if(s.draft.action==='建檔'||(s.draft.action==='進貨'&&l.create)){
    // Append beyond every existing value/formula; never overwrite a formatted/spilled row.
    const row=nextRows[l.sheet]===undefined?t.sh.getMaxRows():nextRows[l.sheet];nextRows[l.sheet]=row+1;l.row=row;l.sheetId=t.sh.getSheetId();
    if(!t.isNew)requests.push({appendDimension:{sheetId:l.sheetId,dimension:'ROWS',length:1}});
    requests.push(loss3Cell_(l.sheetId,row,1,l.code),loss3Cell_(l.sheetId,row,3,l.name));
   }
   requests.push(loss3Cell_(l.sheetId,l.row,6,l.after));
   if(s.draft.action==='沖銷'){
    if(l.updateDateAfter!==undefined)requests.push(erpRestoreCell_(l.sheetId,l.row,5,l.updateDateAfter));
    if(l.priceAfter!==undefined)requests.push(erpRestoreCell_(l.sheetId,l.row,4,erpEnteredCell_(l.priceAfter)));
   }else requests.push(loss3Cell_(l.sheetId,l.row,5,s.draft.date.replaceAll('-','/')));
   if(s.draft.action==='進貨'&&l.unitPriceCents!==undefined)requests.push(loss3Cell_(l.sheetId,l.row,4,l.unitPriceCents/100));
  }
  if(s.draft.action==='取消訂貨'){const originalRow=s.events.findIndex(e=>e.draft.id===s.draft.reverses)+1;requests.push(loss3Cell_(id,originalRow,7,'已取消・未發送'));}
  requests.push(...(s.weekly?.requests||[]));
  const event={draft:s.draft,lines:s.plan.lines,weekly:s.weekly?.changes||[],time:new Date().toISOString()};
  const priced=['進貨','沖銷','訂貨','取消訂貨'].includes(s.draft.action),missing=s.draft.lines.filter(l=>l.unitPriceCents===undefined).length,total=s.draft.lines.reduce((n,l)=>n+(l.unitPriceCents||0)*l.quantity,0);
  const summary=s.draft.lines.map(l=>l.sheet+' '+l.code+' '+l.name+' '+l.quantity+'瓶'+(priced?(l.unitPriceCents===undefined?'（單價未提供）':' × NT$'+(l.unitPriceCents/100).toFixed(2)+' = NT$'+(l.unitPriceCents*l.quantity/100).toFixed(2)):'')).join('；')+(priced?'；'+(missing?'已填單價小計':['訂貨','取消訂貨'].includes(s.draft.action)?'訂貨金額合計':'進貨金額合計')+' NT$'+(total/100).toFixed(2)+(missing?'（'+missing+'項未提供單價）':''):'');
  const values=[s.draft.id,JSON.stringify(event),s.draft.date,s.draft.action,s.draft.actor,s.draft.note,s.draft.action==='進貨'?CloudTransaction.receiptExplanation(event).text:summary,s.draft.action==='訂貨'?'待發送・未入庫':s.draft.action==='取消訂貨'?'已取消・未發送':'已入帳',event.time];
  requests.push({appendCells:{sheetId:id,rows:[{values:values.map(v=>({userEnteredValue:{stringValue:v}}))}],fields:'userEnteredValue'}});
  Sheets.Spreadsheets.batchUpdate({requests},s.bookId??s.ss.getId());
  if(s.ss||!erpQuickCheck_(s,values)){
   SpreadsheetApp.flush();
   const check=erpRead_(s.draft,true);if(!check.plan.duplicate)throw Error('寫入結果待核對，請用同一交易編號重新預覽');
   for(const l of s.plan.lines)if(s.draft.action==='建檔'){const v=check.tabs[l.sheet].v[l.row];if(!v||String(v[1]).trim()!==l.code||String(v[3]).trim()!==l.name||v[6]!==l.after)throw Error('建帳後品項或庫存讀回不一致，請用同一交易編號核對，勿另建交易');}
   for(const l of s.plan.lines)if(['進貨','沖銷'].includes(s.draft.action)){
    const tab=check.tabs[l.sheet],v=tab?.v?.[l.row];
    const expectedPrice=s.draft.action==='進貨'&&l.unitPriceCents!==undefined?l.unitPriceCents/100:l.priceAfter;
    if(!v||String(v[1]).trim()!==l.code||String(v[3]).trim()!==l.name||v[6]!==l.after||
       (expectedPrice!==undefined&&v[4]!==expectedPrice)||
       (l.updateDateAfter!==undefined&&JSON.stringify(erpEnteredCell_(v[5],tab.f?.[l.row]?.[5],()=>check.ss.getSpreadsheetTimeZone()))!==JSON.stringify(l.updateDateAfter)))throw Error('入帳後價格、更新日期或庫存讀回不一致，請用同一交易編號核對，勿另建交易');
   }
   erpWeeklyVerify_(check.ss||s.ss,s.weekly?.changes||[]);
  }
  const registration=erpFinishRegistration_(s.draft);
  return {...(typeof arrivalAfterCommit_==='function'?arrivalAfterCommit_(s.draft.action):{}),registration,id:s.draft.id,displayId:CloudTransaction.transactionLabel(s.draft,event.time),lines:s.plan.lines,time:event.time,message:'Google 工作表已寫入並讀回核對。'+(s.draft.action==='建檔'?'庫存、訂貨名冊與列印分頁已準備完成；尚未訂貨。':'')+(s.draft.action==='訂貨'?'既有品項本周訂貨量已同步；手動新增品項保存於訂貨紀錄，不建立庫存。訂單待發送，尚未入庫。':s.draft.action==='取消訂貨'?'訂單已取消，本周訂貨量已還原，沒有庫存異動。':'')};
 }finally{lock.releaseLock();}
}
function erpHtml_(payload){return '<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{font:16px system-ui;background:#f7f5ea;color:#172c43;margin:20px;max-width:900px}button{min-height:44px;font:inherit;padding:10px;margin:6px;background:#203e58;color:white;border:0;border-radius:8px}textarea{width:95%;min-height:120px;font-size:16px}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:white;padding:16px}a{color:#174d77}</style></head><body><h1>Google 藥庫同步確認</h1><p>建檔與進貨寫入庫存總表；訂貨寫入訂藥工作表。只有下方確認按鈕會正式入帳。</p><label id="label">交易清單<textarea id="draft"></textarea></label><button id="preview">讀取雲端並預覽</button><pre id="result">請先預覽。</pre><button id="commit" disabled>確認同步到 Google Sheet</button><p><a target="_blank" href="https://docs.google.com/spreadsheets/d/'+ERP.inventory+'/edit">開啟庫存工作表</a> · <a target="_blank" href="https://docs.google.com/spreadsheets/d/'+ERP.orders+'/edit">開啟訂貨工作表</a> · <a target="_blank" href="https://roroo0902.github.io/tcm-pharmacy-erp/#overview">回庫存總覽並按立即同步</a></p><script>const draft=document.querySelector("#draft"),out=document.querySelector("#result"),p=document.querySelector("#preview"),b=document.querySelector("#commit");draft.value='+JSON.stringify(payload).replace(/</g,'\\u003c')+';document.querySelector("#label").hidden=!!draft.value;let token,reviewed;draft.oninput=()=>b.disabled=true;p.onclick=()=>{b.disabled=true;p.disabled=true;reviewed=draft.value;out.textContent="正在讀取Google…";google.script.run.withSuccessHandler(r=>{token=r.token;out.textContent=(r.duplicate?"已入帳，重送不會重複寫入。\\n":"")+r.lines.map(x=>x.sheet+" "+x.code+" "+x.name+"：數量 "+x.quantity+"；庫存 "+x.before+" → "+x.after+(x.unitPriceCents===undefined?"":"；單價 NT$"+(x.unitPriceCents/100).toFixed(2)+"；小計 NT$"+(x.amountCents/100).toFixed(2))+(x.priceAfter===undefined?"":"；E欄價格 "+x.priceBefore+" → "+x.priceAfter)).join("\\n");b.disabled=false;p.disabled=false;}).withFailureHandler(e=>{out.textContent=e.message;p.disabled=false;}).erpPreview(reviewed);};b.onclick=()=>{b.disabled=true;p.disabled=true;out.textContent="正在寫入並讀回…";google.script.run.withSuccessHandler(r=>{out.textContent=r.message+"\\n交易編號："+(r.displayId||r.id)+"\\n"+r.lines.map(x=>x.code+" 庫存 "+x.after).join("\\n");p.disabled=false;}).withFailureHandler(e=>{out.textContent=e.message+"\\n若結果不明，請重新預覽本交易；勿另建交易重送。";p.disabled=false;}).erpCommit(reviewed,token);};</script></body></html>';}

function erpNewSupplierName_(name){
 const m=String(name).match(/^(.+)(單方|複方|OTC)$/);const brand=m&&m[1];
 if(!brand||brand!==brand.trim()||brand.length>60||/[\[\]:*?\/\\|\x00-\x1f]/.test(brand)||/備份|測試|副本|封存/.test(brand)||brand==='其他')throw Error('廠商名稱無效');
 return {brand,category:m[2]};
}
