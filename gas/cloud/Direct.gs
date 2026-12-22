// API executable entry point. Never expose anonymous writes or put OAuth tokens in Sheets.
function erpDirect(operation,input,token){
 const email=Session.getActiveUser().getEmail();
 const allowed=(PropertiesService.getScriptProperties().getProperty('ERP_ALLOWED_EMAILS')||'').split(',').map(x=>x.trim().toLowerCase()).filter(Boolean);
 if(!email||!allowed.includes(email.toLowerCase()))throw Error('此帳號尚未獲准使用藥庫站內同步');
 loss3Actor_();
 if(operation==='readOrderCatalog'&&input?.receipt===true&&input.previewReceipt){
  const catalog=typeof erpReceiptGrid_==='function'?erpReceiptGrid_(false).catalog:erpSupplierInventoryCatalog_();
  const candidate=input.previewReceipt;
  if(candidate.kind==='tcm-cloud'&&candidate.action==='進貨'&&candidate.id){
   try{catalog.receiptPreview={...erpPreview(erpDirectCanonical_(candidate)),id:candidate.id};}
   catch(error){/* Always return the fresh form data. Invalid drafts require a new review. */}
  }
  return catalog;
 }
 if(operation==='readStaff'){
  if(typeof Sheets!=='undefined'&&Sheets.Spreadsheets?.Values?.get){
   const rows=Sheets.Spreadsheets.Values.get(LOSS3.inventory,"'員工名冊'!B:B",{valueRenderOption:'FORMATTED_VALUE'}).values||[];
   return erpStaffRows_(rows);
  }
  const sh=SpreadsheetApp.openById(LOSS3.inventory).getSheetByName('員工名冊');
  if(!sh)throw Error('找不到員工名冊工作表');
  const last=sh.getLastRow();if(last>10000)throw Error('員工名冊範圍過大');
  if(String(sh.getRange(1,2).getDisplayValue()).trim()!=='員工姓名')throw Error('員工名冊 B1 應為員工姓名');
  const names=last<2?[]:[...new Set(sh.getRange(2,2,last-1,1).getDisplayValues().map(r=>String(r[0]).trim()).filter(Boolean))];
  if(!names.length)throw Error('員工名冊尚未填寫姓名');
  return {names};
 }
 if(operation==='readLossPlanning')return lossLedgerPlanning_(input);
 if(operation==='readLossPeriod')return periodRead_(input);
 if(operation==='saveLossPeriodSettings')return periodSaveSettings_(input);
 if(operation==='readLossDay')return periodDay_(input);
 if(operation==='completeLossDay')return periodComplete_(input);
 if(operation==='saveInventoryCheck')return erpSaveInventoryCheck_(input);
 if(operation==='readArrivals')return arrivalRead_();
 if(operation==='syncArrivals')return arrivalSync_();
 if(operation==='saveArrival')return arrivalSave_(input);
 if(operation==='readShortage')return input?.view==='summary'?shortageSummary_():shortageRead_();
 if(operation==='saveShortage')return shortageSave_(input);
 if(operation==='readOrderCatalog'&&input?.supplierGrid===true)return erpReceiptGrid_(false,true).catalog;
 if(operation==='readOrderCatalog'&&input?.receipt===true)return erpReceiptGrid_(false).catalog;
 if(operation==='readOrderCatalog')return input?.orderGrid===true?erpSupplierInventoryCatalog_():erpOrderCatalog_();
 if(operation==='readLossCatalog'||operation==='readDailyLossGrid')return erpDailyLossGrid_(input);
 if(operation==='recognizeReceipt')return erpRecognizeReceipt_(input);
 if(operation==='readAll'){
  const ss=SpreadsheetApp.openById(LOSS3.inventory),sheets={};
  for(const name of LOSS3.names)sheets[name]=erpDirectValues_(ss.getSheetByName(name),input?.overview===true?13:undefined);
  return {sheets};
 }
 if(operation==='readHistory')return erpHistoryRead_();
 if(operation==='readLog'){
  const logs={inventory:[ERP.inventory,ERP.log],orders:[ERP.orders,ERP.orderLog],loss:[LOSS3.inventory,LOSS3.log]};
  if(!input||!Object.prototype.hasOwnProperty.call(logs,input.log))throw Error('紀錄種類無效');
  const [id,name]=logs[input.log],sheet=SpreadsheetApp.openById(id).getSheetByName(name);
  return {values:sheet?erpDirectValues_(sheet):[]};
 }
 if(!input||!['prepareLoss','preview','commit'].includes(operation))throw Error('不支援的操作');
 // API object key order is not guaranteed; preserve semantic snapshot comparison.
 input=erpDirectCanonical_(input);
 if(input.kind==='tcm-loss-cumulative'){
  const serialized=JSON.stringify(input);
  if(operation==='prepareLoss')return lossV3PrepareDate(serialized);
  if(operation==='preview')return lossV3Preview(serialized);
  // A new Sheets API request bypasses the SpreadsheetApp cache. When a
  // calculated cell is needed, the client still makes a separate execution.
  return lossV3Commit(serialized,token,true);
 }
 if(input.kind==='tcm-cloud'&&operation!=='prepareLoss'){
  const {reportCloudConflict,refreshView,...draft}=input;
  if(operation==='preview')return erpPreview(draft);
  const posted=erpCommit(draft,token,reportCloudConflict===true);
  // Optional UI data is read after releasing the transaction lock. A failed
  // refresh must not obscure the outcome of a committed, verified write.
  if(!posted.rejected)try{
   if(refreshView==='order'&&draft.action==='訂貨')posted.catalog=erpSupplierInventoryCatalog_();
   if(refreshView==='receipt'&&draft.action==='進貨')posted.catalog=typeof erpReceiptGrid_==='function'?erpReceiptGrid_(false).catalog:erpSupplierInventoryCatalog_();
   if(refreshView==='history'&&['取消訂貨','沖銷'].includes(draft.action))posted.history=erpHistoryRead_();
  }catch(error){/* the page can retry the read independently */}
  return posted;
 }
 throw Error('交易種類無效');
}
// The three app-written logs use plain text and four unformatted integral
// loss columns. Any other cell shape needs the calculated display value.
function erpStoredHistory_(){
 if(typeof erpQuickBundle_!=='function'||ERP.inventory!==LOSS3.inventory)return;
 const logs=[[ERP.log,'inventory',9],[LOSS3.log,'loss',14],[ERP.orderLog,'orders',9]];
 const ranges=logs.map(([name,,width])=>({name,a1:width===9?'A:I':'A:N',col:0}));
 const books=erpQuickBundle_([{id:ERP.inventory,ranges:ranges.slice(0,2)},{id:ERP.orders,ranges:ranges.slice(2)}],'history');
 if(!books)return;
 const result={};
 for(const [name,key,width] of logs){
  const rows=books[key==='orders'?1:0].get(name).rows;
  const values=erpStoredLogRows_(rows,key,width);
  if(!values)return;
  result[key]=values;
 }
 return result;
}
function erpOrderHistoryRows_(){
 const data=erpQuickBundle_([{id:ERP.orders,ranges:[{name:ERP.orderLog,a1:'A:I',col:0}]}],'history');
 if(!data)return;
 return erpStoredLogRows_(data[0].get(ERP.orderLog).rows,'orders',9);
}
function erpStoredLogRows_(rows,key,width){
 const values=[];
 for(const row of rows){
  const output=Array(width).fill('');
  for(const [i,cell] of (row.values||[]).entries()){
   const value=cell.userEnteredValue;
   if(i>=width)return;
   if(!value)continue;
   if(value.stringValue!==undefined)output[i]=value.stringValue;
   else if(key==='loss'&&i>=6&&i<=9&&Number.isSafeInteger(value.numberValue)&&Math.abs(value.numberValue)<=1000000&&!cell.userEnteredFormat?.numberFormat)output[i]=String(value.numberValue);
   else return;
  }
  if(output.some(Boolean)&&(!output[0]||!output[1]))return;
  values.push(output);
 }
 while(values.length&&values[values.length-1].every(v=>v===''))values.pop();
 if(values[0]?.slice(0,2).join('|')!==(key==='loss'?'版本ID|交易JSON_V3':'交易編號|交易JSON'))return;
 return values;
}
// Fixed read-only projections for the history page. Do not accept spreadsheet IDs or ranges from the browser.
function erpHistoryRead_(){
 try{
  const stored=erpStoredHistory_();
  if(stored)return stored;
 }catch{/* Unknown layouts and service failures fall back to formatted values. */}
 const books=new Map();
 for(const [id,key,name,last,width] of [[ERP.inventory,'inventory',ERP.log,'I',9],[LOSS3.inventory,'loss',LOSS3.log,'N',14],[ERP.orders,'orders',ERP.orderLog,'I',9]]){
  if(!books.has(id))books.set(id,[]);
  books.get(id).push({key,name,last,width});
 }
 const requests=[...books],headers={Authorization:'Bearer '+ScriptApp.getOAuthToken()};
 const replies=UrlFetchApp.fetchAll(requests.map(([id,logs])=>({
  url:'https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(id)+'/values:batchGet?valueRenderOption=FORMATTED_VALUE&'+
   logs.map(({name,last})=>'ranges='+encodeURIComponent("'"+name.replace(/'/g,"''")+"'!A:"+last)).join('&'),
  headers,followRedirects:false,muteHttpExceptions:true
 })));
 const result={},invalid=()=>{throw Error('紀錄來源未完整讀取');};
 if(replies.length!==requests.length)invalid();
 for(const [i,reply] of replies.entries()){
  if(reply.getResponseCode()!==200)invalid();
  const [id,logs]=requests[i],data=JSON.parse(reply.getContentText());
  if(data.spreadsheetId!==id||data.valueRanges?.length!==logs.length)invalid();
  for(const [j,{key,name,last,width}] of logs.entries()){
   const {range,values=[]}=data.valueRanges[j];
   const title=String(range).split('!')[0].replace(/^'|'$/g,'').replace(/''/g,"'");
   if(title!==name||!new RegExp('!A1?:'+last+'[0-9]*$').test(range)||!Array.isArray(values)||values.length>10000)invalid();
   result[key]=values.map(row=>{
    if(!Array.isArray(row)||row.length>width)invalid();
    return Array.from({length:width},(_,k)=>row[k]??'');
   });
  }
 }
 return result;
}
function erpStaffRows_(rows){
 if(rows.length>10000)throw Error('員工名冊範圍過大');
 if(String(rows[0]?.[0]??'').trim()!=='員工姓名')throw Error('員工名冊 B1 應為員工姓名');
 const names=[...new Set(rows.slice(1).map(r=>String(r[0]??'').trim()).filter(Boolean))];
 if(!names.length)throw Error('員工名冊尚未填寫姓名');
 return {names};
}

// Cache only numeric sheet IDs and, for the full catalog, vendor column positions.
// Hints select ranges, never the enabled suppliers or displayed values.
function erpReceiptGrid_(withStaff,withVendors=false){
 const cacheKey=(withVendors?'vendor-grid-layout-v1-':'receipt-grid-ids-v1-')+ERP.inventory;
 let cache;
 try{
  cache=CacheService.getUserCache();
  const hints=JSON.parse(cache.get(cacheKey)||'null');
  if(Array.isArray(hints)&&hints.length>0&&hints.length<=1000){
   const result=erpParallelReceipt_(hints,withStaff,withVendors);
   if(result)return result;
  }
 }catch(error){
  // A moved column, a partial response or unavailable transport requires a live retry.
 }
 const result=erpCatalogBatch_(withStaff,withVendors);
 if(cache)try{
  const hints=withVendors?result.layout:result.catalog.sources.map(s=>s.gid);
  if(hints?.length)cache.put(cacheKey,JSON.stringify(hints),1800);
 }catch(error){ /* Cache availability must never affect receipt entry. */ }
 return result;
}

function erpParallelReceipt_(hints,withStaff,withVendors){
 if(withVendors&&!hints.every(h=>Array.isArray(h)&&h.length===3&&
    h.slice(1).every(i=>Number.isInteger(i)&&i>=-1&&i<18278)))return;
 const ids=withVendors?hints.map(h=>h[0]):hints;
 if(!ids.every(id=>Number.isSafeInteger(id)&&id>=0)||new Set(ids).size!==ids.length)return;
 const ranges=ids.flatMap((sheetId,i)=>{
  const columns=erpCatalogColumns_(withVendors);
  if(withVendors){
   for(const pos of hints[i].slice(1))if(pos>=0)columns.push([pos,pos+1]);
  }
  return columns.map(([startColumnIndex,endColumnIndex])=>({sheetId,startColumnIndex,endColumnIndex}));
 });
 // Include every header, even on tabs that had no vendor columns last time.
 if(withVendors)for(const sheetId of ids)ranges.push({sheetId,startRowIndex:0,endRowIndex:1});
 const dataFilters=ranges.map(gridRange=>({gridRange}));
 if(withStaff)dataFilters.unshift({a1Range:"'員工名冊'!B:B"});
 const base='https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(ERP.inventory)+'/values';
 const options={headers:{Authorization:'Bearer '+ScriptApp.getOAuthToken()},followRedirects:false,muteHttpExceptions:true};
 const [registry,grid]=UrlFetchApp.fetchAll([
  {...options,url:base+'/'+encodeURIComponent("'廠商設定'!A:E")+'?valueRenderOption=UNFORMATTED_VALUE'},
  {...options,url:base+':batchGetByDataFilter',method:'post',contentType:'application/json',
   payload:JSON.stringify({dataFilters,valueRenderOption:'FORMATTED_VALUE',majorDimension:'ROWS'})}
 ]);
 if(registry.getResponseCode()!==200||grid.getResponseCode()!==200)return;
 const config=erpRegistryRows_(JSON.parse(registry.getContentText()).values,true);
 const requested=new Set(ids);
 if(config.sources.length!==ids.length||config.sources.some(s=>!requested.has(s.gid)))return;
 const {valueRanges}=JSON.parse(grid.getContentText());
 if(valueRanges?.length!==dataFilters.length)return;
 return erpCatalogBatch_(withStaff,withVendors,config,valueRanges);
}

function erpGridInitialReads_(input){
 if(ERP.inventory!==LOSS3.inventory)return;
 const {catalog,staff}=input.orderGrid?erpCatalogBatch_(true,false):erpReceiptGrid_(true,input.supplierGrid===true);
 const reads=[{operation:'readOrderCatalog',input,value:catalog}];
 if(staff)reads.push({operation:'readStaff',input:null,value:staff});
 return reads;
}

// Rebuild the expected grid ranges from live headers and registry order. A changed
// vendor position cannot match the old filters, so the caller retries without hints.
function erpCatalogBatch_(withStaff,withVendors,config,preloaded){
 let staff,layout;
 const isHeader=r=>r.dataFilters?.[0]?.gridRange?.endRowIndex===1;
 const catalog=erpSupplierInventoryCatalog_(withVendors,ranges=>{
  if(withVendors&&ranges[0]?.endRowIndex===1){
   const headers=preloaded?erpInventoryResultsById_(ranges,preloaded.filter(isHeader)):erpInventoryRangesById_(ranges);
   const names=erpVendorHeaders_();
   layout=headers.map((h,i)=>[ranges[i].sheetId,...names.map(name=>(h.values[0]||[]).indexOf(name))]);
   return headers;
  }
  const grid=withVendors?preloaded?.filter(r=>!isHeader(r)):preloaded;
  if(!withStaff)return grid?erpInventoryResultsById_(ranges,grid):erpInventoryRangesById_(ranges);
  const a1Range="'員工名冊'!B:B";
  const valueRanges=grid||Sheets.Spreadsheets.Values.batchGetByDataFilter({
   dataFilters:[{a1Range},...ranges.map(gridRange=>({gridRange}))],
   valueRenderOption:'FORMATTED_VALUE',majorDimension:'ROWS'
  },ERP.inventory).valueRanges||[];
  const roster=valueRanges.find(r=>r.dataFilters?.length===1&&r.dataFilters[0].a1Range===a1Range);
  if(!roster||!/^('員工名冊'|員工名冊)!B1:B\d+$/.test(roster.valueRange?.range||''))throw Error('員工名冊範圍無法核對');
  staff=erpStaffRows_(roster.valueRange.values||[]);
  return erpInventoryResultsById_(ranges,valueRanges.filter(r=>r!==roster));
 },config);
 return {catalog,staff,layout};
}

function erpDirectCanonical_(value){
 if(Array.isArray(value))return value.map(erpDirectCanonical_);
 if(value&&typeof value==='object')return Object.keys(value).sort().reduce((out,key)=>{out[key]=erpDirectCanonical_(value[key]);return out;},{});
 return value;
}
function erpDirectValues_(sheet,maxColumns){
 if(!sheet)throw Error('找不到來源工作表');
 if(maxColumns){
  const lastRow=sheet.getLastRow();
  if(lastRow>10000)throw Error('來源範圍過大，請聯絡維護人員調整讀取方式');
  return sheet.getRange(1,1,Math.max(lastRow,1),Math.max(1,Math.min(sheet.getLastColumn(),maxColumns))).getDisplayValues();
 }
 if(sheet.getLastRow()>10000||sheet.getLastColumn()>2000)throw Error('來源範圍過大，請聯絡維護人員調整讀取方式');
 return sheet.getDataRange().getDisplayValues();
}

// Read only. Keep the date index, ledger revisions, checks and inventory in
// one locked execution. No cached inventory is shared across requests.
function erpDailyBulk_(date){
 if(typeof erpRegistryRows_!=='function'||typeof lossLedgerIndex_!=='function')return;
 const api=Sheets.Spreadsheets,id=LOSS3.inventory;
 const request=["'廠商設定'!A:E","'每日耗損明細'!A1:K1","'每日耗損明細'!A2:A","'耗損登錄狀態'!A:F"];
 let initial;
 try{initial=api.Values.batchGet(id,{ranges:request,valueRenderOption:'UNFORMATTED_VALUE'}).valueRanges;}
 catch(error){return;} // Missing optional registry/status sheets use the existing discovery and error paths.
 if(initial?.length!==request.length)throw Error('耗損資料未完整讀取');
 const [config,header,dates,status]=initial.map(r=>r.values||[]);
 // The normalized A1 range includes the grid end, unlike the trimmed value list.
 const last=Number(initial[2].range?.match(/!A2:A(\d+)$/)?.[1]);
 if(!last||last<2||last>100000||status.length>30000)return;
 const {sources}=erpRegistryRows_(config,true);
 if(!sources.length)return;
 if(header[0]?.join('|')!==LOSS_LEDGER_HEADERS.join('|'))throw Error('每日耗損明細表頭已變更');
 if(status[0]?.slice(0,6).join('|')!==PERIOD_HEADERS.join('|'))return;
 if(dates.some(r=>typeof r[0]==='number')||status.some(r=>typeof r[0]==='number'))return;
 // The Values service omits trailing blanks. Include them when checking
 // undated records, including a partially entered final row.
 if(dates.length>last-1||last-1-dates.length>2000)return;
 const padded=Array.from({length:last-1},(_,i)=>[dates[i]?.[0]??'']);
 const blocks=lossLedgerDayBlocks_(padded,date);
 const ranges=blocks.map(({first,last})=>"'每日耗損明細'!A"+first+':I'+last);
 const details=ranges.length?api.Values.batchGet(id,{ranges,valueRenderOption:'UNFORMATTED_VALUE',dateTimeRenderOption:'FORMATTED_STRING'}).valueRanges:[];
 if(details?.length!==blocks.length)throw Error('耗損明細未完整讀取');
 const entries=[];
 for(const [i,{first,last}] of blocks.entries()){
  const part=details[i].values||[];
  if(part.length>last-first+1)throw Error('耗損明細未完整讀取');
  for(let n=first;n<=last;n++){
   const row=part[n-first]||[];
   if((row[0]??'')!==padded[n-2][0])throw Error('耗損明細未完整讀取，請重新讀取');
   if(row.length)entries.push(row);
  }
 }
 const ledger={latest:lossLedgerIndex_(entries,date)};
 const latestStatus=new Map();
 try{
  for(const r of status.slice(1)){
   if(!r.some(x=>x!==''))continue;
   if(loss3Date_(r[0])===date)latestStatus.set(r[1],r);
  }
 }catch(error){return;}
 const grids=erpDailyValueGrids_(sources);
 if(grids)return {sources,grids,ledger,latestStatus,completionError:''};
}

function erpDailyValueGrids_(sources){
 // Three small value projections avoid downloading per-cell format objects.
 // The raw projection keeps numeric stock distinct from text and dates.
 const ranges=sources.map(({gid})=>({sheetId:gid,startColumnIndex:1,endColumnIndex:7}));
 const shown=erpInventoryRangesById_(ranges);
 const typed=erpInventoryRangesById_(ranges,'UNFORMATTED_VALUE');
 const formulas=erpInventoryRangesById_(ranges,'FORMULA');
 const grids=new Map();
 for(const [i,source] of sources.entries()){
  source.name=shown[i].name;
  if(!/^.+(?:單方|複方|OTC)$/.test(source.name))throw Error('廠商名稱或分類無效');
  if(typed[i].name!==source.name||formulas[i].name!==source.name)return;
  if(Number(shown[i].range.match(/:G(\d+)$/)?.[1])>10000)return;
  const display=shown[i].values,raw=typed[i].values,fg=formulas[i].values;
  if(raw.length!==display.length||fg.length>display.length||display.length>10000)return;
  const rows=[],values=[],stock=[];
  for(let n=0;n<display.length;n++){
   const [code='',,name='',price='',,bottles='']=display[n];
   const item=raw[n],formula=fg[n]||[];
   if(String(item[0]??'')!==code||String(item[2]??'')!==name)return;
   // A formula-derived code or name can mask a date serial. Resolve its
   // real identity in the native grid instead of matching display text.
   if([0,2].some(k=>(formula[k]??'')!==(item[k]??'')))return;
   if([4,5].some(k=>typeof item[k]==='string'&&item[k].startsWith('=')&&item[k]===formula[k]))return;
   const guard=formula.slice(4,6).some(v=>typeof v==='string'&&v.startsWith('='));
   if(!guard&&typeof item[5]==='number'&&item[5]!==formula[5])return;
   // E is for review only. Keep numeric precision, including an explicit 0.
   rows.push(['',code,'',name,typeof item[3]==='number'?String(item[3]):price,'',bottles]);
   values.push(['',item[0]??'','',item[2]??'']);
   stock.push({bottles:typeof item[5]==='number'?item[5]:null,guard});
  }
  erpSupplierHeaders_(source.name,rows);
  grids.set(source.gid,{rows,values,stock});
 }
 return grids;
}

function erpDailyTyped_(date){
 const ss=SpreadsheetApp.openById(LOSS3.inventory),sources=erpOrderSources_(ss,false);
 if(!sources.length)return {sources};
 const grids=periodInventoryGrids_(ss,sources,{daily:true});
 const ledger=lossLedgerReadScoped_(ss,date),latestStatus=new Map();
 let completionError='';
 try{for(const r of periodStatusRows_(ss).rows)if(loss3Date_(r[0])===date)latestStatus.set(r[1],r);}
 catch(e){completionError=e.message;}
 return {sources,grids,ledger,latestStatus,completionError};
}
function erpDailyStock_(cell,i){
 return periodStockCell_(cell,i);
}

// Read only: current inventory and the requested day's cumulative audit and status.
function erpDailyLossGrid_(input,initial=false){
 const date=loss3Date_(input?.date);if(date>Utilities.formatDate(new Date(),'Asia/Taipei','yyyy-MM-dd'))throw Error('不能讀取未來耗損日期');
 const lock=LockService.getScriptLock();
 if(!lock.tryLock(initial?0:30000)){
  if(initial)return;
  throw Error('其他交易處理中，請重新讀取');
 }
 try{
  const stored=erpDailyStored_(date);
  if(stored)return erpDailyResult_(date,stored);
  const data=erpDailyBulk_(date);
  if(!data&&initial)return;
  const grid=erpDailyResult_(date,data||erpDailyTyped_(date));
  erpDailyRememberLayout_(grid.sources);
  return grid;
 }finally{lock.releaseLock();}
}
function erpDailyResult_(date,{sources,grids,ledger,latestStatus,completionError}){
  const sheets={},loss=[],completion={};
  for(const source of sources){
   const {values,rows,cell,stock}=grids.get(source.gid),count=values.length;
   const snap=lossLedgerSnapshotRows_(values,source,[date],ledger,stock);
   completion[source.name]={date,sheet:source.name,...(completionError?{error:completionError}:periodCompletionState_(snap,date,latestStatus.get(source.name)))};
   sheets[source.name]=rows;
   let ri=0;
   for(let i=2;i<count;i++){
    if(!String(values[i][3]||'').trim())continue;
    const row=snap.rows[ri++],{bottles,guard}=stock?stock[i]:erpDailyStock_(cell,i);
    let error=row.errors[date]||'';
    if(!lossStockAvailable_({bottles,guard}))error=error||'庫存或更新日期無法核對';
    loss.push({sheet:source.name,code:row.code,name:row.name,row:i+1,stock:Number.isInteger(bottles)?bottles:null,posted:error?null:row.values[date]??0,error});
   }
  }
  return {sources,sheets,date,loss,completion,readAt:new Date().toISOString()};
}

// The Sheets advanced service wraps individual cells. Parse one JSON response
// so large supplier grids do not require service calls for individual cells.
function loss3StoredGrid_(ranges,fields){
 const url='https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(LOSS3.inventory)+
  ':getByDataFilter?fields='+encodeURIComponent(fields);
 const response=UrlFetchApp.fetch(url,{
  method:'post',contentType:'application/json',followRedirects:false,muteHttpExceptions:true,
  headers:{Authorization:'Bearer '+ScriptApp.getOAuthToken()},
  payload:JSON.stringify({dataFilters:ranges.map(a1Range=>({a1Range}))})
 });
 if(response.getResponseCode()===200)return JSON.parse(response.getContentText());
}

// Cover both the full-grid receipt and the calculated fallback. A preview
// alone cannot prove the operator, timestamp, reason or invalidation rows.
function loss3VerifyWrites_(s,requests,result){
 if(!requests.length)return;
 const fail=()=>{throw Error('寫後讀回與送出內容不符，請核對原交易');};
 const groups=new Map(),names=new Map(s.sources.map(v=>[v.gid,v.name]));
 const records=[LOSS3.log,LOSS_LEDGER,PERIOD_STATUS],nextRow=new Map();
 const ids=[s.log?.getSheetId()??LOSS3.logId,s.ledger.sh.getSheetId(),s.status?.sh?.getSheetId()];
 ids.forEach((id,i)=>{
  if(id===undefined)return;
  names.set(id,records[i]);nextRow.set(id,s.recordCounts[i]);
 });
 for(const {appendCells:a,updateCells:u} of requests){
  if(!a&&!u)continue;
  const id=a?a.sheetId:u.start.sheetId;
  const row=a?nextRow.get(id):u.start.rowIndex,col=a?0:u.start.columnIndex;
  if(!names.has(id)||!Number.isInteger(row))fail();
  const rows=(a||u).rows;
  if(a)nextRow.set(id,row+rows.length);
  const group=groups.get(id)||{top:row,bottom:row,left:col,right:col,cells:[]};
  group.top=Math.min(group.top,row);group.bottom=Math.max(group.bottom,row+rows.length-1);
  group.left=Math.min(group.left,col);
  for(const [j,r] of rows.entries()){
   group.right=Math.max(group.right,col+r.values.length-1);
   group.cells.push({row:row+j,col,values:r.values});
  }
  groups.set(id,group);
 }
 if(!result){
  // Keep one small rectangle per changed sheet, including legacy journals.
  const at=(row,col)=>String.fromCharCode(65+col)+(row+1);
  const ranges=[...groups].map(([id,g])=>"'"+names.get(id).replace(/'/g,"''")+"'!"+at(g.top,g.left)+':'+at(g.bottom,g.right));
  result=Sheets.Spreadsheets.get(LOSS3.inventory,{
   ranges,fields:'sheets(properties(sheetId),data(startRow,startColumn,rowData(values(userEnteredValue))))'
  });
 }
 const tabs=new Map((result.sheets||[]).map(sh=>[sh.properties.sheetId,sh]));
 const value=v=>v?.stringValue??v?.numberValue??v?.boolValue??'';
 for(const [id,{cells}] of groups){
  const tab=tabs.get(id),grid=tab?.data?.[0];
  if(tab?.data?.length!==1||!grid?.rowData)fail();
  for(const {row,col,values} of cells){
   const stored=grid.rowData[row-(grid.startRow||0)]?.values;
   if(!stored)fail();
   for(const [i,expected] of values.entries()){
    const actual=stored[col+i-(grid.startColumn||0)]?.userEnteredValue;
    if(actual?.formulaValue||value(actual)!==value(expected.userEnteredValue))fail();
   }
  }
 }
}

function erpDailyRememberLayout_(sources){
 // Hints contain only sheet IDs and titles. Every value, including the
 // enabled supplier registry, is read from Sheets under the script lock.
 try{
  if(sources.length&&sources.length<=50)CacheService.getUserCache().put('daily-layout-v1-'+LOSS3.inventory,
   JSON.stringify(sources.map(s=>[s.gid,s.name])),1800);
 }catch{/* Cache availability must never prevent a working read. */}
}

function erpDailyStored_(date){
 try{
  const hints=JSON.parse(CacheService.getUserCache().get('daily-layout-v1-'+LOSS3.inventory)||'null');
  if(!Array.isArray(hints)||!hints.length||hints.length>50||
     !hints.every(([id,name])=>Number.isSafeInteger(id)&&id>=0&&typeof name==='string'&&/^.+(?:單方|複方|OTC)$/.test(name)))return;
  const books=[LOSS_LEDGER,PERIOD_STATUS,'廠商設定',...hints.map(pair=>pair[1])];
  const ranges=books.map((name,i)=>"'"+name.replace(/'/g,"''")+"'!"+(['A:K','A:F','A:E'][i]||'B:G'));
  const result=loss3StoredGrid_(ranges,loss3StoredFields_());
  if(!result)return;
  const data=loss3StoredTables_(result,books,hints.map(([gid])=>({gid})));
  if(!data)return;
  const {grids,tables:[entries,states,config]}=data;
  if(entries[0]?.join('|')!==LOSS_LEDGER_HEADERS.join('|')||states[0]?.join('|')!==PERIOD_HEADERS.join('|'))return;
  const {sources}=erpRegistryRows_(config,true);
  if(sources.length!==hints.length)return;
  for(const [i,source] of sources.entries()){
   const [gid,name]=hints[i];
   if(source.gid!==gid||source.brand+source.category!==name)return;
   source.name=name;
  }
  const ledger={latest:lossLedgerIndex_(entries.slice(1),date)},latestStatus=new Map();
  for(const r of states.slice(1))if(r.some(x=>x!=='')&&loss3Date_(r[0])===date)latestStatus.set(r[1],r);
  return {sources,grids,ledger,latestStatus};
 }catch{/* Read-only optimization. Use the calculated path for any uncertainty. */}
}

function loss3StoredFields_(){
 return 'sheets(properties(title,sheetId,gridProperties(rowCount)),data(startRow,startColumn,rowData(values(userEnteredValue,userEnteredFormat(numberFormat(type))))))';
}

function loss3StoredTables_(result,books,sources,{deferStock=false,deferPrice=false}={}){
 const fail=()=>{throw Error('讀回的工作表不完整或已變更');};
 const firstSource=books.length-sources.length;
 const tabs=new Map((result.sheets||[]).map(sh=>[sh.properties.title,sh]));
 const ref=name=>({getSheetId:()=>tabs.get(name).properties.sheetId});
 const value=v=>v?.stringValue??v?.numberValue??v?.boolValue??'';
 const grids=new Map(),sheets=new Map(),tables=[];
 if(tabs.size!==books.length)fail();
 for(const [i,name] of books.entries()){
  const sh=tabs.get(name),g=sh?.data?.[0],inventory=i>=firstSource;
  if(!sh||sh.data?.length!==1||g.startRow||(g.startColumn||0)!==(inventory?1:0)||!g.rowData)fail();
  if(sh.properties.gridProperties.rowCount>10000)return;
  const rows=[],formulas=[];
  for(const {values:cells=[]} of g.rowData){
   const r=inventory?['']:[],guards=[];
   for(const cell of cells){
    if(cell.userEnteredValue?.formulaValue){
     // C is unused and E is display-only. Leave calculated prices for
     // the same background refresh as locked stock, without a second write.
     // Formula stock is never writable. Only the new client's read-only
     // display may defer it. Identities, headers and journals cannot wait.
     if(!inventory||rows.length<2||![2,4,5,6].includes(r.length))return;
     if(r.length===6&&!deferStock||r.length===4&&!deferPrice)return;
     if(r.length>=4)guards[r.length]=true;
    }
    const v=value(cell.userEnteredValue);
    if(typeof v==='number'&&['DATE','DATE_TIME','TIME'].includes(cell.userEnteredFormat?.numberFormat?.type)){
     if(!inventory||[1,3,6].includes(r.length))return;
     if(r.length===4){r.push('');continue;}
    }
    r.push(v);
   }
   if(inventory&&(typeof r[1]==='number'||typeof r[3]==='number'))return;
   rows.push(r);formulas.push(guards);
  }
  // A formatted but empty tail is returned by grid data, unlike Values.batchGet.
  while(rows.length&&rows[rows.length-1].every(v=>v===''))rows.pop();
  if(!inventory){tables.push(rows);continue;}
  const {gid}=sources[i-firstSource];
  if(sh.properties.sheetId!==gid)fail();
  erpSupplierHeaders_(name,rows);
  sheets.set(name,{tab:ref(name),values:rows,formulas});
  const shown=rows.map(r=>['',String(r[1]??''),'',String(r[3]??''),String(r[4]??''),'',String(r[6]??'')]);
  grids.set(gid,{values:rows,rows:shown,stock:lossStockRows_(rows,formulas)});
 }
 return {grids,sheets,tables,ref};
}

// Confirm the persisted cells with one independent Sheets API read under the
// write lock. Requesting calculated values here waits for every historical
// display formula. Only plain data can use this path; a formula, typed date
// or nonstandard grid falls back to the separate calculated preview and grid.
function loss3CommitReadback_(s,requests){
 if(s.ss||typeof erpRegistryRows_!=='function'||s.sources.length>50||s.recordCounts.some(n=>n>5000)){
  loss3VerifyWrites_(s,requests);
  return;
 }
 const {sources,draft,recordCounts}=s,records=[LOSS3.log,LOSS_LEDGER,PERIOD_STATUS];
 const books=[...records,'廠商設定',...sources.map(v=>v.name)];
 const ranges=books.map((name,i)=>"'"+name.replace(/'/g,"''")+"'!"+(['A:N','A:K','A:F','A:E'][i]||'B:G'));
 const fields=loss3StoredFields_();
 let result;
 try{result=loss3StoredGrid_(ranges,fields);}
 catch(error){/* Only the read may be retried via the advanced service. */}
 loss3VerifyWrites_(s,requests,result);
 if(!result)return;
 const fail=()=>{throw Error('寫後讀回與送出內容不符，請核對原交易');};
 const parsed=loss3StoredTables_(result,books,sources,{deferStock:draft.deferFormulaStock===true,deferPrice:true});
 if(!parsed)return;
 const {grids,sheets,tables,ref}=parsed;
 const enabled=erpRegistryRows_(tables[3],true).sources;
 if(enabled.length!==sources.length||enabled.some((v,i)=>['gid','brand','category'].some(k=>sources[i][k]!==v[k])))fail();
 // In addition to checking the written cells, reject extra rows and tab swaps.
 for(const [i,tab] of [s.log,s.ledger.sh,s.status.sh].entries()){
  const id=tab.getSheetId();
  if(ref(records[i]).getSheetId()!==id)fail();
  const expected=requests.flatMap(r=>r.appendCells?.sheetId===id?r.appendCells.rows:[]);
  if(tables[i].length!==recordCounts[i]+expected.length)fail();
 }
 const inputs=loss3Records_(tables,sheets,ref);
 if(!inputs)return;
 const current=loss3Plan_(draft,sources,inputs);
 const latestStatus=new Map();
 for(const row of inputs.status.rows)if(loss3Date_(row[0])===draft.date)latestStatus.set(row[1],row);
 const grid=erpDailyResult_(draft.date,{sources,grids,ledger:inputs.ledger,latestStatus});
 for(const row of grid.loss){
  const guards=sheets.get(row.sheet).formulas[row.row-1];
  if(guards?.[4])row.pendingPrice=true;
  if(guards?.[6]){
   if(!row.error||row.stock!==null||row.posted!==null)fail();
   row.pendingFormula=true;
  }
 }
 return {lines:current.plan,completion:current.completion?.states||[],grid};
}

function lossPlanningNative_(sheet){
 const ss=SpreadsheetApp.openById(LOSS3.inventory),sources=erpOrderSources_(ss,false);
 const source=sources.find(s=>s.name===sheet);
 if(!source)throw Error('廠商分類不存在');
 const inventory=periodInventoryGrids_(ss,sources,{sheet:source.name});
 const ledger=lossLedgerRead_(ss),sh=ss.getSheetByName(source.name);
 const grid=sh.getRange(1,1,Math.max(2,sh.getLastRow()),13).getDisplayValues();
 return {source,values:inventory.get(source.gid).values,ledger,grid};
}

// In-memory compatibility grid for the planning calculator, never written to Sheets.
function lossLedgerPlanning_(input){
 const start=loss3Date_(input?.start),end=loss3Date_(input?.end),days=(Date.parse(end)-Date.parse(start))/86400000+1;
 if(!Number.isInteger(days)||days<1||days>63||end>periodToday_())throw Error('請選擇不超過今天的 1 至 63 天期間');
 const lock=LockService.getScriptLock();if(!lock.tryLock(30000))throw Error('其他交易處理中');
 try{
 const sheet=input.sheet;
 if(typeof sheet!=='string'||!sheet)throw Error('廠商分類不存在');
 const {source,values,ledger,grid}=periodBulkInputs_(sheet)||lossPlanningNative_(sheet);
 const dates=Array.from({length:days},(_,i)=>new Date(Date.parse(start)+i*86400000).toISOString().slice(0,10));
 const snap=lossLedgerSnapshotRows_(values,source,dates,ledger);
 grid[0].push(...dates);grid[1].push(...dates.map(d=>'日一二三四五六'[new Date(d).getUTCDay()]));let i=0;
 for(const row of grid.slice(2)){if(!String(row[3]||'').trim()){row.push(...dates.map(()=>''));continue;}const r=snap.rows[i++];row.push(...dates.map(d=>r.errors[d]?'待核對':r.values[d]??''));}
 return {values:grid,source:'每日耗損明細'};
 }finally{lock.releaseLock();}
}
