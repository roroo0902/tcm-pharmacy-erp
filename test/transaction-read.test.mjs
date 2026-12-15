import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createHash} from 'node:crypto';

const file=fs.readFileSync('gas/cloud/Cloud.gs','utf8');
const name='科達單方', stock='stock', sync='藥庫_同步紀錄', orders='藥庫_訂貨紀錄', loss='耗損V3_更正紀錄';
const draft=(action,id='first-00001',lines=[{sheet:name,code:'101',name:'甲',quantity:3,unitPriceCents:12150}])=>
 ({kind:'tcm-cloud',version:2,currency:'TWD',action,date:'2026-12-15',actor:'驗收',note:'核對',id:'ERP-'+id,lines});
const cell=v=>v===''||v==null?{}:typeof v==='object'?v:{userEnteredValue:{[typeof v==='number'?'numberValue':'stringValue']:v}};
const values=[['交易編號','交易JSON','日期','操作','經手人','備註','品項摘要','狀態','時間']];
function harness(){
 const calls=[],batches=[],sheets=new Map(),guards=new Set();
 let releases=0;
 function sheet(book,title,id,data){
  const tab={book,title,id,rows:data.map(row=>row.map(cell))};
  sheets.set(book+':'+title,tab);return tab;
 }
 const get=(book,title)=>sheets.get(book+':'+title);
 const inventory=(title=name,id=14,drug='甲')=>sheet(stock,title,id,[
  ['','編號','','藥品名稱','價格'],['','','','','','','未拆封'],['','101','',drug,120,'2026-12-14',14]]);
 const stockTab=inventory(),journal=sheet(stock,sync,76,values),corrections=sheet(stock,loss,78,[['日期','','','分類','編號','藥名','','','','','','','','時間']]);
 const find=(book,id)=>[...sheets.values()].find(t=>t.book===book&&t.id===id);
 function grid({a1Range,gridRange},book){
  if(gridRange)return {tab:find(book,gridRange.sheetId),...gridRange};
  const [,title,first,from,last,to]=a1Range.match(/^'(.*)'!([A-Z])(\d*):([A-Z])(\d*)$/);
  return {tab:get(book,title.replaceAll("''","'")),startRowIndex:from?+from-1:0,endRowIndex:to?+to:undefined,
   startColumnIndex:first.charCodeAt()-65,endColumnIndex:last.charCodeAt()-64};
 }
 const env={console,LOSS3:{inventory:stock,log:loss},loss3Actor_:()=>true,
  loss3Hash_:v=>createHash('sha256').update(JSON.stringify(v)).digest('hex'),
  loss3Cell_:(sheetId,rowIndex,columnIndex,v)=>({updateCells:{start:{sheetId,rowIndex,columnIndex},rows:[{values:[cell(v)]}],fields:'userEnteredValue'}}),
  LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock:()=>releases++})},
  Utilities:{formatDate:()=> '2026-12-15'},
  SpreadsheetApp:{openById(){throw Error('legacy read')},flush(){throw Error('redundant flush')}},
  Sheets:{Spreadsheets:{
   getByDataFilter({dataFilters},book,{fields}){
    const readback=!fields.includes('effectiveValue');
    calls.push({book,readback,dataFilters});
    const tabs=new Map();
    for(const filter of dataFilters){
     const {tab,startRowIndex:r=0,endRowIndex:y,startColumnIndex:c=0,endColumnIndex:z}=grid(filter,book);
     if(!tab)throw Error('unknown range');
     const rowData=tab.rows.slice(r,y).map(row=>({values:row.slice(c,z).map(e=>readback?{userEnteredValue:e.userEnteredValue}:{effectiveValue:e.userEnteredValue,...e})}));
     if(!tabs.has(tab.id))tabs.set(tab.id,{properties:{title:tab.title,sheetId:tab.id,gridProperties:{rowCount:110,columnCount:18}},data:[]});
     tabs.get(tab.id).data.push({startRow:r,startColumn:c,rowData});
    }
    const out=structuredClone({spreadsheetId:book,sheets:[...tabs.values()].reverse()});
    return env.onRead?.(out,readback)??out;
   },
   batchUpdate({requests},book){
    batches.push({requests,book});
    for(const {addNamedRange:g,updateCells:u,appendCells:a} of requests){
     if(g){const key=g.namedRange.name;assert.ok(!guards.has(key));guards.add(key)}
     else if(u){const {sheetId,rowIndex:r,columnIndex:c}=u.start;const rows=find(book,sheetId).rows;(rows[r]??=[])[c]=u.rows[0].values[0]}
     else if(a)find(book,a.sheetId).rows.push(a.rows[0].values);
     else throw Error('unexpected request');
    }
    env.onWrite?.();
   }
  }}
 };
 env.ScriptApp={getOAuthToken:()=> 'fixture'};
 env.UrlFetchApp={fetchAll:requests=>requests.map(({url,payload,followRedirects})=>{
  const u=new URL(url);assert.equal(u.origin,'https://sheets.googleapis.com');assert.equal(followRedirects,false);
  const book=u.pathname.split('/').at(-1).split(':')[0],fields=u.searchParams.get('fields');
  const data=env.Sheets.Spreadsheets.getByDataFilter(JSON.parse(payload),book,{fields});
  return {getResponseCode:()=>200,getContentText:()=>JSON.stringify(data)};
 })};
 const c=vm.createContext(env);vm.runInContext(file,c);
 const book=vm.runInContext('ERP.orders',c);
 const weekly=sheet(book,name,3,[['','編號','藥品名稱'],['','','','本周訂貨量'],['','101','甲']]);
 const orderLog=sheet(book,orders,79,values);
 c.erpOrderSources_=()=>[{name,gid:14}];
 const run=d=>c.erpCommit(d,c.erpPreview(d).token);
 return {c,env,calls,batches,run,stockTab,weekly,corrections,book,journal,orderLog,get,sheet,inventory,releases:()=>releases};
}
const edit=(d,action)=>({...d,action,id:'ERP-revert-00002',reverses:d.id});
test('fresh receipt and reversal preserve cents, dates, guards and duplicate identity',()=>{
 const h=harness(),d=draft('進貨');
 const p=h.c.erpPreview(d);assert.equal(p.lines[0].after,17);
 const posted=h.c.erpCommit(d,p.token);assert.equal(posted.lines[0].amountCents,36450);
 assert.equal(h.calls.filter(x=>x.readback).length,1);
 assert.equal(h.calls.length,3);assert.equal(h.batches.length,1);
 assert.equal(h.stockTab.rows[2][4].userEnteredValue.numberValue,121.5);
 assert.match(h.c.erpCommit(d,p.token).message,/沒有重複/);assert.equal(h.batches.length,1);
 assert.throws(()=>h.c.erpCommit({...d,actor:'修改'},p.token),/同交易編號/);
 const undo=h.run(edit(d,'沖銷'));assert.equal(undo.lines[0].after,14);
 assert.equal(undo.lines[0].priceAfter,120);assert.equal(undo.lines[0].receiptDateResult,'restored');
 assert.equal(h.stockTab.rows[2][5].userEnteredValue.stringValue,'2026-12-14');
 assert.equal(h.releases(),4);
});
test('later loss keeps date on reversal and compares live stock',()=>{
 const h=harness(),d=draft('進貨');h.run(d);
 h.corrections.rows.push(['','','',name,'101','甲','','','','','','','','2099-12-01T10:30:00Z'].map(cell));
 h.stockTab.rows[2][6]=cell(16);
 const result=h.run(edit(d,'沖銷'));assert.equal(result.lines[0].after,13);
 assert.equal(result.lines[0].receiptDateResult,'preserved');
 assert.equal(result.lines[0].priceAfter,120);
});
test('order and cancellation target the weekly book only and restore a real blank',()=>{
 const h=harness(),d=draft('訂貨');
 assert.equal(h.run(d).lines[0].after,14);assert.equal(h.weekly.rows[2][3].userEnteredValue.numberValue,3);
 const undo=h.run(edit(d,'取消訂貨'));assert.equal(undo.lines[0].orderAfter,'');
 assert.equal(h.orderLog.rows[1][7].userEnteredValue.stringValue,'已取消・未發送');
 assert.equal(h.weekly.rows[2][3].userEnteredValue,undefined);
 assert.ok(h.batches.every(b=>b.book===h.book));
 assert.equal(h.calls.filter(c=>c.readback).length,2);
});
test('a new preview never borrows stale stock or stale order quantity from another run',()=>{
 for(const action of ['訂貨','進貨']){
  const h=harness(),d=draft(action),before=h.c.erpPreview(d);
  if(action==='訂貨')h.weekly.rows[2][3]=cell(6);else h.stockTab.rows[2][6]=cell(8);
  assert.throws(()=>h.c.erpCommit(d,before.token),/雲端資料已變動/);
  assert.equal(h.batches.length,0);assert.equal(h.releases(),1);
 }
});
test('formula guards and typed identity still hold for narrow grid reads',()=>{
 for(const [action,col] of [['訂貨',3],['進貨',4],['進貨',6]]){
  const h=harness(),s=action==='訂貨'?h.weekly:h.stockTab;
  s.rows[2][col]={userEnteredValue:{formulaValue:'=10+4'},effectiveValue:{numberValue:14}};
  assert.throws(()=>h.c.erpPreview(draft(action)),/公式/);assert.equal(h.batches.length,0);
 }
});
test('never acknowledge wrong ledger, reversed state, stock, date, price, quantity, name or ID',()=>{
 for(const action of ['訂貨','進貨'])for(const failure of ['ledger','time','actor','name','code','balance','moved',...(action==='進貨'?['price','date']:['cancel'])]){
  const h=harness(),d=draft(action);
  const tab=action==='進貨'?h.stockTab:h.weekly,log=action==='進貨'?h.journal:h.orderLog;
  if(failure==='cancel')h.run(d);
  h.env.onWrite=()=>{
   if(failure==='moved')tab.id++;
   else if(failure==='cancel')log.rows[1][7]=cell('待發送・未入庫');
   else if(['ledger','actor','time'].includes(failure))log.rows.at(-1)[{ledger:1,actor:4,time:8}[failure]]=cell('異常');
   else tab.rows[2][{name:action==='進貨'?3:2,code:1,balance:action==='進貨'?6:3,price:4,date:5}[failure]]=cell('有誤');
  };
  assert.throws(()=>h.run(failure==='cancel'?edit(d,'取消訂貨'):d),/讀回|待核對|legacy read/,action+' '+failure);
  assert.equal(h.batches.length,failure==='cancel'?2:1);
 }
});

test('only an opted-in stale preview can explicitly release this unposted ID under the lock',()=>{
 for(const action of ['訂貨','進貨']){
  const h=harness(),d=draft(action),before=h.c.erpPreview(d);
  h.stockTab.rows[2][6]=cell(19);
  assert.throws(()=>h.c.erpCommit(d,before.token),/雲端資料已變動/);
  assert.throws(()=>h.c.erpCommit(d,'',true),/雲端資料已變動/);
  assert.deepEqual({...h.c.erpCommit(d,before.token,true)},{id:d.id,rejected:'CLOUD_PREVIEW_CHANGED',written:false});
  assert.equal(h.releases(),3);assert.equal(h.batches.length,0);
  const next=h.c.erpPreview(d);
  assert.equal(next.lines[0].before,19);h.c.erpCommit(d,next.token,true);
  assert.match(h.c.erpCommit(d,before.token,true).message,/沒有重複/);
  assert.equal(h.batches.length,1);
 }
});
test('an empty note cannot match a stored Boolean, numeric or formula cell',()=>{
 for(const corrupt of [{boolValue:false},{numberValue:0},{formulaValue:'=""'}]){
  const h=harness(),d={...draft('進貨'),note:''};
  h.env.onWrite=()=>{h.journal.rows[1][5]={userEnteredValue:corrupt};};
  assert.throws(()=>h.run(d),/讀回不一致/);
  assert.equal(h.batches.length,1);
 }
});

function historyHarness(){
 const h=harness();
 vm.runInContext(fs.readFileSync('gas/cloud/Direct.gs','utf8'),h.c);
 h.run(draft('訂貨'));h.run(draft('進貨','received-0010'));
 h.corrections.rows=[['版本ID','交易JSON_V3','日期','分頁','編號','藥名','原累計','新累計','差額','入帳後庫存','原因','經手人','帳號','時間'],
 ['rev-1','{}','2026-12-15',name,'001','甲',2,1,-1,16,'更正','測試','','12:00']].map(r=>r.map(cell));
 return h;
}
test('post-loss history reads plain audit rows without waiting on unrelated display calculations',()=>{
 const h=historyHarness(),before=h.calls.length;
 const history=h.c.erpHistoryRead_();
 assert.equal(h.calls.length,before+2);assert.ok(h.calls.slice(before).every(call=>call.readback));
 for(const [key,tab] of [['inventory',h.journal],['orders',h.orderLog],['loss',h.corrections]]){
  const display=tab.rows.map(r=>r.map(c=>String(c.userEnteredValue?.stringValue??c.userEnteredValue?.numberValue??'')));
  assert.deepEqual(structuredClone(history[key]),structuredClone(display));
 }
 assert.equal(history.loss[1][4],'001');
});
test('nonstandard history falls back for formatted numbers, Boolean, calculated, moved, or incomplete entries',()=>{
 for(const reason of ['format','bool','formula','moved','malformed','number']){
  const h=historyHarness();
  h.env.onRead=grid=>{
   const cells=grid.sheets.find(t=>t.properties.title===loss)?.data[0].rowData[1].values;
   if(!cells)return;
   if(reason==='format')cells[6].userEnteredFormat={numberFormat:{type:'NUMBER',pattern:'0.00'}};
   if(reason==='bool')cells[3].userEnteredValue={boolValue:true};
   if(reason==='number')cells[4].userEnteredValue={numberValue:1};
   if(reason==='formula')cells[6].userEnteredValue={formulaValue:'=1+1'};
   if(reason==='malformed')cells[1]={};
   if(reason==='moved')grid.sheets[0].properties.title='更改表名';
  };
  assert.equal(h.c.erpStoredHistory_(),undefined,reason);
 }
});

test('the live weekly TODAY label is display-only, while quantities remain protected',()=>{
 const h=harness(),d=draft('訂貨');
 const today={userEnteredValue:{formulaValue:'=TODAY()'},effectiveValue:{numberValue:46371},effectiveFormat:{numberFormat:{type:'DATE'}}};
 h.weekly.rows[0][3]=today;
 h.run(d);assert.equal(h.weekly.rows[2][3].userEnteredValue.numberValue,3);
 assert.equal(h.weekly.rows[0][3],today);
 h.weekly.rows[2][3]={userEnteredValue:{formulaValue:'=1+2'},effectiveValue:{numberValue:3}};
 assert.throws(()=>h.c.erpPreview(edit(d,'取消訂貨')),/公式/);
 assert.equal(h.batches.length,1);
});
test('a first order may append only after the last occupied row including the historical columns',()=>{
 const h=harness(),d=draft('訂貨');
 h.weekly.rows[2][1]=cell('old');h.weekly.rows[2][2]=cell('舊品');
 h.weekly.rows.push([cell(''),cell(''),cell(''),cell(''),cell('歷史週次')]);
 h.env.SpreadsheetApp.openById=id=>{
  assert.equal(id,h.book);
  return {getSheetByName:tab=>{assert.equal(tab,name);return {getLastRow:()=>h.weekly.rows.length,getSheetId:()=>3};}};
 };
 const before=h.c.erpPreview(d);h.weekly.rows.push([cell(''),cell(''),cell(''),cell(''),cell('另一天')]);
 assert.throws(()=>h.c.erpCommit(d,before.token),/資料已變動/);assert.equal(h.batches.length,0);
 h.run(d);
 assert.equal(h.weekly.rows[3][4].userEnteredValue.stringValue,'歷史週次');
 assert.equal(h.weekly.rows[4][4].userEnteredValue.stringValue,'另一天');
 assert.equal(h.weekly.rows[5][1].userEnteredValue.stringValue,'101');
 assert.equal(h.weekly.rows[5][3].userEnteredValue.numberValue,3);
 h.run(edit(d,'取消訂貨'));assert.equal(h.weekly.rows[5][3].userEnteredValue,undefined);
});
test('identical codes in multiple supplier tabs verify against their own stock and weekly IDs',()=>{
 for(const action of ['進貨','訂貨']){
  const h=harness(),second="廠'二複方",t=h.inventory(second,15,'乙');
  t.rows[2][6]=cell(55);
  const w=h.sheet(h.book,second,8,[['','編號','藥品名稱'],['','','','本周訂貨量'],['','101','乙',7]]);
  h.c.erpOrderSources_=()=>[{name,gid:14},{name:second,gid:15}];
  const d=draft(action);d.lines.push({...d.lines[0],sheet:second,name:'乙',quantity:2});
  h.run(d);
  const values=()=>[h.stockTab.rows[2][6].userEnteredValue.numberValue,t.rows[2][6].userEnteredValue.numberValue,h.weekly.rows[2][3]?.userEnteredValue?.numberValue,w.rows[2][3].userEnteredValue.numberValue];
  assert.deepEqual(values(),action==='進貨'?[17,57,undefined,7]:[14,55,3,2]);
  h.run(edit(d,action==='進貨'?'沖銷':'取消訂貨'));assert.deepEqual(values(),[14,55,undefined,7]);
  assert.equal(h.batches.length,2);
 }
});
