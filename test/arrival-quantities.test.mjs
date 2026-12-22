import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {arrivalResult_,arrivalRows_} from '../src/arrival-summary.mjs';
import {arrivalHistory} from '../web/arrival-history.mjs';
import {arrivalCell} from '../web/arrival-fields.mjs';
import * as history from '../web/arrival-history.mjs';

const source=readFileSync('gas/cloud/Shortage.gs','utf8');
const sheet='範例單方',code='DEMO-9',name='樣本甲',log='藥庫_到貨結單';
const plain=v=>JSON.parse(JSON.stringify(v));
const line=(quantity=2)=>({sheet,code,name,quantity});
const order=(day,quantity=1,id='o'+day,date='2026-11-'+day)=>({
 time:date+'T12:00:00Z',draft:{action:'訂貨',id,date,lines:[line(quantity)]}
});
const legacy=[order(17),order(18),order(26,2)];
const newer=order(23,10,'new','2026-12-23');
const receipt={time:'2026-12-23T13:00:00Z',draft:{id:'r1',action:'進貨',date:'2026-12-23',lines:[line(5)]}};
const entry=(g,i=0)=>({g,line:g.lines[i]});
const draft=(g,value,target=g.lines[0].edit?.target)=>({key:g.key,code,target,value});

// Run the deployed entry points. The only writable ranges in this workbook
// are the one E cell, the one M cell and the existing append-only event log.
function fixture(orders=legacy,receipts=[]){
 const events=[],writes=[],ids={'舊單實收':11,[sheet]:12,[log]:13,'缺藥比對':14};
 let lock=false;
 const row=['範例單方',code,name,2,'','待核對','','2026-11-26','o26',2,''];
 const manual=[[],['廠商分頁','編號','藥品名稱','訂購（瓶）','實收（瓶）','核對結果','缺藥率','訂貨日','訂單編號','比對列','有效實收'],row];
 const vendor=[[],Array(13).fill(''),['',code,'',name,777,...Array(7).fill(''),'']];
 vendor[1][12]='入貨量';
 const index=[[],[sheet+'|'+code,name,2,'','待核對','2026-11-26','o26','','']];
 const tables={'舊單實收':manual,[sheet]:vendor,'缺藥比對':index,[log]:[['事件編號','資料JSON','更新時間']]};
 const formulas={'舊單實收':{3:{10:'=XMATCH(...)',11:'=IFERROR(...)'}},'缺藥比對':{2:{4:"=IFERROR(XLOOKUP(ROW(),'舊單實收'!$J$3:$J,'舊單實收'!$K$3:$K,\"\",0),\"\")",5:'=IF(ISNUMBER(D2),...)'}},[sheet]:{3:{}}};
 const ss={getSheetByName:title=>{
  const rows=tables[title]; if(!rows)return null;
  return {getLastRow:()=>rows.length,getSheetId:()=>ids[title],getMaxColumns:()=>22,
   getRange:(r,c,h=1,w=1)=>{
    const grid=fn=>Array.from({length:h},(_,i)=>Array.from({length:w},(_,j)=>fn(i+r,j+c)));
    const values=()=>grid((i,j)=>rows[i-1]?.[j-1]??'');
    const f=()=>grid((i,j)=>formulas[title]?.[i]?.[j]||'');
    return {getValues:values,getDisplayValues:values,getDisplayValue:()=>values()[0][0],getFormulas:f,getFormula:()=>f()[0][0]};
   }};
 }};
 const ctx=vm.createContext({
  ERP:{orders:'orders',inventory:'inventory',log:'in',orderLog:'out'},
  LockService:{getScriptLock:()=>({tryLock:()=>lock=true,releaseLock:()=>{lock=false;}})},
  Session:{getActiveUser:()=>({getEmail:()=>'qa@example.test'})},SpreadsheetApp:{openById:()=>ss},
  Utilities:{DigestAlgorithm:{},Charset:{},computeDigest:(_,s)=>createHash('sha256').update(s).digest(),base64EncodeWebSafe:b=>b.toString('base64')},
  Sheets:{Spreadsheets:{batchUpdate:({requests},book)=>{
   assert.ok(lock);assert.equal(book,'inventory');
   writes.push(plain(requests));
   for(const r of requests){
    if(r.appendCells){
     assert.equal(r.appendCells.sheetId,13);
     events.push(JSON.parse(r.appendCells.rows[0].values[1].userEnteredValue.stringValue));continue;
    }
    const {start,rows,fields}=r.updateCells;
    assert.equal(fields,'userEnteredValue');assert.equal(rows.length,1);assert.equal(rows[0].values.length,1);
    const n=rows[0].values[0].userEnteredValue?.numberValue??'';
    if(start.sheetId===11){
     assert.equal(start.rowIndex,2);assert.equal(start.columnIndex,4);
     row[4]=n;row[10]=n;index[1][3]=n;
    }else{
     assert.equal(start.sheetId,12);assert.equal(start.rowIndex,2);assert.equal(start.columnIndex,12);
     vendor[2][12]=n;index[1][7]=n;
    }
   }
  }}}
 });
 vm.runInContext(source,ctx);
 ctx.shortageReadTables_=()=>({out:orders,in:receipts,[log]:events});
 const headers=vm.runInContext('ARRIVAL_M_HEADERS',ctx);
 index[0]=['分頁與編號','藥品名稱','訂購量','實到量','狀態','訂貨日','訂單編號',...headers.slice(0,2),...Array(6).fill(''),...headers.slice(2)];
 if(orders.includes(newer)){
  row[9]=0;row[5]='非目前訂單';
  index[1]=[sheet+'|'+code,name,10,5,'部分缺藥',newer.draft.date,newer.draft.id,'','new|範例'];
  formulas['缺藥比對'][2]={4:'=IFERROR(MAX(5,H2),"")',5:'=IF(ISNUMBER(D2),...)',8:"=INDEX('範例單方'!$M$3:$M,1)"};
 }
 const read=()=>plain(ctx.arrivalRead_());
 const request=items=>({kind:'quantities',operationId:'AR-'+randomUUID(),revision:read().revision,items});
 return {read,request,save:ctx.arrivalSave_,writes,events,manual,row,index,vendor,formulas,locked:()=>lock};
}

test('the overview offers a separate input for each of the three orders, including after a partial delivery',()=>{
 const {read}=fixture(),entries=read().groups.map(g=>entry(g));
 assert.deepEqual(entries.map(x=>x.line.edit?.target),['E','history','history']);
 const html=arrivalHistory(entries,String,true);
 assert.equal((html.match(/data-arrival-qty=/g)||[]).length,3);
 assert.match(html,/inputmode="numeric"/);assert.match(html,/不會.*入庫/);
 assert.doesNotMatch(arrivalHistory(entries,String),/data-arrival-qty/);
 assert.match(arrivalCell({stockout:'部分缺藥',shortage:'50%',arrivalKey:'key',drug:name},String,'status'),/data-arrival-history/);
});

test('blank, zero, partial and excess have distinct previews and bad input never becomes zero',()=>{
 const {read}=fixture(),x=entry(read().groups[0]),p=value=>history.arrivalQuantityPreview(x,value);
 assert.equal(p('').rate,null);assert.equal(p('').item,undefined);
 assert.equal(p('0').rate,1);assert.equal(p('0').item.value,0);
 assert.equal(p('1').rate,.5);assert.equal(p('1').short,1);
 assert.equal(p('2').rate,0);assert.equal(p('3').short,0);
 for(const raw of ['-1','1.2','1e3','  ','9999999999999999','+5','2瓶'])assert.ok(p(raw).error,raw);
});

test('hosted transport can omit null properties: untouched blanks never become changes or zeroes',()=>{
 const {read,request,save,row,writes}=fixture();
 const hosted=()=>JSON.parse(JSON.stringify(read().groups,(_,v)=>v===null?undefined:v));
 const before=hosted();
 const preview=values=>hosted().flatMap((g,i)=>history.arrivalQuantityPreview(entry(g),values[i]).item||[]);
 assert.deepEqual(preview(['','','']),[]);
 const change=preview(['1','','']);
 assert.deepEqual(change,[draft(before[0],1)]);
 save(request(change));assert.equal(row[4],1);
 const clear=preview(['','','']);
 assert.deepEqual(clear,[draft(before[0],'clear')]);
 const clearRequest=request(clear);
 save(clearRequest);save(clearRequest);
 assert.equal(row[4],'');assert.equal(writes.length,2);
 assert.equal(history.arrivalQuantitiesMatch(hosted(),clear),true);
 assert.deepEqual(preview(['','0','']),[draft(before[1],0)]);
});

test('one locked batch writes only E and the two distinct historical lines. Read back, correct, clear and replay safely',()=>{
 const {read,request,save,writes,events,row,vendor,locked}=fixture();
 const inputs=(values)=>request(read().groups.map((g,i)=>draft(g,values[i])));
 const first=inputs([1,0,1]);
 save(first);save(first);
 assert.equal(locked(),false);assert.equal(writes.length,1);assert.equal(writes[0].length,2);assert.equal(events.length,1);
 assert.equal(row[4],1);assert.equal(vendor[2][12],'');assert.equal(vendor[2][4],777);
 const groups=read().groups;
 assert.deepEqual(groups.map(g=>arrivalResult_(entry(g)).rate),[.5,1,0]);
 assert.equal(history.arrivalQuantitiesMatch(groups,first.items),true);
 assert.deepEqual(groups.map(g=>g.lines[0].edit.value),[1,0,1]);
 assert.throws(()=>save({...first,items:[{...first.items[0],value:2}]}),/衝突/);
 save(request([draft(groups[1],1)]));
 assert.equal(writes[1].length,1);assert.equal(row[4],1);
 assert.equal(arrivalRows_(read().groups)[0][3],1);
 assert.equal(history.arrivalQuantitiesMatch(read().groups,first.items),false);
 save(inputs([null,null,null]));
 assert.equal(row[4],'');assert.deepEqual(read().groups.map(g=>arrivalResult_(entry(g)).rate),[null,null,null]);
 assert.equal(events.length,3);
});

test('M is for a current, uniquely matched automatic order only. Posting and manual totals never add',()=>{
 const {read,request,save,row,vendor}=fixture([...legacy,newer],[receipt]);
 const current=()=>read().groups[0],p=raw=>history.arrivalQuantityPreview(entry(current()),raw);
 assert.equal(current().lines[0].edit.target,'M');
 assert.equal(p('3').rate,.5);assert.equal(p('8').short,2);
 save(request([draft(current(),8)]));
 assert.equal(vendor[2][12],8);assert.equal(row[4],'');assert.equal(current().lines[0].received,8);
 assert.equal(p('').short,5);
 save(request([draft(current(),0)]));
 assert.equal(vendor[2][12],0);assert.equal(current().lines[0].received,5);
 save(request([draft(current(),null)]));
 assert.equal(vendor[2][12],'');assert.equal(current().lines[0].received,5);
 assert.equal(vendor[2][4],777);
 assert.ok(!read().groups[1].lines[0].edit);
});

test('identity, stale revision, invalid input, wrong range, duplicates and formulas fail closed with no partial write',()=>{
 const {read,request,save,writes,row,manual,index,formulas,locked}=fixture();
 const [current,older]=read().groups;
 const good=draft(current,1),hist=draft(older,0);
 for(const value of [-1,1.2,'3','',false,Number.MAX_SAFE_INTEGER,undefined]){
  assert.throws(()=>save(request([hist,{...good,value}])));
 }
 for(const items of [[],[good,good],[good,{...hist,code:'T'}],[{...good,target:'M'}],[{...good,key:'x'}],[{...good,range:'B3'}],[draft(current,null)]]){
  assert.throws(()=>save(request(items)));
 }
 const stale=request([good]);row[4]=row[10]=2;
 assert.throws(()=>save(stale),/到貨資料已有更新，本次未寫入/);row[4]=row[10]='';
 formulas['舊單實收'][3][5]='=""';assert.throws(()=>save(request([hist,good])));delete formulas['舊單實收'][3][5];
 index[1][6]='wrong';assert.throws(()=>save(request([good])));index[1][6]='o26';
 manual.push(row.slice());assert.throws(()=>save(request([good])));manual.pop();
 row[2]='另一個品項';assert.throws(()=>save(request([good])));
 assert.equal(locked(),false);assert.equal(writes.length,0);
});
test('reject formula, mismatched, duplicate, stale and superseded M destinations; never redirect to another order',()=>{
 const {read,request,save,writes,vendor,index,formulas}=fixture([newer]);
 const item=draft(read().groups[0],5);
 vendor.push(vendor[2]);assert.throws(()=>save(request([item])));vendor.pop();
 vendor[2][3]='不同藥名';assert.throws(()=>save(request([item])));vendor[2][3]=name;
 formulas[sheet][3][13]='=""';assert.throws(()=>save(request([item])));delete formulas[sheet][3][13];
 vendor[2][12]=3;assert.throws(()=>save(request([item])));vendor[2][12]='';
 index[1][6]='not-new';index[1][8]='not-new|範例';
 assert.throws(()=>save(request([item])));assert.ok(!read().groups[0].lines[0].edit);
 assert.equal(writes.length,0);
});

test('M is never written under an incorrect date, quantity or a broken formula even if the id matches',()=>{
 for(const fault of ['date','quantity','formula','blank']){
  const {read,save,request,writes,index,formulas}=fixture([newer]);
  const x=draft(read().groups[0],4);
  if(fault==='date')index[1][5]='2026-12-22';
  if(fault==='quantity')index[1][2]=3;
  if(fault==='formula')formulas['缺藥比對'][2][8]='=1-1';
  if(fault==='blank')formulas['缺藥比對'][2][4]='';
  assert.throws(()=>save(request([x])),undefined,fault);
  assert.equal(writes.length,0);
 }
});

test('a pending automatic order stays pending until explicit zero, and clearing restores pending',()=>{
 const {read,save,request,vendor}=fixture([newer]);
 const latest=()=>entry(read().groups[0]);
 assert.equal(history.arrivalQuantityPreview(latest(),'').status,'待到貨');
 save(request([draft(latest().g,0)]));
 assert.equal(vendor[2][12],0);
 assert.equal(arrivalResult_(latest()).rate,1);
 assert.equal(history.arrivalQuantityPreview(latest(),'').rate,null);
 save(request([draft(latest().g,null)]));
 assert.equal(arrivalResult_(latest()).status,'待到貨');
});

test('same-day earlier orders have independent identities, and a later decision never gets replaced',()=>{
 const a=order(18,1,'same-day-a'),b=order(18,1,'same-day-b');
 const {read,save,request,events}=fixture([a,b,legacy.at(-1)]);
 const [,one,two]=read().groups;
 save(request([draft(one,1),draft(two,0)]));
 assert.deepEqual(read().groups.slice(1).map(g=>[g.id,g.lines[0].received]),[[one.id,1],[two.id,0]]);
 events.push({operationId:'prior',kind:'legacy',items:[{key:one.key,code,used:[],paper:0,mode:'confirm'}]});
 const after=read().groups[1].lines[0];
 assert.ok(!after.edit);assert.equal(after.received,0);assert.equal(after.decisionId,'prior');
 assert.throws(()=>save(request([draft(one,0)])));
});

test('an archived line or a forged different product cannot be included even with a fresh revision',()=>{
 const last=order(26,2);
 last.draft.lines.push({sheet,code:'Other',name:'其他樣本',quantity:3});
 const prior=order(17);
 prior.draft.lines.push({sheet,code:'Other',name:'其他樣本',quantity:3});
 const {read,save,request,writes}=fixture([prior,...Array.from({length:9},(_,i)=>order(10+i,1,'prev'+i)),last]);
 const groups=read().groups;
 assert.throws(()=>save(request([draft(groups[0],1),draft(groups.at(-1),1)])));
 assert.throws(()=>save(request([draft(groups[0],1),{key:groups.find(g=>g.id===prior.draft.id).key,code:'Other',target:'history',value:1}])));
 assert.equal(writes.length,0);
});
