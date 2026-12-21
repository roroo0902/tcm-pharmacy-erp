import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {createHash,randomUUID} from 'node:crypto';
import {arrivalIndex,arrivalFields,arrivalDefaults} from '../web/arrival-fields.mjs';
function simulated(){
 const tab='藥庫_到貨結單',sheet='模擬單方',code='T-01',name='測試品';
 const logs={orders:[['交易編號']],inventory:[['交易編號']]};
 const add=(id,action,q,reverses)=>logs[action.includes('訂貨')?'orders':'inventory'].push([id,JSON.stringify({time:'2026-12-16T05:00:00Z',draft:{id,action,date:'2026-12-16',reverses,lines:[{sheet,name,code,quantity:q}]}})]);
 const projected=[];
 const projection={getSheetId:()=>123,getMaxRows:()=>50,getLastRow:()=>1+projected.length,getRange:()=>({getDisplayValues:()=>[['分頁與編號','藥品名稱','訂購量','實到量','狀態','訂貨日','訂單編號']]})};
 const ss={getSheets:()=>Object.keys(logs).map((t,i)=>({getName:()=>t,getSheetId:()=>i})),getSheetByName:t=>t==='缺藥比對'?projection:logs[t]?{getSheetId:()=>904295010}:null};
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
 return {code,add,read,status,input,save:ctx.arrivalSave_,sync:ctx.arrivalSync_,after:ctx.arrivalAfterCommit_,logs,projected};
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
