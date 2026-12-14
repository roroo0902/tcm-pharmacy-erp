import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const date='2026-12-15', current='本次單方', legacy='其他單方';
const key=JSON.stringify([date,current,'X']);
function display({kind='current',before=0,total=2}={}){
 const visited=[],written=[],batches=[];
 const sheet=({header='當日累計耗損',formula='',day=date}={})=>({
  getLastRow:()=>3,
  getRange:(r,c)=>({
   getValue:()=>day,
   getValues:()=>r===1?[[day,day],[header,'已入帳耗損']]:[['X','甲']],
   getFormula:()=>formula,getFormulas:()=>[['']],
   setValue:v=>written.push([r,v]),setValues:v=>written.push([c,v[0][0]])
  })
 });
 const book={getSheetByName(name){
  visited.push(name);
  if(name===legacy)return sheet({formula:'=TODAY()',header:'今日耗損表'});
  if(kind==='missing')return null;
  if(kind==='legacy')return sheet({formula:'=TODAY()',header:'今日耗損表'});
  if(kind==='formula')return sheet({formula:'=TODAY()'});
  if(kind==='otherDate')return sheet({day:'2026-11-01'});
  return sheet();
 }};
 const c=vm.createContext({
  SpreadsheetApp:{openById:()=>book},
  erpOrderSources_:()=>[{name:legacy},{name:current}],
  LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})},
  Utilities:{formatDate:()=>date},
  Sheets:{Spreadsheets:{batchUpdate:b=>batches.push(b)}}
 });
 vm.runInContext(readFileSync('gas/loss/Code.gs','utf8'),c);
 const ledger={sh:{getSheetId:()=>9},latest:new Map([[key,{total:before,name:'甲',revision:1}]])};
 c.loss3Actor_=()=>'operator';c.loss3Hash_=v=>JSON.stringify(v);c.lossLedgerRead_=()=>ledger;
 c.loss3Read_=()=>({token:'ok',draft:{date,actor:'staff'},ledger,log:{getSheetId:()=>5},plan:[
  {key,sheet:current,sheetId:1,row:2,code:'X',name:'甲',date,before,total,revision:1,delta:total-before,stockAfter:15-total},
  {key:'unchanged',sheet:legacy,sheetId:2,code:'Y',name:'乙',total:0,delta:0}
 ]});
 const result=c.lossV3Commit({},'ok');
 return {visited,written,batches,result,ledger};
}
test('refresh only the changed supplier using committed totals even with a stale read cache',()=>{
 const {visited,written,batches,result,ledger}=display();
 assert.equal(batches.length,1);
 assert.equal(result.warning,'');
 assert.deepEqual(visited,[current]);
 assert.deepEqual(written,[[5,2],['E1',date]]);
 assert.equal(ledger.latest.get(key).total,0);
});
test('no-op and missing, legacy or other-date input sheets never produce unrelated writes or warnings',()=>{
 for(const args of [{before:2},{kind:'missing'},{kind:'legacy'},{kind:'otherDate'}]){
  const {visited,written,result,batches}=display(args);
  assert.deepEqual(written,[]);assert.equal(result.warning,'');
  assert.deepEqual(visited,args.before===2?[]:[current]);assert.equal(batches.length,args.before===2?0:1);
 }
});
test('a formula in the changed V3 display is protected and a real warning survives',()=>{
 const {visited,written,result,batches}=display({kind:'formula'});
 assert.deepEqual(visited,[current]);assert.deepEqual(written,[]);assert.equal(batches.length,1);
 assert.match(result.warning,/耗損表顯示尚未更新/);assert.equal(result.count,1);
});
test('reducing a cumulative total refreshes the posted cell to zero, never the old cached value',()=>{
 const {result,written}=display({before:3,total:0});
 assert.equal(result.warning,'');assert.deepEqual(written,[[5,0],['E1',date]]);
});
