import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
const id='SH-12345678-1234-1234-1234-123456789abc';
const item={sheet:'測試單方',code:'QA1',name:'測試藥一'};
const record={id,revision:0,...item,need:10,threshold:2,priority:'normal',status:'confirmed',supply:'unknown',eta:'',note:'',actor:'隔離測試員'};
const request=(n,value=record,kind='record')=>({operationId:'SE-operation-'+n,kind,value});
function harness(){
 let state={inventory:[{id:1,name:item.sheet,values:[['','編號','','藥品名稱'],['','','','','','','未拆封'],['','QA1','','測試藥一','','',2],['','QA2','','測試藥二','','',4]]}],orders:[]};
 let lockAvailable=true,fail=false,throwAfter=false,released=0;const batches=[];
 const copy=x=>JSON.parse(JSON.stringify(x));
 function sheet(s){return {getName:()=>s.name,getSheetId:()=>s.id,getLastRow:()=>s.values.length,getRange:(r,c,n=1,m=1)=>{const rows=()=>Array.from({length:n},(_,i)=>Array.from({length:m},(_,j)=>s.values[r-1+i]?.[c-1+j]??''));return {getValues:rows,getDisplayValues:()=>rows().map(row=>row.map(String)),getValue:()=>rows()[0][0]};},getDataRange:()=>({getDisplayValues:()=>copy(s.values).map(row=>row.map(String))})};}
 const book=id=>({getSheetByName:name=>{const s=state[id].find(s=>s.name===name);return s?sheet(s):null;},getSheets:()=>state[id].map(sheet)});
 const ctx=vm.createContext({console,ERP:{inventory:'inventory',orders:'orders',log:'藥庫_同步紀錄',orderLog:'藥庫_訂貨紀錄'},Session:{getActiveUser:()=>({getEmail:()=> 'fixture@example.invalid'})},erpOrderSources_:()=>[{name:item.sheet}],SpreadsheetApp:{openById:book},LockService:{getScriptLock:()=>({tryLock:()=>lockAvailable,releaseLock:()=>released++})},Sheets:{Spreadsheets:{Values:{batchGet:(id,{ranges})=>({valueRanges:ranges.map(range=>{
  const name=range.slice(1,-5).replaceAll("''","'");
  const source=state[id].find(sheet=>sheet.name===name);
  if(!source)throw Error('Unable to parse range: '+range);
  return {values:copy(source.values)};
 })})},batchUpdate:({requests},id)=>{
  if(fail)throw Error('fixture batch rejected');const next=copy(state);batches.push(copy({requests,id}));
  for(const r of requests){if(r.addSheet){const p=r.addSheet.properties;if(next[id].some(s=>s.id===p.sheetId||s.name===p.title))throw Error('duplicate sheet');next[id].push({id:p.sheetId,name:p.title,values:[]});continue;}
   const update=r.updateCells||r.appendCells;if(!update)throw Error('unexpected mutation');const sid=update.sheetId??update.start.sheetId,s=next[id].find(s=>s.id===sid);if(!s)throw Error('missing sheet');const start=r.appendCells?s.values.length:update.start.rowIndex,col=r.appendCells?0:update.start.columnIndex;
   update.rows.forEach((row,i)=>{s.values[start+i]??=[];row.values.forEach((cell,j)=>{s.values[start+i][col+j]=cell.userEnteredValue?.stringValue??cell.userEnteredValue?.numberValue??'';});});
  }state=next;if(throwAfter)throw Error('fixture response lost after commit');return {};
 }}}});
 vm.runInContext(fs.readFileSync('gas/cloud/Shortage.gs','utf8'),ctx);
 return {ctx,batches,read:()=>copy(ctx.shortageRead_()),save:r=>ctx.shortageSave_(copy(r)),state:()=>copy(state),released:()=>released,setFailure:v=>fail=v,setThrowAfter:v=>throwAfter=v,setLock:v=>lockAvailable=v,log:(kind,event)=>{const bid=kind==='order'?'orders':'inventory',name=kind==='order'?'藥庫_訂貨紀錄':'藥庫_同步紀錄';let s=state[bid].find(s=>s.name===name);if(!s){s={id:kind==='order'?20:21,name,values:[['交易編號','交易JSON']]};state[bid].push(s);}s.values.push([event.draft.id,JSON.stringify(event)]);}};
}
test('append-only record updates atomically persist audit and independently read back',()=>{const h=harness(),inventory=h.state().inventory[0];h.save(request('create'));let s=h.read();assert.equal(s.records[0].revision,1);assert.equal(s.events.length,1);assert.equal(h.batches.length,1);assert.equal(h.batches[0].requests.filter(r=>r.appendCells).length,2);assert.deepEqual(h.state().inventory[0],inventory);h.save(request('update',{...s.records[0],need:12}));s=h.read();assert.equal(s.records.length,1);assert.equal(s.records[0].need,12);assert.equal(s.records[0].revision,2);assert.equal(s.events.length,2);assert.equal(h.state().inventory.find(s=>s.name==='缺藥管理').values.length,3);});
test('same operation replay is idempotent even if first response was lost',()=>{const h=harness(),r=request('lost');h.setThrowAfter(true);assert.throws(()=>h.save(r),/response lost/);assert.equal(h.read().events.length,1);h.setThrowAfter(false);h.save(r);assert.equal(h.read().events.length,1);assert.equal(h.batches.length,1);assert.throws(()=>h.save({...r,value:{...record,need:11}}),/同操作編號/);});
test('stale edits, duplicate open items and changed drug identities cannot overwrite records',()=>{const h=harness();h.save(request('create'));assert.throws(()=>h.save(request('stale',{...record,need:12})),/其他人已更新/);assert.throws(()=>h.save(request('switch',{...h.read().records[0],code:'QA2',name:'測試藥二'})),/不得變更藥品/);assert.throws(()=>h.save(request('duplicate',{...record,id:'SH-22345678-1234-1234-1234-123456789abc'})),/已有追蹤/);assert.equal(h.batches.length,1);assert.equal(h.read().records[0].need,10);});
test('substitution revisions preserve directional identity and readback',()=>{const h=harness(),s={id:'SU-12345678-1234-1234-1234-123456789abc',revision:0,from:item,to:{...item,code:'QA2',name:'測試藥二'},priority:1,note:'',status:'pending',actor:'隔離測試員'};h.save(request('sub',s,'substitution'));const saved=h.read().substitutions[0];assert.equal(saved.revision,1);h.save(request('confirm',{...saved,status:'confirmed',note:'確認適用條件'},'substitution'));assert.equal(h.read().substitutions[0].status,'confirmed');assert.throws(()=>h.save(request('sub-stale',s,'substitution')),/其他人已更新/);assert.equal(h.read().substitutions.length,1);});
test('confirmed order and receipt allocations respect available quantities and audit',()=>{const h=harness();h.save(request('create'));for(const [kind,action,quantity] of [['order','訂貨',10],['receipt','進貨',4]])h.log(kind,{draft:{id:'ERP-'+kind+'-fixture',action,lines:[{...item,quantity}]}});const a=(kind,qty)=>({shortageId:id,kind,transactionId:'ERP-'+kind+'-fixture',sheet:item.sheet,code:item.code,quantity:qty});const r={...request('link-order',a('order',10),'allocation'),actor:'隔離測試員'};h.save(r);h.save(r);h.save({...request('link-receipt',a('receipt',4),'allocation'),actor:'隔離測試員'});const s=h.read();assert.equal(s.events.filter(e=>e.allocation).length,2);assert.throws(()=>h.save({...request('overbook',a('receipt',1),'allocation'),actor:'隔離測試員'}),/超過/);h.log('order',{draft:{id:'ERP-cancel-fixture',action:'取消訂貨',reverses:'ERP-order-fixture'}});assert.throws(()=>h.save({...request('cancel-link',a('order',1),'allocation'),actor:'隔離測試員'}),/取消/);});
test('atomic failure and lock conflict leave inventory and tracking unchanged',()=>{const h=harness(),before=h.state();h.setFailure(true);assert.throws(()=>h.save(request('failed')),/batch rejected/);assert.deepEqual(h.state(),before);assert.equal(h.released(),1);h.setFailure(false);h.setLock(false);assert.throws(()=>h.save(request('locked')),/其他操作/);assert.deepEqual(h.state(),before);assert.equal(h.released(),1);});
test('transaction embedded links are read as allocations without extra sheet mutations',()=>{const h=harness();h.save(request('create'));const before=h.batches.length;h.log('order',{draft:{id:'ERP-linked-fixture',action:'訂貨',actor:'隔離測試員',lines:[{...item,quantity:5}],shortageLinks:[{shortageId:id,sheet:item.sheet,code:item.code,quantity:5}]},time:'2026-11-03T00:00:00Z'});const s=h.read(),link=s.events.find(e=>e.allocation);assert.equal(link.allocation.transactionId,'ERP-linked-fixture');assert.equal(link.allocation.kind,'order');assert.equal(h.batches.length,before);});


test('summary matches full progress for embedded and manual allocations, including later reversals',()=>{
 const h=harness();
 h.save(request('open'));
 h.log('order',{draft:{id:'ERP-order',action:'訂貨',lines:[{...item,quantity:5}],shortageLinks:[{shortageId:id,sheet:item.sheet,code:item.code,quantity:5}]}});
 h.log('receipt',{draft:{id:'ERP-receipt',action:'進貨',lines:[{...item,quantity:3}]}});
 h.save({...request('allocation',{shortageId:id,kind:'receipt',transactionId:'ERP-receipt',sheet:item.sheet,code:item.code,quantity:2},'allocation'),actor:'隔離測試員'});
 const summary=()=>JSON.parse(JSON.stringify(h.ctx.shortageSummary_()));
 assert.equal(summary().progress[id].ordered,5);
 assert.equal(summary().progress[id].received,2);
 h.log('order',{draft:{id:'ERP-reversal',action:'取消訂貨',reverses:'ERP-order'}});
 assert.deepEqual(summary().progress[id],{ordered:0,received:2,outstanding:0,toOrder:8,progress:'partial',invalidAllocations:1});
 assert.deepEqual(Object.keys(summary()).sort(),['progress','records','substitutions']);
 assert.equal(h.read().events.filter(e=>e.allocation).length,2);
});

test('a configured shortage summary reads both workbooks without enumerating their tabs',()=>{
 const h=harness();
 h.save(request('open'));
 h.save(request('alt',{id:'SU-12345678-1234-1234-1234-123456789abc',revision:0,from:item,to:{...item,code:'QA2',name:'測試藥二'},priority:1,note:'',status:'pending',actor:'隔離測試員'},'substitution'));
 for(const [kind,action] of [['order','訂貨'],['receipt','進貨']])h.log(kind,{draft:{id:'ERP-'+kind,action,lines:[{...item,quantity:3}]}});
 const reads=[],api=h.ctx.Sheets.Spreadsheets.Values,batchGet=api.batchGet;
 api.batchGet=(id,args)=>{reads.push([id,args.ranges.length]);return batchGet(id,args);};
 h.ctx.SpreadsheetApp.openById=()=>assert.fail('unexpected metadata scan');
 const summary=h.ctx.shortageSummary_();
 assert.equal(summary.records.length,1);
 assert.equal(summary.substitutions.length,1);
 assert.deepEqual(reads,[['inventory',4],['orders',1]]);
});

test('absent shortage tabs are empty, but rejected, incomplete and invalid reads surface errors',()=>{
 const h=harness(),api=h.ctx.Sheets.Spreadsheets.Values;
 assert.deepEqual(structuredClone(h.ctx.shortageSummary_()),{records:[],substitutions:[],progress:{}});
 h.save(request('open'));
 assert.equal(h.ctx.shortageSummary_().records.length,1);
 h.ctx.SpreadsheetApp.openById=()=>assert.fail('only missing ranges need a metadata scan');
 api.batchGet=()=>{throw Error('Permission denied');};
 assert.throws(()=>h.ctx.shortageSummary_(),/Permission denied/);
 api.batchGet=()=>({valueRanges:[]});
 assert.throws(()=>h.ctx.shortageSummary_(),/未完整讀取/);
 api.batchGet=()=>({valueRanges:[{values:[['bad header']]}]});
 assert.throws(()=>h.ctx.shortageReadTables_('orders',['藥庫_訂貨紀錄']),/表頭不符/);
});
