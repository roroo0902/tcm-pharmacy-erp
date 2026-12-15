import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import fs from 'node:fs';
function harness(){let releases=0;const batches=[];const c=vm.createContext({console,LOSS3:{inventory:'inventory'},loss3Actor_:()=> 'owner',loss3Hash_:v=>JSON.stringify(v),loss3Cell_:(id,r,col,v)=>({updateCells:{start:{sheetId:id,rowIndex:r,columnIndex:col},rows:[{values:[{userEnteredValue:typeof v==='number'?{numberValue:v}:{stringValue:v}}]}],fields:'userEnteredValue'}}),LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){releases++;}})},SpreadsheetApp:{flush(){}},Sheets:{Spreadsheets:{batchUpdate:(b,id)=>batches.push({b,id})}}});vm.runInContext(fs.readFileSync('gas/cloud/Cloud.gs','utf8'),c);c.erpRegistrationSheets_=()=>[];c.erpFinishRegistration_=()=>[];return {c,batches,releases:()=>releases};}
const draft={kind:'tcm-cloud',version:1,id:'ERP-test-12345678',action:'進貨',date:'2026-10-29',actor:'QA',note:'測試',lines:[{sheet:'科達單方',code:'QA',name:'測試',quantity:5}]};
function state(action='進貨'){return {draft:{...draft,action},ss:{getId:()=>action==='訂貨'?'orders':'inventory'},title:'log',log:null,plan:{duplicate:false,lines:[{...draft.lines[0],before:0,after:action==='訂貨'?0:5,row:173,sheetId:1}]},tabs:{科達單方:{sh:{getMaxRows:()=>173,getSheetId:()=>1}}},token:'current'};}
test('stale snapshot and failed writes release lock without retry',()=>{const h=harness();h.c.erpRead_=()=>state();assert.throws(()=>h.c.erpCommit(draft,'old'),/變動/);assert.equal(h.batches.length,0);h.c.Sheets.Spreadsheets.batchUpdate=()=>{throw Error('timeout')};assert.throws(()=>h.c.erpCommit(draft,'current'),/timeout/);assert.equal(h.releases(),2);});
test('receipt and catalog append audit and unique guard atomically; order never touches inventory',()=>{for(const action of ['進貨','建檔','訂貨']){const h=harness();let n=0;h.c.erpRead_=()=>{const s=state(action);s.plan.duplicate=n++>0;if(['建檔','進貨'].includes(action)){s.tabs.科達單方.v=[];s.tabs.科達單方.v[173]=['','QA','','測試','','',5];}return s;};h.c.erpCommit(draft,'current');assert.equal(h.batches.length,1);const {b,id}=h.batches[0];assert.ok(b.requests.some(r=>r.addNamedRange));assert.ok(b.requests.some(r=>r.appendCells));const stock=b.requests.filter(r=>r.updateCells?.start.sheetId===1);assert.equal(stock.length,action==='訂貨'?0:action==='建檔'?4:2);assert.equal(id,action==='訂貨'?'orders':'inventory');assert.equal(h.releases(),1);}});
test('lost reply retry reads receipt rather than writing twice',()=>{const h=harness();const s=state();s.plan.duplicate=true;h.c.erpRead_=()=>s;assert.match(h.c.erpCommit(draft,'old').message,/沒有重複/);assert.equal(h.batches.length,0);});
test('catalog creation must read back the appended code, name and opening stock, not only its audit',()=>{for(const value of [undefined,['','WRONG','','測試','','',5],['','QA','','測試','','',0]]){const h=harness();let count=0;h.c.erpRead_=()=>{const s=state('建檔');s.plan.duplicate=count++>0;s.tabs.科達單方.v=[];s.tabs.科達單方.v[173]=value;return s;};assert.throws(()=>h.c.erpCommit(draft,'current'),/建帳後/);assert.equal(h.batches.length,1);}});
test('new supplier sheets are valid when added, with two frozen headers and contiguous stock rows',()=>{
 for(const count of [1,2]){
  const {c,batches}=harness(),sheet='測試廠單方',sheetId=100,values=[];
  const lines=Array.from({length:count},(_,i)=>({sheet,code:'QA-'+i,name:'品項'+i,quantity:10+i}));
  const request={...draft,action:'建檔',lines};
  c.erpRead_=()=>({
   draft:request,token:'new',ss:{getId:()=>'inventory',getSheetByName:()=>null},log:{getSheetId:()=>90},
   tabs:{[sheet]:{isNew:!batches.length,sh:{getSheetId:()=>sheetId,getMaxRows:()=>2},v:values}},
   plan:{duplicate:!!batches.length,lines:lines.map(l=>({...l,before:0,after:l.quantity}))}
  });
  c.Sheets.Spreadsheets.batchUpdate=({requests},id)=>{
   assert.equal(id,'inventory');
   let size=0;
   for(const op of requests){
    const props=op.addSheet?.properties;
    if(props?.sheetId===sheetId){
     assert.equal(props.title,sheet);
     const {rowCount,frozenRowCount}=props.gridProperties;
     assert.equal(frozenRowCount,2);
     assert.ok(rowCount>frozenRowCount,'Sheets rejects freezing every row at addSheet time');
     size=rowCount;
    }
    if(op.appendDimension?.sheetId===sheetId)size+=op.appendDimension.length;
    if(op.updateCells?.start.sheetId!==sheetId)continue;
    const {rowIndex:r,columnIndex:col}=op.updateCells.start;
    assert.ok(r<size,'write must be inside the current sheet grid');
    const value=op.updateCells.rows[0].values[0].userEnteredValue;
    (values[r]??=[])[col]=value.numberValue??value.stringValue;
   }
   assert.equal(size,2+count);
   batches.push(requests);
  };
  const result=c.erpCommit(request,'new');
  assert.equal(batches.length,1);
  assert.equal(values[0][1],'編號');
  assert.equal(values[1][6],'未拆封');
  for(const [i,line] of lines.entries()){
   const row=values[2+i];
   assert.deepEqual([row[1],row[3],row[6]],[line.code,line.name,line.quantity]);
   assert.equal(result.lines[i].row,2+i);
  }
 }
});

test('priced receipt writes numeric E, stock and priced audit in one batch and checks readback',()=>{
 for(const mismatch of [false,true]){
  const h=harness();let reads=0;
  h.c.erpRead_=()=>{const s=state();s.draft={...draft,version:2,currency:'TWD',lines:[{...draft.lines[0],unitPriceCents:18025}]};s.plan.lines=[{...s.plan.lines[0],unitPriceCents:18025,amountCents:90125,priceBefore:180,priceAfter:180.25}];s.plan.duplicate=reads++>0;s.tabs.科達單方.v=[];s.tabs.科達單方.v[173]=['','QA','','測試',mismatch?180:180.25,'',5];return s;};
  if(mismatch)assert.throws(()=>h.c.erpCommit(draft,'current'),/讀回不一致/);else h.c.erpCommit(draft,'current');
  assert.equal(h.batches.length,1);const req=h.batches[0].b.requests;
  const price=req.find(r=>r.updateCells?.start.sheetId===1&&r.updateCells.start.columnIndex===4);
  assert.equal(price.updateCells.rows[0].values[0].userEnteredValue.numberValue,180.25);
  const audit=req.find(r=>r.appendCells).appendCells.rows[0].values;
  assert.equal(JSON.parse(audit[1].userEnteredValue.stringValue).draft.lines[0].unitPriceCents,18025);
  assert.match(audit[6].userEnteredValue.stringValue,/901.25/);assert.equal(h.releases(),1);
 }
});
test('GAS build is reproducible and confirmation JavaScript parses',()=>{const expected='// Generated by scripts/build-cloud-gas.mjs\nconst CloudTransaction=(function(){\n'+fs.readFileSync('src/cloud-transaction.mjs','utf8').replaceAll('export ','')+'\n'+fs.readFileSync('src/receipt-explanation.mjs','utf8').replaceAll('export ','')+'\n'+fs.readFileSync('src/order-label.mjs','utf8').replaceAll('export ','')+'\nreturn {CLOUD_SHEETS,cloudDraft,cloudPlan,receiptExplanation,transactionLabel};})();\n'+fs.readFileSync('gas/cloud/adapter.gs','utf8')+'\n'+fs.readFileSync('gas/cloud/transaction-read.gs','utf8')+'\n'+fs.readFileSync('gas/cloud/weekly-orders.gs','utf8')+'\n'+fs.readFileSync('gas/cloud/order-catalog.gs','utf8')+'\n'+fs.readFileSync('gas/cloud/registration-sheets.gs','utf8');assert.equal(fs.readFileSync('gas/cloud/Cloud.gs','utf8').replaceAll('\r\n','\n'),expected.replaceAll('\r\n','\n'));const {c}=harness();new vm.Script(c.erpHtml_('</script>').match(/<script>([\s\S]*)<\/script>/)[1]);});

test('unpriced receipt and reversal reject wrong identity or stock even when audit exists',()=>{for(const action of ['進貨','沖銷'])for(const bad of [null,'code','name','stock']){const h=harness();let n=0;h.c.erpRead_=()=>{const s=state(action);s.plan.duplicate=n++>0;const v=['','QA','','測試',180,'',5];if(bad==='code')v[1]='OTHER';if(bad==='name')v[3]='OTHER';if(bad==='stock')v[6]=999;s.tabs.科達單方.v=[];s.tabs.科達單方.v[173]=v;return s;};if(bad)assert.throws(()=>h.c.erpCommit(draft,'current'),/讀回不一致/);else assert.match(h.c.erpCommit(draft,'current').message,/讀回核對/);assert.equal(h.batches.length,1);assert.equal(h.releases(),1);}});

test('duplicate registration repairs downstream tabs without inventory writes',()=>{const h=harness(),s=state('建檔');s.plan.duplicate=true;h.c.erpRead_=()=>s;let calls=0;h.c.erpFinishRegistration_=d=>{assert.equal(d.action,'建檔');calls++;return [{title:'科達單方'}];};const result=h.c.erpCommit(s.draft,'old');assert.equal(calls,1);assert.equal(h.batches.length,0);assert.equal(result.registration.length,1);});

test('receipt-created item appends identity, stock and audit in one atomic batch',()=>{
 const h=harness();let reads=0;
 h.c.erpRead_=()=>{const s=state();s.draft.lines=[{...draft.lines[0],create:true}];s.plan.lines[0].create=true;s.plan.duplicate=reads++>0;s.tabs.科達單方.v=[];s.tabs.科達單方.v[173]=['','QA','','測試','','',5];return s;};
 h.c.erpCommit(draft,'current');assert.equal(h.batches.length,1);
 const req=h.batches[0].b.requests;assert.ok(req.some(r=>r.appendDimension));assert.ok(req.some(r=>r.addNamedRange));assert.ok(req.some(r=>r.appendCells));
 assert.equal(req.filter(r=>r.updateCells?.start.sheetId===1).map(r=>r.updateCells.start.columnIndex).sort().join(','),'1,3,5,6');
});

test('manual order commit persists blank-code audit once and cancellation only updates order ledger',()=>{
 const h=harness(),ledger=[];
 const log={getSheetId:()=>904291002,getLastRow:()=>ledger.length+1,getRange:(r,col,n=1,w=1)=>({getValue:()=> '交易編號',getValues:()=>r===2?ledger.map(v=>[v[1]]):[['交易編號']]})};
 h.c.Utilities={formatDate:()=> '2026-11-18'};h.c.erpOrderSources_=()=>[];
 h.c.SpreadsheetApp.openById=id=>({getId:()=>id,getSheetByName:name=>id!=='inventory'&&name==='藥庫_訂貨紀錄'?log:null});
 h.c.Sheets.Spreadsheets.batchUpdate=(b,id)=>{h.batches.push({b,id});for(const r of b.requests)if(r.appendCells)ledger.push(r.appendCells.rows[0].values.map(v=>v.userEnteredValue.stringValue));};
 const d={...draft,action:'訂貨',version:2,currency:'TWD',date:'2026-11-18',lines:[{sheet:'新廠商單方',code:'',name:'未建檔藥品',quantity:2,unitPriceCents:20000,manual:true}]};
 const preview=h.c.erpPreview(d);assert.equal(preview.lines[0].after,'未建檔');h.c.erpCommit(d,preview.token);
 assert.equal(ledger.length,1);assert.equal(JSON.parse(ledger[0][1]).draft.lines[0].code,'');assert.equal(h.batches.length,1);
 assert.ok(h.batches.every(b=>b.id!=='inventory'));assert.ok(!h.batches[0].b.requests.some(r=>r.updateCells||r.addSheet||r.appendDimension));
 h.c.erpCommit(d,preview.token);assert.equal(h.batches.length,1);
 const cancel={...d,id:'ERP-cancel-manual-1234',action:'取消訂貨',reverses:d.id};const cp=h.c.erpPreview(cancel);h.c.erpCommit(cancel,cp.token);assert.equal(ledger.length,2);assert.ok(h.batches.every(b=>b.id!=='inventory'));assert.equal(h.batches[1].b.requests.filter(r=>r.updateCells).length,1);
});
