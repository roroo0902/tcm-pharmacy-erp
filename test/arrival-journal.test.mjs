import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {createHash,randomUUID} from 'node:crypto';
import {arrivalIndex,arrivalFields,arrivalDefaults} from '../web/arrival-fields.mjs';
import {arrivalLegacyDecision_,arrivalLegacyRows_} from '../src/arrival-summary.mjs';
import {legacyDraft,legacyReason} from '../web/legacy-arrivals.mjs';
import {shortageInventory,shortageMetric} from '../web/shortage-view.mjs';
function simulated(){
 const tab='藥庫_到貨結單',sheet='模擬單方',code='T-01',name='測試品';
 const logs={orders:[['交易編號']],inventory:[['交易編號']]};
 const add=(id,action,q,reverses)=>logs[action.includes('訂貨')?'orders':'inventory'].push([id,JSON.stringify({time:'2026-12-16T05:00:00Z',draft:{id,action,date:'2026-12-16',reverses,lines:[{sheet,name,code,quantity:q}]}})]);
 const projected=[];
 const projection={getSheetId:()=>123,getMaxColumns:()=>15,getMaxRows:()=>50,getLastRow:()=>1+projected.length,getRange:()=>({getDisplayValues:()=>[['分頁與編號','藥品名稱','訂購量','實到量','狀態','訂貨日','訂單編號']]})};
 const inputRows=[];
 const manual={getLastRow:()=>inputRows.length+1,getSheetId:()=>998,
  getRange:(r,c,h,w)=>{assert.deepEqual([r,c,h,w],[2,1,inputRows.length,11]);return {getValues:()=>inputRows}}};
 const ss={getSheets:()=>Object.keys(logs).map((t,i)=>({getName:()=>t,getSheetId:()=>i})),getSheetByName:t=>t==='缺藥比對'?projection:t==='舊單實收'&&inputRows.length?manual:logs[t]?{getSheetId:()=>904295010}:null};
 const ctx=vm.createContext({ERP:{orders:'orders',inventory:'inventory',log:'inventory',orderLog:'orders'},
  LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})},Session:{getActiveUser:()=>({getEmail:()=>''})},
  SpreadsheetApp:{openById:()=>ss},Utilities:{DigestAlgorithm:{},Charset:{},computeDigest:(_,s)=>createHash('sha256').update(s).digest(),base64EncodeWebSafe:b=>b.toString('base64')},
  Sheets:{Spreadsheets:{Values:{batchGet:(_,opts)=>({valueRanges:opts.ranges.map(range=>{
   const rows=logs[range.split("'")[1]];if(!rows)throw Error('Unable to parse range');return {values:rows};
  })})},batchUpdate({requests}){
   for(const r of requests){
    if(r.addSheet){assert.equal(r.addSheet.properties.title,tab);logs[tab]=[];continue;}
    if(r.updateCells?.range?.sheetId===123){
     assert.equal(r.updateCells.range.endColumnIndex,7);
     projected.splice(0,projected.length,...r.updateCells.rows.map(row=>Array.from(row.values,c=>Object.values(c.userEnteredValue||{})[0]??'')));
     continue;
    }
    if(r.repeatCell?.range.sheetId===123){projected.splice(r.repeatCell.range.startRowIndex-1);continue;}
    const change=r.updateCells||r.appendCells;
    assert.equal(change.sheetId??change.start.sheetId,904295010);
    logs[tab].push(change.rows[0].values.map(v=>v.userEnteredValue.stringValue));
   }
  }}}
 });
 vm.runInContext(readFileSync('gas/cloud/Shortage.gs','utf8'),ctx);
 const read=()=>ctx.arrivalRead_();
 const status=()=>{const r=arrivalFields(arrivalIndex(read().groups),{code,name:sheet,drug:name});return [r.stockout,r.shortage]};
 const input=(used,kind='close')=>({operationId:'AR-'+randomUUID(),key:read().groups[0].key,revision:read().revision,kind,used});
 return {code,add,read,status,input,save:ctx.arrivalSave_,sync:ctx.arrivalSync_,after:ctx.arrivalAfterCommit_,logs,projected,inputRows};
}
test('journal starts absent and handles partial, reopen, completion, reversal and cancellation',()=>{
 const {add,status,save,input,code,logs}=simulated();
 assert.deepEqual(status(),['','']);add('o','訂貨',5);assert.deepEqual(status(),['待到貨','']);
 add('r','進貨',3);assert.deepEqual(status(),['待到貨','']);
 const req=input([[code,'r',3]]);save(req);save(req);
 assert.deepEqual(status(),['部分缺藥','40%']);assert.equal(logs['藥庫_到貨結單'].length,2);
 save(input([],'open'));add('r2','進貨',2);save(input([[code,'r',3],[code,'r2',2]]));
 assert.deepEqual(status(),['到齊','0%']);
 add('rev','沖銷',2,'r2');assert.deepEqual(status(),['待核對','']);
 add('cancel','取消訂貨',5,'o');assert.deepEqual(status(),['','']);
});
test('shortage filters follow the Apps Script journal on partial delivery, completion, reopening and order cancellation',()=>{
 const {add,read,save,input,code}=simulated();
 const source={name:'模擬單方',gid:9,brand:'模擬',category:'單方'};
 const data={sources:[source],sheets:{模擬單方:[['','編號','','藥品名稱'],['','','','','','','未拆封'],['',code,'','測試品','','','0']]}};
 const flags=()=>{
  const [row]=shortageInventory(data,read().groups,new Date('2026-12-16T05:00:00Z')).rows;
  return ['low','arrival','unavailable'].map(k=>shortageMetric({row,open:true},k));
 };
 add('o','訂貨',5);
 assert.deepEqual(flags(),[false,false,true]);
 add('r','進貨',3);
 save(input([[code,'r',3]]));
 assert.deepEqual(flags(),[true,true,true]);
 save(input([],'open'));
 assert.deepEqual(flags(),[false,false,true]);
 add('r2','進貨',2);
 save(input([[code,'r',3],[code,'r2',2]]));
 assert.deepEqual(flags(),[false,false,true]);
 save(input([],'open'));
 save(input([[code,'r',3]]));
 assert.deepEqual(flags(),[true,true,true]);
 add('cancel','取消訂貨',5,'o');
 assert.deepEqual(flags(),[false,false,true]);
});
test('no arrival can close, stale or excess allocations cannot be saved',()=>{
 const {add,save,input,status,code}=simulated();
 add('o','訂貨',3);const req=input([]);add('r','進貨',2);
 assert.throws(()=>save(req),/已有更新/);
 assert.throws(()=>save(input([[code,'r',3]])),/數量/);
 assert.throws(()=>save(input([[code,'r',1],[code,'r',1]])),/數量/);
 save(input([]));assert.deepEqual(status(),['缺藥','100%']);
});
test('unique receipts fill up to requested quantity and conflicting ones require review',()=>{
 assert.deepEqual(arrivalDefaults({quantity:5,choices:[{quantity:4,ambiguous:true},{quantity:2},{quantity:7}]}),[0,2,3]);
});

test('orders, corrections and arrival journal keep the derived K/L input in sync',()=>{
 const {add,save,input,code,projected,after,sync}=simulated();
 add('o','訂貨',10);after('訂貨');assert.deepEqual(projected[0].slice(2,5),[10,'','待到貨']);
 add('r','進貨',7);after('進貨');assert.deepEqual(projected[0].slice(2,5),[10,'','待到貨']);
 save(input([[code,'r',7]]));assert.deepEqual(projected[0].slice(2,5),[10,7,'部分缺藥']);
 save(input([],'open'));assert.deepEqual(projected[0].slice(2,5),[10,'','待到貨']);
 save(input([]));assert.deepEqual(projected[0].slice(2,5),[10,0,'缺藥']);
 save(input([],'open'));save(input([[code,'r',7]]));
 add('undo','沖銷',7,'r');after('沖銷');assert.deepEqual(projected[0].slice(2,5),[10,'','待核對']);
 add('cancel','取消訂貨',10,'o');after('取消訂貨');assert.equal(projected.length,0);
 sync();assert.equal(projected.length,0);
});

function historical(){
 const sim=simulated(),sheet='模擬單方';
 const add=(id,action,qty,date='2026-11-18',reverses)=>{
  const lines=Object.entries(qty).map(([code,quantity])=>({sheet,code,name:'樣品'+code,quantity}));
  const time=date+(action==='訂貨'?'T02:00:00.000Z':'T09:00:00.000Z');
  sim.logs[action.includes('訂貨')?'orders':'inventory'].push([id,JSON.stringify({time,draft:{id,action,lines,date,reverses}})]);
 };
 const rows=()=>arrivalLegacyRows_(sim.read().groups);
 const item=code=>rows().find(r=>r.line.code===code);
 const request=items=>({operationId:'AR-'+randomUUID(),kind:'legacy',revision:sim.read().revision,items});
 const exact=()=>rows().filter(r=>r.exact).map(r=>arrivalLegacyDecision_(r,'exact'));
 const view=code=>sim.projected.find(r=>r[0]===sheet+'|'+code)?.slice(2,5);
 return {...sim,add,rows,item,request,exact,view};
}

test('auto-match only the latest, uniquely attributable, fully supplied legacy items',()=>{
 const {add,rows,exact,view,request,save,logs,read,item}=historical();
 add('o1','訂貨',{A:4,B:4,C:4,D:1,E:2,F:1});
 add('r1','進貨',{A:2,B:2,D:8,E:2,F:1});
 add('r2','進貨',{A:2},'2026-11-19');
 add('o2','訂貨',{E:2},'2026-11-20');
 add('undo','沖銷',{F:1},'2026-11-21','r1');
 assert.deepEqual(exact(),[]);
 add('r3','進貨',{A:2,B:2,D:8,E:2},'2026-11-22');
 assert.equal(rows().length,6);
 assert.equal(item('E').g.id,'o2');assert.equal(item('E').ambiguous,true);
 assert.equal(legacyReason(item('B')),'進貨不足，請確認是否送完');
 assert.equal(legacyReason(item('C')),'查無訂貨後的進貨');
 assert.equal(legacyReason(item('D')),'進貨超過訂量');
 const automatic=exact();
 assert.deepEqual(automatic.map(x=>x.code),['A']);
 const original=JSON.stringify([logs.inventory,logs.orders]),payload=request(automatic);
 save(payload);save(payload);
 save({...payload,items:payload.items.map(item=>Object.fromEntries(Object.entries(item).reverse()))});
 assert.equal(JSON.stringify([logs.inventory,logs.orders]),original);
 assert.equal(logs['藥庫_到貨結單'].length,2);
 assert.deepEqual(view('A'),[4,4,'到齊']);
 for(const code of ['B','C','D','E','F'])assert.deepEqual(view(code).slice(1),['','待核對']);
 assert.equal(item('A').line.automatic,true);
 const f=arrivalFields(arrivalIndex(read().groups),{name:'模擬單方',code:'A',drug:'樣品A'});
 assert.deepEqual([f.stockout,f.shortage],['到齊','0%']);
 assert.deepEqual(exact(),[]);
});

test('manual legacy reconciliation requires an explicit zero and leaves unchecked lines untouched',()=>{
 const {add,item,request,view,save,logs}=historical();
 add('order','訂貨',{A:5,B:3,C:3,D:2,E:1});
 add('rec1','進貨',{A:2,E:8},'2026-11-20');add('rec2','進貨',{A:2},'2026-11-21');
 for(const v of ['',' ','-1','1.2','3.5','4'])assert.throws(()=>legacyDraft(item('B'),[v]));
 assert.throws(()=>legacyDraft(item('E'),['8']));
 assert.throws(()=>legacyDraft(item('A'),['3','1']));
 const p=request([legacyDraft(item('A'),['2','2']),legacyDraft(item('B'),['0']),legacyDraft(item('C'),['3']),legacyDraft(item('E'),['1'])]);
 save(p);
 assert.deepEqual(view('A'),[5,4,'部分缺藥']);
 assert.deepEqual(view('B'),[3,0,'缺藥']);
 assert.deepEqual(view('C'),[3,3,'到齊']);
 assert.deepEqual(view('D'),[2,'','待核對']);
 assert.deepEqual(view('E'),[1,1,'到齊']);
 assert.equal(logs.inventory.length,3);
 assert.equal(item('C').line.paper,true);
 save(request([legacyDraft(item('B'),[])]));
 assert.deepEqual(view('B'),[3,'','待核對']);
 assert.deepEqual(view('A'),[5,4,'部分缺藥']);
});

test('reversals reopen only affected lines and previously reopened receipts are not auto-confirmed',()=>{
 const {add,request,exact,save,view,item,sync}=historical();
 add('o','訂貨',{A:2,B:1,C:5});
 add('x','進貨',{A:2});add('y','進貨',{B:1});add('z','進貨',{C:5});
 save(request(exact()));save(request([legacyDraft(item('C'),[])]));
 assert.deepEqual(exact(),[]);
 add('u','沖銷',{A:2},'2026-11-19','x');sync();
 assert.deepEqual(view('A'),[2,'','待核對']);
 assert.deepEqual(view('B'),[1,1,'到齊']);
 assert.deepEqual(view('C'),[5,'','待核對']);
 assert.equal(item('A').line.review,true);
 add('x2','進貨',{A:2},'2026-11-20');assert.deepEqual(exact(),[]);
 add('cancel','取消訂貨',{A:2,B:1,C:5},'2026-11-21','o');sync();
 assert.equal(view('B'),undefined);
});

test('legacy journal rejects stale, repeated or altered allocations and whole-order writes',()=>{
 const {add,request,exact,save,read,logs,item,input}=historical();
 add('o','訂貨',{A:2,B:4,C:5});
 add('x','進貨',{A:2,B:2});
 const [a]=exact(),p=request([a]);
 assert.throws(()=>save(request([a,a])),/重複/);
 assert.throws(()=>save(request([{...a,used:[['x',1]]}])),/變更/);
 assert.throws(()=>save(request([{...a,code:'B'}])),/無法唯一配對/);
 assert.throws(()=>save(request([{...a,code:'C',mode:'confirm',used:[],paper:null}])),/實收/);
 assert.throws(()=>save(request([{...a,code:'B',mode:'confirm',used:[['x',2],['x',1]]}])),/重複/);
 assert.throws(()=>save(input([])),/舊單核對/);
 add('late','進貨',{B:2},'2026-12-20');
 assert.equal(item('B').exact,false);
 assert.throws(()=>save(p),/已有更新/);
 assert.equal(logs['藥庫_到貨結單'],undefined);
 const fresh=request(exact());save(fresh);
 assert.throws(()=>save({...fresh,items:[]}),/衝突/);
 assert.equal(read().groups[0].closed,false);
});

const inputHeader='廠商分頁|編號|藥品名稱|訂購（瓶）|實收（瓶）|核對結果|缺藥率|訂貨日|訂單編號|比對列|有效實收'.split('|');
const sheetLine=(code,n='',validated=n)=>['模擬單方',code,'樣品'+code,5,n,'','','2026-11-18','o',0,validated];

test('manual sheets distinguish blanks from zero and survive edits, reordering and projection refreshes',()=>{
 const {add,logs,inputRows,read,item,sync,view,request,save}=historical();
 add('o','訂貨',{A:5,B:5,C:5,D:5,E:5,F:5});
 inputRows.push(inputHeader,sheetLine('B',0),sheetLine('A'),sheetLine('C',2),sheetLine('D',5),sheetLine('E',8),sheetLine('F',-3,''));
 const original=JSON.stringify(logs);
 const display=code=>arrivalFields(arrivalIndex(read().groups),{code,name:'模擬單方',drug:'樣品'+code});
 assert.equal(read().manualUrl,'https://docs.google.com/spreadsheets/d/inventory/edit#gid=998');
 for(const [code,flag,pct] of [['A','待核對',''],['B','缺藥','100%'],['C','部分缺藥','60%'],['D','到齊','0%'],['E','到齊','0%'],['F','待核對','']]){
  const row=display(code);
  assert.deepEqual([row.stockout,row.shortage],[flag,pct]);
 }
 assert.equal(item('B').line.sheetRow,3);
 assert.equal(legacyReason(item('C')),'已在試算表核對');
 assert.throws(()=>legacyDraft(item('C'),[]),/E 欄/);
 assert.throws(()=>save(request([{key:item('C').g.key,code:'C',mode:'reopen',used:[],paper:null}])),/E 欄/);
 const stale=request([legacyDraft(item('A'),['2'])]);
 inputRows[2]=sheetLine('A',4);
 assert.throws(()=>save(stale),/已有更新/);
 assert.equal(display('A').shortage,'20%');
 sync();
 assert.match(view('A')[1],/^=IFERROR\(XLOOKUP\(ROW\(\),'舊單實收'!\$J\$3:\$J,'舊單實收'!\$K\$3:\$K/);
 assert.match(view('A')[2],/ISNUMBER\(D2\)/);
 assert.match(view('F')[2],/ISNUMBER\(D7\)/);
 inputRows[2]=sheetLine('A');sync();
 assert.equal(display('A').stockout,'待核對');
 assert.equal(JSON.stringify(logs),original);
});

test('a manual input binds to the original order only, and never replaces a web decision',()=>{
 const {add,inputRows,read,item,sync,view,request,save}=historical();
 add('o','訂貨',{A:5,B:5});
 inputRows.push(inputHeader,sheetLine('A',2),sheetLine('B'));
 save(request([legacyDraft(item('B'),['1'])]));
 assert.match(view('A')[1],/舊單實收/);
 assert.deepEqual(view('B'),[5,1,'部分缺藥']);
 inputRows[2]=sheetLine('B',4);sync();
 assert.equal(item('B').line.received,1);
 assert.equal(item('B').line.sheetRow,undefined);
 add('new','訂貨',{A:5},'2026-12-19');sync();
 assert.deepEqual(view('A'),[5,'','待到貨']);
 assert.equal(read().groups[0].lines[0].sheetRow,undefined);
 add('cancel','取消訂貨',{A:5},'2026-12-20','new');sync();
 assert.match(view('A')[1],/舊單實收/);
 assert.equal(item('A').line.received,2);
});

test('ambiguous, mismatched and invalid manual cells do not close an order',()=>{
 const {add,inputRows,read,item}=historical();
 add('o','訂貨',{A:5});
 inputRows.push(inputHeader,sheetLine('A',2),sheetLine('A',2));
 assert.equal(item('A').line.confirmed,undefined);
 inputRows.pop();
 for(const [index,value] of [[0,'另一分頁'],[1,'另一編號'],[2,'另一藥名'],[3,4],[7,'2026-11-19'],[8,'other'],[10,'']]){
  inputRows[1]=sheetLine('A',2);inputRows[1][index]=value;
  assert.equal(item('A').line.confirmed,undefined);
 }
 for(const n of [-1,'2',true,1.2,null,NaN,Infinity]){
  inputRows[1]=sheetLine('A',n);assert.equal(item('A').line.confirmed,undefined);
 }
 inputRows[0]=['無效欄位'];
 assert.throws(read,/表頭/);
});

// Run the deployed after-commit hook against isolated in-memory sheets.
function automatic(){
 const sim=simulated(),sheet='模擬單方',line={sheet,code:sim.code,name:'測試品'};
 let step=0;
 const post=(id,action,qty,reverses)=>{
  const date='2026-12-22',time=new Date(Date.UTC(2026,11,22,3,step++)).toISOString();
  const lines=Array.isArray(qty)?qty:[{...line,quantity:qty}];
  sim.logs[action.includes('訂貨')?'orders':'inventory'].push([id,JSON.stringify({time,draft:{id,action,date,lines,reverses}})]);
  assert.equal(sim.after(action).warning,undefined);
 };
 const view=(tab=sheet,c=sim.code)=>sim.projected.find(r=>r[0]===tab+'|'+c)?.slice(2,5);
 return {...sim,post,view,line};
}

test('posting starts only the matching supplier, accumulates receipts and rolls back without a manual close',()=>{
 const {post,view,status,line,read,logs,sync,after,projected}=automatic();
 const second={...line,code:'T-02',name:'第二項',quantity:3};
 const compound={...line,sheet:'模擬複方',quantity:4};
 const other={...line,sheet:'別家單方',quantity:9};
 post('o','訂貨',[{...line,quantity:10},second,compound,other]);
 assert.deepEqual(status(),['待到貨','']);
 post('without-order','進貨',[{...line,code:'Z',quantity:3}]);
 assert.deepEqual(view(),[10,'','待到貨']);
 post('first','進貨',[{...line,quantity:3},{...line,quantity:4}]);
 assert.deepEqual(view(),[10,7,'部分缺藥']);assert.deepEqual(status(),['部分缺藥','30%']);
 assert.deepEqual(view(line.sheet,second.code),[3,0,'缺藥']);
 assert.deepEqual(view(compound.sheet),[4,0,'缺藥']);
 assert.deepEqual(view(other.sheet),[9,'','待到貨']);
 const before=JSON.stringify(projected);
 after('進貨');sync();assert.equal(JSON.stringify(projected),before);
 post('split','進貨',3);assert.deepEqual(status(),['到齊','0%']);
 post('extra','進貨',2);assert.deepEqual(view(),[10,12,'到齊']);assert.deepEqual(status(),['到齊','0%']);
 post('reverse2','沖銷',2,'extra');post('reverse1','沖銷',3,'split');
 assert.equal(JSON.stringify(projected),before);
 post('reverse0','沖銷',7,'first');
 assert.deepEqual(status(),['待到貨','']);assert.deepEqual(view(compound.sheet),[4,'','待到貨']);
 assert.equal(read().groups[0].closed,false);
 assert.equal(logs['藥庫_到貨結單'],undefined);
});

test('same-day overlap assigns a lot once to the newest order, including excess, without backfilling on cancellation',()=>{
 const {post,view,read,status}=automatic();
 post('old','訂貨',10);post('r1','進貨',3);
 const old=()=>JSON.stringify(read().groups.find(g=>g.id==='old'));
 const before=old();
 post('new','訂貨',4);assert.deepEqual(status(),['待到貨','']);
 post('r2','進貨',2);assert.deepEqual(status(),['部分缺藥','50%']);
 post('r3','進貨',5);assert.deepEqual(view(),[4,7,'到齊']);
 assert.equal(old(),before);
 post('cancel','取消訂貨',4,'new');
 assert.deepEqual(view(),[10,3,'部分缺藥']);assert.equal(old(),before);
 post('r4','進貨',1);assert.deepEqual(view(),[10,4,'部分缺藥']);
});

test('receipt of a sibling on an older order cannot turn an already superseded item into a shortage',()=>{
 const {post,read,line,view}=automatic();
 const second={...line,code:'T-02',name:'第二項',quantity:3};
 post('old','訂貨',[{...line,quantity:10},second]);
 post('new','訂貨',6);
 post('r','進貨',[{...line,quantity:4},second]);
 assert.deepEqual(view(),[6,4,'部分缺藥']);
 assert.deepEqual(view(line.sheet,second.code),[3,3,'到齊']);
 const prior=read().groups.find(g=>g.id==='old').lines[0];
 assert.equal(prior.received,0);assert.equal(prior.confirmed,undefined);
});

test('only a confirmed whole no-show needs a reversible marker, and a posted receipt takes precedence',()=>{
 const {post,save,input,status,logs,code,read}=automatic();
 post('o','訂貨',10);
 const missing=input([],'missing');save(missing);save(missing);
 assert.deepEqual(status(),['缺藥','100%']);
 assert.equal(logs['藥庫_到貨結單'].length,2);
 save(input([],'open'));assert.deepEqual(status(),['待到貨','']);
 const stale=input([],'missing');
 save(input([],'missing'));
 post('first','進貨',7);
 assert.deepEqual(status(),['部分缺藥','30%']);
 assert.equal(read().groups[0].noDelivery,undefined);
 assert.throws(()=>save(stale),/已有更新/);
 assert.throws(()=>save(input([],'missing')),/狀態/);
 assert.throws(()=>save(input([[code,'first',7]])),/自動/);
 assert.throws(()=>save(input([],'close')),/狀態/);
 post('undo','沖銷',7,'first');assert.deepEqual(status(),['缺藥','100%']);
 save(input([],'open'));assert.deepEqual(status(),['待到貨','']);
});

test('automatic receipts never leak into historical inputs or previously accepted manual quantities',()=>{
 const {add,inputRows,item,sync,view,read}=historical();
 add('o','訂貨',{A:5,B:5});inputRows.push(inputHeader,sheetLine('A',2),sheetLine('B'));
 sync();const original=JSON.stringify(read().groups),cells=JSON.stringify(inputRows);
 add('o2','訂貨',{A:10},'2026-12-22');
 add('new','進貨',{A:7,B:3},'2026-12-22');sync();
 assert.deepEqual(view('A'),[10,7,'部分缺藥']);
 assert.match(view('B')[1],/舊單實收/);assert.equal(item('B').line.choices.length,0);
 add('cancel','取消訂貨',{A:10},'2026-12-23','o2');sync();
 assert.equal(JSON.stringify(read().groups),original);assert.equal(JSON.stringify(inputRows),cells);
 assert.match(view('A')[1],/舊單實收/);
});
