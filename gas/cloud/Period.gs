const LossPeriod=(function(){
// Calendar days are resolved in UTC after the caller supplies the Taipei date.
function periodDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw Error('請使用完整日期 yyyy-mm-dd');
  const timestamp = Date.parse(value + 'T00:00:00Z');
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== value) throw Error('統計日期無效');
  return timestamp;
}

function lossPeriod({days, includeToday, start, end} = {}, todayISO) {
  if (start !== undefined || end !== undefined) {
    const first = periodDate(start), last = periodDate(end), today = periodDate(todayISO);
    if (last < first) throw Error('結束日期不可早於開始日期');
    if (last > today) throw Error('結束日期不可晚於今天');
    const count = (last - first) / 86400000 + 1;
    if (count > 3660) throw Error('統計期間不可超過 3660 天');
    const dates = Array.from({length:count}, (_,i)=>new Date(first+i*86400000).toISOString().slice(0,10));
    return {days:count,includeToday:end===todayISO,start,end,dates,range:true,label:'自訂期間耗損量'};
  }
  if (!['number', 'string'].includes(typeof days) || String(days).trim() === '') throw Error('請輸入統計天數');
  const count = Number(days);
  if (!Number.isInteger(count) || count < 1 || count > 3660) throw Error('統計天數須為 1 至 3660 的整數');
  if (typeof includeToday !== 'boolean') throw Error('請確認是否包含今天');
  const endTime = periodDate(todayISO) - (includeToday ? 0 : 86400000);
  const dates = Array.from({length: count}, (_, index) => new Date(endTime - (count - 1 - index) * 86400000).toISOString().slice(0, 10));
  return {days: count, includeToday, start: dates[0], end: dates[count - 1], dates, label: `近 ${count} 天耗損量`};
}

// Each value is the final cumulative total for that day, never an audit revision.
// Completion is source-wide: a recorded number alone does not confirm the day.
function summarizeLossPeriod({dates, rows, completedDates = []}) {
  if (!Array.isArray(dates) || !dates.length || new Set(dates).size !== dates.length) throw Error('統計日期不可空白或重複');
  dates.forEach(periodDate);
  if (!Array.isArray(rows) || !Array.isArray(completedDates)) throw Error('耗損統計資料格式不符');
  const completed = new Set(completedDates);
  return rows.map(row => {
    const missingDates = dates.filter(date => !completed.has(date));
    let total = 0, error = '';
    for (const date of dates) {
      if (row.errors?.[date]) {
        error = `${date}：${row.errors[date]}`;
        break;
      }
      const value = row.values?.[date];
      if (value === null || value === undefined) continue;
      if (!Number.isSafeInteger(value) || value < 0) {
        error = `${date}：每日耗損須為非負整數，請核對原表`;
        break;
      }
      total += value;
      if (!Number.isSafeInteger(total)) {
        error = '期間耗損量超出可計算範圍';
        break;
      }
    }
    return {...row, total: error ? null : total, missingDates, complete: !error && missingDates.length === 0, error};
  });
}

return {lossPeriod,summarizeLossPeriod};})();
const PERIOD_SETTINGS='訂貨統計設定',PERIOD_STATUS='耗損登錄狀態';
const PERIOD_HEADERS=['日期','廠商／類別','登錄狀態','經手人','更新時間','資料指紋'];
function periodToday_(){return Utilities.formatDate(new Date(),'Asia/Taipei','yyyy-MM-dd');}
function periodSettings_(ss){
 const sh=ss.getSheetByName(PERIOD_SETTINGS);if(!sh)throw Error('請先建立訂貨統計設定工作表');
 const v=sh.getRange(1,1,6,2).getValues();if(v[1][0]!=='擷取天數'||v[2][0]!=='包含今天')throw Error('訂貨統計設定欄位已變更');
 return {days:v[1][1],includeToday:v[2][1]};
}
function periodStatusRows_(ss){const sh=ss.getSheetByName(PERIOD_STATUS);if(!sh)throw Error('請先建立耗損登錄狀態工作表');if(sh.getLastRow()>30000)throw Error('登錄狀態紀錄過多，請先封存');const v=sh.getDataRange().getValues();if(v[0].slice(0,6).join('|')!==PERIOD_HEADERS.join('|'))throw Error('耗損登錄狀態欄位已變更');return {sh,rows:v.slice(1).filter(r=>r.some(x=>x!==''))};}
function periodEvents_(ss,dates){const latest=new Map(),log=ss.getSheetByName(LOSS3.log);if(!log)return latest;if(log.getLastRow()>30000)throw Error('耗損紀錄過多，請先封存');if(log.getRange(1,1,1,2).getValues()[0].join('|')!=='版本ID|交易JSON_V3')throw Error('耗損紀錄欄位異常');if(log.getLastRow()>1)for(const r of log.getRange(2,2,log.getLastRow()-1,1).getValues()){if(!r[0])continue;const e=JSON.parse(r[0]);if(!dates||dates.includes(e.date))latest.set(JSON.stringify([e.date,e.sheet,e.code]),e);}return latest;}
// One raw range read per supplier, never aggregate weekly subtotal columns or audit snapshots.
function periodLegacySnapshot_(ss,source,dates,events){
 const sh=ss.getSheetByName(source.name);if(!sh||sh.getLastRow()>10000||sh.getLastColumn()>2000)throw Error('來源範圍異常');
 const range=sh.getDataRange(),v=range.getValues(),f=range.getFormulas(),columns={},badHeaders=[];
 for(let c=13;c<(v[0]||[]).length;c++){if(!/^[一二三四五六日]$/.test(String(v[1]?.[c])))continue;let d;try{d=loss3Date_(v[0][c]);}catch{badHeaders.push(c+1);continue;}if(dates.includes(d))(columns[d]||(columns[d]=[])).push(c);}
 const counts=new Map();for(const r of v.slice(2)){const code=String(r[1]||'').trim();if(code)counts.set(code,(counts.get(code)||0)+1);}
 const rows=v.slice(2).filter(r=>String(r[3]||'').trim()).map(r=>({sheet:source.name,code:String(r[1]||'').trim(),name:String(r[3]).trim(),values:{},errors:{}}));
 let idx=0;for(let i=2;i<v.length;i++){if(!String(v[i][3]||'').trim())continue;const row=rows[idx++];for(const date of dates){const cols=columns[date]||[],event=events.get(JSON.stringify([date,source.name,row.code]));let error='';let value=null;
 if(!row.code||counts.get(row.code)!==1)error='編號缺少或重複';else if(badHeaders.length)error='日期標題格式待核對';else if(cols.length>1)error=date+' 日期欄重複';else if(cols.length===1){const c=cols[0],raw=v[i][c];if(f[i]?.[c])error=date+' 每日欄不可為公式';else if(raw===''||raw==null)value=null;else if(Number.isInteger(raw)&&raw>=0&&raw<=1000000)value=raw;else error=date+' 耗損格式待核對';}
 if(event&&(event.name!==row.name||event.total!==(value??0)))error=date+' 每日欄與入帳紀錄不一致';row.values[date]=value;if(error)row.errors[date]=error;
 }}
 const fingerprints={};for(const d of dates)fingerprints[d]=loss3Hash_([source.gid,d,columns[d]||[],rows.map(r=>[r.code,r.name,r.values[d],r.errors[d]||'',events.get(JSON.stringify([d,source.name,r.code]))?.revision||0])]);
 return {rows,fingerprints};
}
// The daily grid needs dates and formula guards, but not styles on thousands
// of empty rows. Get effective row bounds for all suppliers in one light read.
function periodInventoryGrids_(ss,sources,{daily=false,sheet}={}){
 const result=new Map();
 if(!sources.length)return result;
 const titles=sources.map(({name})=>"'"+name.replace(/'/g,"''")+"'!");
 let bounds;
 if(daily){
  const {valueRanges}=Sheets.Spreadsheets.Values.batchGet(LOSS3.inventory,{
   ranges:titles.map(title=>title+'B:G'),valueRenderOption:'UNFORMATTED_VALUE'
  });
  if(valueRanges?.length!==sources.length)throw Error('庫存品項來源未完整讀取');
  bounds=valueRanges.map(range=>{
   const last=range.values?.length||0;
   if(last<2)throw Error('庫存品項來源未完整讀取');
   if(last>10000)throw Error('來源範圍異常');
   return last;
  });
 }
 const ranges=sources.flatMap(({name},i)=>{
  const last=bounds?.[i],headersOnly=sheet&&name!==sheet;
  const columns=daily?['B1:B'+last,'D1:D'+last,'E1','F1:G'+last]:
   [headersOnly?'B1':'B:B',headersOnly?'D1':'D:D','E1','F1:G2'];
  return columns.map(range=>titles[i]+range);
 });
 const fields='sheets(properties(sheetId,gridProperties(rowCount)),data(startRow,startColumn,rowData(values(formattedValue,effectiveValue'+(daily?',userEnteredValue(formulaValue),effectiveFormat(numberFormat(type))':'')+'))))';
 const inventory=Sheets.Spreadsheets.get(LOSS3.inventory,{ranges,fields});
 const grids=new Map((inventory.sheets||[]).map(sh=>[sh.properties.sheetId,sh]));
 for(const source of sources){
  const grid=grids.get(source.gid),byColumn=new Map((grid?.data||[]).filter(g=>!g.startRow).map(g=>[g.startColumn,g.rowData||[]]));
  if([1,3,4,5].some(c=>!byColumn.has(c)))throw Error(source.name+' 庫存品項來源未完整讀取');
  let count=Math.max(...[...byColumn.values()].map(rows=>rows.length));
  if((!sheet||source.name===sheet)&&grid.properties.gridProperties?.rowCount>10000){
   const last=ss.getSheetByName(source.name).getLastRow();
   if(last>10000)throw Error('來源範圍異常');
   count=Math.min(count,Math.max(2,last));
  }
  if(count>10000)throw Error('來源範圍異常');
  const cell=(row,col,offset=0)=>byColumn.get(col)[row]?.values?.[offset];
  const display=c=>c?.formattedValue??'';
  const raw=c=>c?.effectiveValue?.stringValue??c?.effectiveValue?.numberValue??c?.effectiveValue?.boolValue??display(c);
  const rows=Array.from({length:daily?count:2},(_,i)=>['',display(cell(i,1)),'',display(cell(i,3)),display(cell(i,4)),'',display(cell(i,5,1))]);
  erpSupplierHeaders_(source.name,rows);
  if(sheet&&source.name!==sheet)continue;
  // Sheets represents dates as numbers. Only numeric IDs or names need the
  // native date conversion used for completion fingerprints.
  const numeric=!daily&&[1,3].some(col=>byColumn.get(col).some(row=>row?.values?.[0]?.effectiveValue?.numberValue!==undefined));
  const values=numeric?ss.getSheetByName(source.name).getRange(1,1,count,4).getValues():
   Array.from({length:count},(_,i)=>['',raw(cell(i,1)),'',raw(cell(i,3))]);
  result.set(source.gid,{values,rows,cell});
 }
 return result;
}
function periodSnapshot_(ss,source,dates,ledger,values){return values?lossLedgerSnapshotRows_(values,source,dates,ledger):lossLedgerSnapshot_(ss,source,dates,ledger);}
// Identity exceptions remain unresolved; only eligible items may be confirmed.
function periodCompletionState_(snap,date,prior){
 const pending=snap.rows.filter(r=>r.errors[date]==='編號缺少或重複');
 const eligible=snap.rows.filter(r=>r.errors[date]!=='編號缺少或重複');
 const error=!eligible.length?'全部品項待核對，沒有可完成的品項':eligible.find(r=>r.errors[date])?.errors[date]||'';
 const status=pending.length?'部分完成':'已完成';
 const eligibleComplete=!error&&!!prior&&prior[2]===status&&prior[5]===snap.fingerprints[date];
 return {fingerprint:snap.fingerprints[date],error,eligibleCount:eligible.length,pendingCount:pending.length,pendingItems:pending.map(r=>({code:r.code,name:r.name,reason:r.errors[date]})),eligibleComplete,complete:eligibleComplete&&!pending.length,partial:eligibleComplete&&pending.length>0,status:eligibleComplete?status:prior?'待重新確認':'尚未完成'};
}
function periodRead_(input){const lock=LockService.getScriptLock();if(!lock.tryLock(30000))throw Error('其他交易處理中，請稍後更新統計');try{return periodReadUnlocked_(input);}finally{lock.releaseLock();}}
function periodReadUnlocked_(input){
 const ss=SpreadsheetApp.openById(LOSS3.inventory),settings=periodSettings_(ss),period=LossPeriod.lossPeriod(input||settings,periodToday_()),sources=erpOrderSources_(ss,false);
 const inventory=periodInventoryGrids_(ss,sources),events=lossLedgerRead_(ss),status=periodStatusRows_(ss),latest=new Map();
 for(const r of status.rows)latest.set(JSON.stringify([loss3Date_(r[0]),r[1]]),r);
 const rows=[],completion={};for(const source of sources){const snap=periodSnapshot_(ss,source,period.dates,events,inventory.get(source.gid).values),completed=[];completion[source.name]=period.dates.map(date=>{const state=periodCompletionState_(snap,date,latest.get(JSON.stringify([date,source.name])));if(state.eligibleComplete)completed.push(date);return {date,...state};});rows.push(...LossPeriod.summarizeLossPeriod({dates:period.dates,rows:snap.rows,completedDates:completed}).map(({sheet,code,name,total,complete,error})=>({sheet,code,name,total,complete,error})));}
 return {settings,period,rows,completion,readAt:new Date().toISOString()};
}
function periodSaveSettings_(input){if(input&&(input.start!==undefined||input.end!==undefined))throw Error("固定日期僅供本次查詢，共用預設請使用近幾天");const period=LossPeriod.lossPeriod(input,periodToday_()),lock=LockService.getScriptLock();if(!lock.tryLock(30000))throw Error('其他操作處理中');try{const ss=SpreadsheetApp.openById(LOSS3.inventory);periodSettings_(ss);const sh=ss.getSheetByName(PERIOD_SETTINGS);sh.getRange('B2:B3').setValues([[period.days],[period.includeToday]]);SpreadsheetApp.flush();const saved=periodSettings_(ss);if(saved.days!==period.days||saved.includeToday!==period.includeToday)throw Error('設定讀回不一致');return saved;}finally{lock.releaseLock();}}
function periodAppend_(sh,values){return {appendCells:{sheetId:sh.getSheetId(),rows:values.map(row=>({values:row.map(v=>({userEnteredValue:{stringValue:String(v)}}))})),fields:'userEnteredValue'}};}
function periodComplete_(input){
 const date=loss3Date_(input?.date),actor=String(input?.actor||'').trim();if(date>periodToday_()||!actor||actor.length>80||input?.confirmBlankZero!==true)throw Error('請確認日期、經手人與空白代表零耗損');
 const lock=LockService.getScriptLock();if(!lock.tryLock(30000))throw Error('其他交易處理中，請重新核對');try{
 const ss=SpreadsheetApp.openById(LOSS3.inventory),source=erpOrderSources_().find(s=>s.name===input.sheet);if(!source)throw Error('廠商分類不存在');
 const snap=periodSnapshot_(ss,source,[date],lossLedgerRead_(ss));
 const {sh,rows}=periodStatusRows_(ss),prior=rows.filter(r=>loss3Date_(r[0])===date&&r[1]===source.name).pop();
 const state=periodCompletionState_(snap,date,prior);if(state.error)throw Error('每日資料待核對：'+state.error);
 if(input.fingerprint!==snap.fingerprints[date])throw Error('資料已變更，請重新讀取後確認完成');
 if(state.pendingCount&&input.confirmPartial!==true)throw Error('請確認仍有 '+state.pendingCount+' 筆待核對，僅完成正常品項');
 if(!state.eligibleComplete)Sheets.Spreadsheets.batchUpdate({requests:[periodAppend_(sh,[[date,source.name,state.pendingCount?'部分完成':'已完成',actor,new Date().toISOString(),snap.fingerprints[date]]])]},LOSS3.inventory);
 return {date,sheet:source.name,...periodCompletionState_(snap,date,[date,source.name,state.pendingCount?'部分完成':'已完成',actor,'',snap.fingerprints[date]])};
 }finally{lock.releaseLock();}
}
function periodDay_(input){const date=loss3Date_(input?.date);if(date>periodToday_())throw Error('不能讀取未來日期');const lock=LockService.getScriptLock();if(!lock.tryLock(30000))throw Error('其他交易處理中');try{const ss=SpreadsheetApp.openById(LOSS3.inventory),source=erpOrderSources_().find(s=>s.name===input.sheet);if(!source)throw Error('廠商分類不存在');const snap=periodSnapshot_(ss,source,[date],lossLedgerRead_(ss)),{rows}=periodStatusRows_(ss),prior=rows.filter(r=>loss3Date_(r[0])===date&&r[1]===source.name).pop();return {date,sheet:source.name,...periodCompletionState_(snap,date,prior)};}finally{lock.releaseLock();}}
// Called from the existing atomic loss batch. No-op retries do not invalidate completion.
function periodInvalidations_(ss,changes,actor,time){const sh=ss.getSheetByName(PERIOD_STATUS);if(!sh)return [];periodStatusRows_(ss);const seen=new Set(),rows=[];for(const r of changes){const key=JSON.stringify([r.date,r.sheet]);if(seen.has(key))continue;seen.add(key);rows.push([r.date,r.sheet,'待重新確認',actor,time,'']);}return rows.length?[periodAppend_(sh,rows)]:[];}

// Preview the full classification, including untouched items. Predict the fingerprint
// from the exact ledger revisions in this batch, never from a later unreviewed read.
function periodLossCompletion_(ss,ledger,draft,plan){
 const date=draft.date,sources=erpOrderSources_(),status=periodStatusRows_(ss),projected={...ledger,latest:new Map(ledger.latest)};
 for(const r of plan.filter(r=>r.delta!==0))projected.latest.set(r.key,{...r,revision:r.revision+1,error:''});
 const states=draft.completionSheets.map(name=>{
  const source=sources.find(s=>s.name===name);if(!source)throw Error('廠商分類不存在');
  const snap=periodSnapshot_(ss,source,[date],ledger),prior=status.rows.filter(r=>loss3Date_(r[0])===date&&r[1]===name).pop(),state=periodCompletionState_(snap,date,prior);
  if(state.error)throw Error(name+'：'+state.error);
  const after=periodSnapshot_(ss,source,[date],projected),edited=new Set(plan.filter(r=>r.sheet===name).map(r=>r.code));
  return {sheet:name,date,...state,afterFingerprint:after.fingerprints[date],blankZeroCount:snap.rows.filter(r=>!r.errors[date]&&!edited.has(r.code)&&r.values[date]===null).length,retainedCount:snap.rows.filter(r=>!r.errors[date]&&!edited.has(r.code)&&r.values[date]!==null).length};
 });
 return {sh:status.sh,states};
}
function periodLossCompletionRequests_(completion,actor,time){
 const rows=completion.states.filter(s=>!s.eligibleComplete||s.fingerprint!==s.afterFingerprint).map(s=>[s.date,s.sheet,s.pendingCount?'部分完成':'已完成',actor,time,s.afterFingerprint]);
 return rows.length?[periodAppend_(completion.sh,rows)]:[];
}
