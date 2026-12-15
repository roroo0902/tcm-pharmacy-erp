const LOSS3 = Object.freeze({source:'1zQr0awr9wJr2Fbsk2PQgiMd1C640AokVmT2pPU9-fU4', inventory:'1jbiHJoDf730G7qLywlS4UA2tHW5lPRc6wExLW-7Pq4Q', names:['科達單方','科達複方','天明單方','天明複方','富田單方','富田複方'], log:'耗損V3_更正紀錄', logId:918000103});
// Use the same validated, enabled supplier registry as receipt and order.
function loss3Names_(){return erpOrderSources_(SpreadsheetApp.openById(LOSS3.inventory)).map(s=>s.name);}
function loss3Actor_(){const a=Session.getActiveUser().getEmail(),e=Session.getEffectiveUser().getEmail();if(!a||a!==e)throw Error('請使用部署者的 Google 帳號登入，或在有編輯權限的耗損試算表操作');return a;}
function loss3Date_(v){if(v instanceof Date)return Utilities.formatDate(v,'Asia/Taipei','yyyy-MM-dd');const s=String(v||'');if(!/^\d{4}-\d{2}-\d{2}$/.test(s)||isNaN(Date.parse(s))||new Date(s).toISOString().slice(0,10)!==s)throw Error('請使用固定完整日期 yyyy-mm-dd');return s;}
function loss3Hash_(v){return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,JSON.stringify(v),Utilities.Charset.UTF_8).map(b=>(b&255).toString(16).padStart(2,'0')).join('');}
function loss3Cell_(id,r,c,v){return {updateCells:{start:{sheetId:id,rowIndex:r,columnIndex:c},rows:[{values:[{userEnteredValue:typeof v==='number'?{numberValue:v}:{stringValue:String(v)}}]}],fields:'userEnteredValue'}};}
function loss3Draft_(input,sources){
 const d=typeof input==='string'?JSON.parse(input):input;
 if(!d||d.kind!=='tcm-loss-cumulative'||d.version!==3||!Array.isArray(d.lines)||(!d.lines.length&&!d.completionSheets?.length)||d.lines.length>1000)throw Error('耗損清單格式不符或未填數量');
 d.date=loss3Date_(d.date);if(d.date>Utilities.formatDate(new Date(),'Asia/Taipei','yyyy-MM-dd'))throw Error('不能登錄未來日期');
 if(String(d.reason||'').length>500||String(d.actor||'').length>80)throw Error('經手人或原因過長');
 const names=sources?sources.map(s=>s.name):loss3Names_();
 if(d.completionSheets!==undefined){if(!Array.isArray(d.completionSheets)||!d.completionSheets.length||new Set(d.completionSheets).size!==d.completionSheets.length||d.completionSheets.some(n=>!names.includes(n))||d.confirmBlankZero!==true||!String(d.actor||'').trim()||d.lines.some(l=>!d.completionSheets.includes(l.sheet)))throw Error('請確認本次完成分類、經手人與未填正常品項為零耗損');}
 for(const l of d.lines){if(!names.includes(l.sheet)||typeof l.code!=='string'||!l.code.trim()||typeof l.name!=='string'||!l.name.trim())throw Error('品項資料不完整');LossCumulative.lossUnits(l.total);}
 return d;
}
// A read of calculated values can wait for unrelated historical formulas
// after a posting. Use a single, fresh grid response for *literal* data.
// Read from column A to include spill origins. Unknown shapes use the
// calculated path, including any formula or connected table in these ranges.
function loss3PlainSnapshot_(draft,hints,records,selected,a1){
 if(typeof loss3StoredTables_!=='function'||typeof loss3StoredGrid_!=='function')return;
 const names=hints.map(pair=>pair[1]),books=[...records,'廠商設定',...names];
 const ranges=books.map((name,i)=>a1(name,['A:N','A:K','A:F','A:E'][i]||(selected.has(name)?'A:G':'A1:G2')));
 const fields='spreadsheetId,sheets(properties(title,sheetId,sheetType,gridProperties(rowCount,columnCount)),data(startRow,startColumn,rowData(values(userEnteredValue,userEnteredFormat(numberFormat(type)),pivotTable,dataSourceTable,dataSourceFormula))))';
 const data=loss3StoredGrid_(ranges,fields);
 if(data?.spreadsheetId!==LOSS3.inventory||data.sheets?.length!==books.length)return;
 const ids=new Set(),limits=[14,11,6];
 for(const sheet of data.sheets){
  const p=sheet.properties,grid=sheet.data?.[0],i=books.indexOf(p?.title);
  const height=p?.gridProperties?.rowCount,width=p?.gridProperties?.columnCount;
  if(i<0||p.sheetType!=='GRID'||!Number.isSafeInteger(p.sheetId)||ids.has(p.sheetId)||
     !Number.isInteger(height)||height>10000||!Number.isInteger(width)||(i<limits.length&&width>limits[i])||
     sheet.data?.length!==1||grid?.startRow||grid?.startColumn||!Array.isArray(grid?.rowData)||grid.rowData.length>height)return;
  ids.add(p.sheetId);
  for(const row of grid.rowData){
   for(const cell of row.values||[]){
    const v=cell.userEnteredValue;
    if(cell.pivotTable||cell.dataSourceTable||cell.dataSourceFormula||v?.formulaValue!==undefined||v?.errorValue)return;
   }
   if(i>=4&&row.values)row.values=row.values.slice(1);
  }
  if(i>=4)grid.startColumn=1; // Shared parser consumes B:G.
 }
 const parsed=loss3StoredTables_(data,books,hints.map(([gid])=>({gid})));
 if(!parsed)return;
 const {sheets,tables,ref}=parsed,{sources}=erpRegistryRows_(tables[3],true);
 if(sources.length!==hints.length)return;
 for(const [i,source] of sources.entries()){
  if(source.gid!==hints[i][0]||source.brand+source.category!==names[i])return;
  source.name=names[i];
 }
 const inputs=loss3Records_(tables,sheets,ref);
 if(inputs)return {draft,sources,inputs};
}

// Cached tab IDs and titles choose ranges only. Re-read the enabled registry,
// all supplier headers and every relevant value on each preview and commit.
function loss3ParallelSnapshot_(input){
 if(typeof CacheService==='undefined'||typeof UrlFetchApp==='undefined'||!UrlFetchApp.fetchAll||typeof erpRegistryRows_!=='function')return;
 const hints=JSON.parse(CacheService.getUserCache().get('daily-layout-v1-'+LOSS3.inventory)||'null');
 if(!Array.isArray(hints)||!hints.length||hints.length>50||
    !hints.every(([id,name])=>Number.isSafeInteger(id)&&id>=0&&typeof name==='string'&&/^.+(?:單方|複方|OTC)$/.test(name)))return;
 const names=new Map(hints);
 if(names.size!==hints.length||new Set(names.values()).size!==names.size)return;
 const draft=loss3Draft_(input,hints.map(([,name])=>({name})));
 const selected=new Set([...draft.lines.map(l=>l.sheet),...(draft.completionSheets||[])]);
 const records=[LOSS3.log,LOSS_LEDGER,PERIOD_STATUS],a1=(name,range)=>"'"+name.replace(/'/g,"''")+"'!"+range;
 try{
  const plain=loss3PlainSnapshot_(draft,hints,records,selected,a1);
  if(plain)return plain;
 }catch{/* A nonstandard table or a failed read still gets full live validation. */}
 const grid=[...records.map(name=>a1(name,'A1')),...hints.map(([,name])=>a1(name,selected.has(name)?'B:G':'B1:G2'))];
 const ranges=[...records,'廠商設定'].map((name,i)=>a1(name,['A:N','A:K','A:F','A:E'][i]));
 const base='https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(LOSS3.inventory);
 const options={headers:{Authorization:'Bearer '+ScriptApp.getOAuthToken()},followRedirects:false,muteHttpExceptions:true};
 const replies=UrlFetchApp.fetchAll([
  {...options,url:base+':getByDataFilter?fields='+encodeURIComponent('spreadsheetId,'+loss3InputFields_()),
   method:'post',contentType:'application/json',payload:JSON.stringify({dataFilters:grid.map(a1Range=>({a1Range}))})},
  {...options,url:base+'/values:batchGet?valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=FORMATTED_STRING&'+ranges.map(r=>'ranges='+encodeURIComponent(r)).join('&')}
 ]);
 if(replies.length!==2||replies.some(r=>r.getResponseCode()!==200))return;
 const [data,logs]=replies.map(r=>JSON.parse(r.getContentText()));
 if(data.spreadsheetId!==LOSS3.inventory||logs.spreadsheetId!==LOSS3.inventory||data.sheets?.length!==grid.length||logs.valueRanges?.length!==ranges.length)return;
 const values=logs.valueRanges.map(({range,values=[]},i)=>{
  const title=String(range).split('!')[0].replace(/^'|'$/g,'').replace(/''/g,"'");
  if(title!==(records[i]||'廠商設定')||!new RegExp('!A1?:'+ranges[i].slice(-1)+'[0-9]*$').test(range)||!Array.isArray(values))throw Error('耗損紀錄來源不完整');
  return values;
 });
 const {sources}=erpRegistryRows_(values.pop(),true);
 if(sources.length!==hints.length)return;
 const byId=new Map(data.sheets.map(s=>[s.properties.sheetId,s]));
 if(byId.size!==grid.length)return;
 for(const source of sources){
  const tab=byId.get(source.gid),name=names.get(source.gid),header=tab?.data?.[0];
  if(!name||tab?.properties.title!==name||tab.data.length!==1||header.startRow||header.startColumn!==1||!header.rowData)return;
  source.name=name;
  const rows=header.rowData.slice(0,2).map(row=>['',...(row.values||[]).map(cell=>cell.effectiveValue?.stringValue??'')]);
  erpSupplierHeaders_(name,rows);
 }
 const sheets=data.sheets.filter(s=>records.includes(s.properties.title)||selected.has(s.properties.title));
 const inputs=loss3BatchInputs_(draft,sources,{sheets,values});
 if(inputs)return {draft,sources,inputs};
}

function loss3InputFields_(){return 'sheets(properties(title,sheetId,gridProperties(rowCount,columnCount)),data(startRow,startColumn,rowData(values(effectiveValue,userEnteredValue(formulaValue),effectiveFormat(numberFormat(type))))))';}
// Fresh per invocation, including inside the commit lock. Use typed cells for
// inventory identities, formula guards and stock, and a compact values batch for
// the append-only records. Neither the page cache nor a previous preview is used.
function loss3BatchInputs_(draft,sources,parallel){
 if(typeof Sheets==='undefined'||!Sheets.Spreadsheets?.Values?.batchGet||!Sheets.Spreadsheets.get||
    typeof PERIOD_STATUS==='undefined'||typeof lossLedgerIndex_!=='function')return;
 const api=Sheets.Spreadsheets,names=[...new Set([...draft.lines.map(l=>l.sheet),...(draft.completionSheets||[])])];
 const a1=(name,range)=>"'"+name.replace(/'/g,"''")+"'!"+range;
 const records=[LOSS3.log,LOSS_LEDGER,PERIOD_STATUS];
 const ranges=[...records.map(name=>a1(name,'A1')),...names.map(name=>a1(name,'B:G'))];
 const fields=loss3InputFields_();
 let result=parallel;
 if(!result&&typeof loss3StoredGrid_==='function'&&typeof UrlFetchApp!=='undefined'){
  try{result=loss3StoredGrid_(ranges,fields);}
  catch(error){/* The same typed request can use the advanced service. */}
 }
 try{if(!result)result=api.get(LOSS3.inventory,{ranges,fields});}
 catch(error){
  // Workbooks without the optional journal or status tab still use the
  // existing native creation/validation path. Do not mask service failures.
  const book=SpreadsheetApp.openById(LOSS3.inventory);
  if(!book.getSheetByName(LOSS3.log)||!book.getSheetByName(PERIOD_STATUS))return;
  throw error;
 }
 const tabs=new Map((result.sheets||[]).map(sh=>[sh.properties.title,sh]));
 const incomplete='耗損資料來源未完整讀取，請重新預覽';
 if(tabs.size!==ranges.length||records.some(name=>!tabs.has(name)))throw Error(incomplete);
 const ref=name=>{
  const id=tabs.get(name)?.properties.sheetId;
  if(!Number.isInteger(id))throw Error(incomplete);
  return {getSheetId:()=>id};
 };
 // Fall back for oversized or extended sheets instead of silently clipping
 // records outside the schema (including rows with a missing date).
 const limits=[[10000,14],[10000,11],[10000,6]];
 if(records.some((name,i)=>{
  const p=tabs.get(name).properties.gridProperties;
  return !p||p.rowCount>limits[i][0]||p.columnCount>limits[i][1];
 }))return;
 const sheets=new Map();
 for(const name of names){
  const tab=tabs.get(name),grid=tab?.data?.[0];
  if(!tab||tab.properties.sheetId!==sources.find(s=>s.name===name)?.gid||
     tab.data?.length!==1||grid.startRow||grid.startColumn!==1||!grid.rowData)throw Error(incomplete);
  if(tab.properties.gridProperties.rowCount>10000)return;
  const values=[],formulas=[];
  for(const {values:cells=[]} of grid.rowData){
   const row=[''],guards=[''];
   for(let j=0;j<6;j++){
    const cell=cells[j],v=cell?.effectiveValue;
    const date=['DATE','TIME','DATE_TIME'].includes(cell?.effectiveFormat?.numberFormat?.type);
    if((j===0||j===2)&&(date||v?.errorValue))return; // native identity conversion
    row.push(date||v?.errorValue?'':v?.stringValue??v?.numberValue??v?.boolValue??'');
    guards.push(cell?.userEnteredValue?.formulaValue||'');
   }
   values.push(row);formulas.push(guards);
  }
  if(values.length<2)throw Error(incomplete);
  erpSupplierHeaders_(name,values);
  sheets.set(name,{tab:ref(name),values,formulas});
 }
 if(parallel)return loss3Records_(parallel.values,sheets,ref);
 const request=records.map((name,i)=>a1(name,['A:N','A:K','A:F'][i]));
 const {valueRanges}=api.Values.batchGet(LOSS3.inventory,{
  ranges:request,valueRenderOption:'UNFORMATTED_VALUE',dateTimeRenderOption:'FORMATTED_STRING'
 });
 if(valueRanges?.length!==records.length)throw Error(incomplete);
 return loss3Records_(valueRanges.map(r=>r.values||[]),sheets,ref);
}
function loss3Records_([history,entries,states],sheets,ref){
 if(history[0]?.slice(0,2).join('|')!=='版本ID|交易JSON_V3')throw Error('交易紀錄表頭異常');
 if(entries[0]?.slice(0,11).join('|')!==LOSS_LEDGER_HEADERS.join('|'))throw Error('每日耗損明細表頭已變更');
 if(states[0]?.slice(0,6).join('|')!==PERIOD_HEADERS.join('|'))throw Error('耗損登錄狀態欄位已變更');
 // A legacy typed date may be formatted according to the spreadsheet locale.
 if([entries,states].some(rows=>rows.slice(1).some(r=>r[0]&&!/^\d{4}-\d{2}-\d{2}$/.test(r[0]))))return;
 const ledger={sh:ref(LOSS_LEDGER),latest:lossLedgerIndex_(entries.slice(1))};
 const status={sh:ref(PERIOD_STATUS),rows:states.slice(1).filter(r=>r.some(x=>x!==''))};
 return {sheets,log:ref(LOSS3.log),events:history.slice(1).map(r=>JSON.parse(r[1])),ledger,status,
  recordCounts:[history.length,entries.length,states.length]};
}
function loss3NativeInputs_(){
 const ss=SpreadsheetApp.openById(LOSS3.inventory),log=ss.getSheetByName(LOSS3.log);
 const last=log?.getLastRow()||0;
 if(log&&log.getRange(1,1,1,2).getValues()[0].join('|')!=='版本ID|交易JSON_V3')throw Error('交易紀錄表頭異常');
 const events=last>1?log.getRange(2,1,last-1,2).getValues().map(r=>JSON.parse(r[1])):[];
 return {ss,log,events,sheets:new Map(),ledger:lossLedgerRead_(ss)};
}
function loss3Read_(input){
 loss3Actor_();
 let parallel;
 try{parallel=loss3ParallelSnapshot_(input);}catch{/* A changed layout or unavailable transport requires full live validation. */}
 if(parallel)return loss3Plan_(parallel.draft,parallel.sources,parallel.inputs);
 const sources=erpOrderSources_(),draft=loss3Draft_(input,sources);
 const inputs=loss3BatchInputs_(draft,sources)||loss3NativeInputs_();
 return loss3Plan_(draft,sources,inputs);
}
function loss3Plan_(draft,sources,inputs){
 const {ss,log,ledger,events,sheets,status}=inputs;
 const rows=draft.lines.map(l=>{
  let sh=sheets.get(l.sheet);if(!sh){const tab=ss.getSheetByName(l.sheet);if(!tab)throw Error('找不到庫存分頁：'+l.sheet);const range=tab.getDataRange();sh={tab,values:range.getValues(),formulas:range.getFormulas()};sheets.set(l.sheet,sh);}
  const v=sh.values;if(v[0][1]!=='編號'||v[0][3]!=='藥品名稱'||v[1][6]!=='未拆封')throw Error('庫存欄位已變更');
  const matches=v.map((r,i)=>({r,i})).filter(x=>x.i>=2&&String(x.r[1]).trim()===l.code.trim());if(matches.length!==1||String(matches[0].r[3]).trim()!==l.name.trim())throw Error(l.code+' '+l.name+'：編號或名稱不符，請重新讀取庫存表');
  const {r,i}=matches[0];if(sh.formulas[i]?.[6]||sh.formulas[i]?.[5])throw Error(l.name+'：庫存或更新日期是公式，停止覆寫');
  const key=JSON.stringify([draft.date,l.sheet,l.code.trim()]),entry=ledger.latest.get(key),prior=events.filter(e=>e.key===key),last=prior[prior.length-1];
  if(entry?.error)throw Error(l.name+'：'+entry.error);
  if(entry&&entry.name!==l.name.trim())throw Error(l.name+'：明細藥名不符');
  const before=entry?.total??0,revision=entry?.revision??0;LossCumulative.lossUnits(before);LossCumulative.lossUnits(r[6]);
  if(last&&(last.total!==before||last.name!==l.name.trim()||last.revision!==revision))throw Error(l.name+'：明細與入帳紀錄不一致，請先核對');
  return {key,sheet:l.sheet,sheetId:sh.tab.getSheetId(),row:i,code:l.code.trim(),name:l.name.trim(),date:draft.date,before,total:l.total,stock:r[6],revision,reason:l.reason||draft.reason||''};
 });
 const plan=LossCumulative.planCumulative(rows,draft.reason);
 const completion=draft.completionSheets?periodLossCompletion_(ss,ledger,draft,plan,sources,inputs):null;
 return {ss,log,ledger,draft,plan,completion,status,sources,recordCounts:inputs.recordCounts,
  token:loss3Hash_({draft,rows,...(completion?{completion:completion.states.map(r=>[r.sheet,r.fingerprint,r.afterFingerprint])}:{})})};
}
function lossV3Preview(input){const s=loss3Read_(input);return {token:s.token,lines:s.plan,count:s.plan.filter(r=>r.delta!==0).length,completion:s.completion?.states||[]};}
function lossV3Commit(input,token,withReadback=false){
 if(!token)throw Error('請先預覽');const lock=LockService.getScriptLock();if(!lock.tryLock(30000))throw Error('另一筆耗損正在處理，請重新預覽');
 try{const s=loss3Read_(input);
 if(s.token!==token){
  // Only this explicit pre-write rejection permits restoring a fresh draft.
  // Keep throwing for older clients that interpret any reply as success.
  if(withReadback&&s.draft.reportLossConflict===true)return {rejected:'LOSS_PREVIEW_CHANGED',written:false};
  throw Error('雲端資料已變動，請重新預覽後再確認');
 }
 const changes=s.plan.filter(r=>r.delta!==0),requests=[],actor=loss3Actor_(),time=new Date().toISOString();
 if(changes.length){const id=s.log?s.log.getSheetId():LOSS3.logId;if(!s.log){requests.push({addSheet:{properties:{sheetId:id,title:LOSS3.log,gridProperties:{rowCount:1000,columnCount:14,frozenRowCount:1}}}});['版本ID','交易JSON_V3','日期','分頁','編號','藥名','原累計','新累計','差額','入帳後庫存','原因','經手人','帳號','時間'].forEach((h,c)=>requests.push(loss3Cell_(id,0,c,h)));}
 for(const r of changes){const guard='loss_v3_'+loss3Hash_([r.key,r.revision+1]);requests.push({addNamedRange:{namedRange:{namedRangeId:guard,name:guard,range:{sheetId:id,startRowIndex:0,endRowIndex:1,startColumnIndex:0,endColumnIndex:1}}}},loss3Cell_(r.sheetId,r.row,6,r.stockAfter),loss3Cell_(r.sheetId,r.row,5,Utilities.formatDate(new Date(),'Asia/Taipei','yyyy-MM-dd')));}
 requests.push({appendCells:{sheetId:id,rows:changes.map(r=>({values:[{userEnteredValue:{stringValue:loss3Hash_([r.key,r.revision+1])}},{userEnteredValue:{stringValue:JSON.stringify({...r,revision:r.revision+1,actor,operator:s.draft.actor||'',time})}},...[r.date,r.sheet,r.code,r.name,r.before,r.total,r.delta,r.stockAfter,r.reason,s.draft.actor||'',actor,time].map(v=>({userEnteredValue:typeof v==='number'?{numberValue:v}:{stringValue:String(v||'')}}))]})),fields:'userEnteredValue'}});
 requests.push(lossLedgerAppend_(s.ledger.sh,lossLedgerRows_(changes,s.draft.actor||actor,time)));
 if(typeof periodInvalidations_==='function')requests.push(...periodInvalidations_(s.ss,changes,s.draft.actor||actor,time,s.status));
 }
 // Completion and stock/ledger changes succeed or fail in the same Sheets batch.
 if(s.completion)requests.push(...periodLossCompletionRequests_(s.completion,s.draft.actor,time));
 const verify=withReadback&&typeof loss3CommitReadback_==='function';
 if(verify&&requests.length&&!s.recordCounts){
  const status=s.completion?.sh||s.ss.getSheetByName(PERIOD_STATUS);
  s.status={sh:status};
  // A newly created journal has one header row before its first append.
  s.recordCounts=[s.log?.getLastRow()||1,s.ledger.sh.getLastRow(),status?.getLastRow()||0];
 }
 if(requests.length)Sheets.Spreadsheets.batchUpdate({requests},LOSS3.inventory);
 let warning='';
 if(changes.length)try{
  // SpreadsheetApp can still return the old ledger just after the Sheets batch.
  const posted=new Map(s.ledger.latest);
  for(const r of changes)posted.set(r.key,{name:r.name,total:r.total});
  loss3RefreshPosted_(s.draft.date,[...new Set(changes.map(r=>r.sheet))],posted);
 }catch(e){warning='耗損表顯示尚未更新，請按「載入已入帳耗損」。';}
 const readback=verify?loss3CommitReadback_(s,requests):null;
 return {count:changes.length,message:(changes.length?'已完成 '+changes.length+' 項差額入帳。':'累計相同，沒有重複扣庫。')+(s.completion?'正常品項已一併完成登錄；待核對品項保留。':''),warning,...(readback?{readback}:{})};
 }catch(e){throw Error(e.message+'；若連線中斷，請重新預覽核對，勿手動重扣。');}finally{lock.releaseLock();}
}
function loss3SourceDraft_(){const ss=SpreadsheetApp.openById(LOSS3.source),lines=[];let date;for(const name of loss3Names_()){const sh=ss.getSheetByName(name);if(!sh)continue;const v=sh.getDataRange().getValues();if(v[1][3]!=='當日累計耗損')throw Error(name+'：尚未完成V3欄位設定');for(let r=2;r<v.length;r++){if(v[r][3]==='')continue;const dt=loss3Date_(v[0][3]);if(loss3Date_(v[0][4])!==dt)throw Error(name+'：日期已切換，請先清除舊輸入並載入所選日期');if(date&&dt!==date)throw Error('本批各分頁日期必須一致');date=dt;lines.push({sheet:name,code:String(v[r][1]).trim(),name:String(v[r][2]).trim(),total:v[r][3],reason:String(v[r][6]||'')});}}return {kind:'tcm-loss-cumulative',version:3,date:date||Utilities.formatDate(new Date(),'Asia/Taipei','yyyy-MM-dd'),lines};}
function lossV3ReadOnlyCheck(){loss3Actor_();const d=loss3SourceDraft_(),result=d.lines.length?lossV3Preview(d):{count:0,lines:[],message:'V3 已就緒，未填數量；沒有寫入庫存'};console.log(JSON.stringify(result));return result;}
// Compatibility for existing buttons. Old V2 additive calls are deliberately disabled.
function lossV2ReadOnlyCheck(){return lossV3ReadOnlyCheck();}
function syncLossToInventory(){throw Error('已升級當日累計版，請重新開啟預覽確認');}
function openCuteConfirmDialog(){loss3Actor_();SpreadsheetApp.getUi().showModalDialog(HtmlService.createHtmlOutput(loss3Html_(JSON.stringify(loss3SourceDraft_()))).setWidth(780).setHeight(620),'每日耗損｜當日累計');}
function loss3RefreshPosted_(date,names=loss3Names_(),posted){
 const src=SpreadsheetApp.openById(LOSS3.source);
 const latest=posted||lossLedgerRead_(SpreadsheetApp.openById(LOSS3.inventory)).latest;
 for(const name of names){
  const sh=src.getSheetByName(name);if(!sh)continue;
  const [[selected],[inputLabel,postedLabel]]=sh.getRange(1,4,2,2).getValues();
  // Older input sheets use E for corrections. Never write their cells as a V3 display.
  if(inputLabel!=='當日累計耗損'||postedLabel!=='已入帳耗損'){
   if(posted)continue;
   throw Error(name+'：尚未完成V3欄位設定');
  }
  if(loss3Date_(selected)!==date)continue;
  const count=Math.max(1,sh.getLastRow()-2),range=sh.getRange(3,5,count,1);
  if(range.getFormulas().some(r=>r[0])||sh.getRange('E1').getFormula())throw Error('耗損輸入表顯示欄含公式，保留原公式');
  const values=sh.getRange(3,2,count,2).getValues().map(r=>{
   if(!r[0]&&!r[1])return [''];
   const e=latest.get(JSON.stringify([date,name,String(r[0]).trim()]));
   return [e?.error||e&&e.name!==String(r[1]).trim()?'待核對':e?.total??0];
  });
  range.setValues(values);sh.getRange('E1').setValue(date);
 }
}
function lossV3LoadDate(){loss3Actor_();const sh=SpreadsheetApp.getActiveSheet();if(!loss3Names_().includes(sh.getName()))throw Error('請先選擇藥品分頁');const date=loss3Date_(sh.getRange('D1').getValue());if(String(sh.getRange('E1').getDisplayValue())!==date&&sh.getRange(3,4,sh.getLastRow()-2,1).getValues().some(r=>r[0]!=='')){SpreadsheetApp.getUi().alert('切換日期前請先核對並清除 D 欄舊輸入，避免把前一天數量當成今日累計。');return;}loss3RefreshPosted_(date,[sh.getName()]);}
function lossV3CreateDate(){loss3Actor_();const sh=SpreadsheetApp.getActiveSheet();if(!loss3Names_().includes(sh.getName()))throw Error('請先選擇藥品分頁');const date=loss3Date_(sh.getRange('D1').getValue());if(date>Utilities.formatDate(new Date(),'Asia/Taipei','yyyy-MM-dd'))throw Error('不可建立未來日期');const lock=LockService.getScriptLock();lock.waitLock(30000);try{loss3EnsureDate_(date,[sh.getName()]);loss3RefreshPosted_(date,[sh.getName()]);}finally{lock.releaseLock();}}
function loss3EnsureDate_(date,names=loss3Names_()){loss3Date_(date);lossLedgerRead_(SpreadsheetApp.openById(LOSS3.inventory));return {prepared:true};}
function onOpen(){SpreadsheetApp.getUi().createMenu('💊 庫存管理系統').addItem('① 載入已入帳耗損','lossV3LoadDate').addItem('② 預覽累計並確認差額','openCuteConfirmDialog').addItem('匯入網站耗損清單','lossV3OpenImport').addToUi();}
function lossV3OpenImport(){loss3Actor_();SpreadsheetApp.getUi().showModalDialog(HtmlService.createHtmlOutput(loss3Html_('')).setWidth(780).setHeight(620),'匯入累計耗損');}
function loss3Html_(payload){return '<!doctype html><meta charset="utf-8"><style>body{font:16px system-ui;color:#174c41;background:#f6f6ef;padding:24px}textarea{width:95%;height:85px;font-size:16px}button{min-height:44px;font:inherit;padding:12px 20px;margin:8px;border:0;border-radius:8px;background:#205c4c;color:white}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:white;padding:20px}button:disabled{opacity:.5}</style><h2>每日耗損｜當日累計</h2><p>耗損以整瓶計算，不接受小數。相同數量不重扣；增加只扣差額；調低或歸零須填更正原因。</p><label id="draft-label">耗損清單<textarea id="draft"></textarea></label><button id="preview">預覽累計</button><pre id="result">先預覽，再確認入帳。</pre><button id="commit" disabled>確認差額入帳</button><script>const draft=document.getElementById("draft"),out=document.getElementById("result"),p=document.getElementById("preview"),b=document.getElementById("commit");draft.value='+JSON.stringify(payload).replace(/</g,'\\u003c')+';document.getElementById("draft-label").hidden=!!draft.value;let token,reviewed;draft.oninput=()=>{b.disabled=true;};p.onclick=()=>{b.disabled=true;p.disabled=true;reviewed=draft.value;out.textContent="正在核對雲端…";const readPreview=()=>{google.script.run.withSuccessHandler(r=>{token=r.token;out.textContent=r.lines.map(x=>x.date+" "+x.sheet+" "+x.code+" "+x.name+"：已入帳 "+x.before+" → 累計 "+x.total+"；"+(x.delta>=0?"扣除 ":"加回 ")+Math.abs(x.delta)+" 瓶；庫存 "+x.stock+" → "+x.stockAfter+(x.reason?"；原因："+x.reason:"")).join("\\n");b.disabled=false;p.disabled=false;}).withFailureHandler(e=>{out.textContent=e.message;p.disabled=false;}).lossV3Preview(reviewed);};google.script.run.withSuccessHandler(readPreview).withFailureHandler(e=>{out.textContent=e.message;p.disabled=false;}).lossV3PrepareDate(reviewed);};b.onclick=()=>{b.disabled=true;p.disabled=true;google.script.run.withSuccessHandler(r=>{out.textContent=r.message+" "+r.warning;p.disabled=false;}).withFailureHandler(e=>{out.textContent=e.message;p.disabled=false;}).lossV3Commit(reviewed,token);};</script>';}

function lossV3PrepareDate(input){loss3Actor_();const d=loss3Draft_(input),lock=LockService.getScriptLock();lock.waitLock(30000);try{loss3EnsureDate_(d.date,[...new Set(d.lines.map(l=>l.sheet))]);}finally{lock.releaseLock();}return {prepared:true};}
