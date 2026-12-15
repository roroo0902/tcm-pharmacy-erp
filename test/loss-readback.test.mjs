import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';import {lossCalculation,createLossLoader,readLossWithTimeout} from '../web/loss-readback.mjs';
test('readback calculations retain typed total against new posted and stock',()=>{assert.deepEqual(lossCalculation('5',{posted:2,bottles:10}),{delta:'扣 3 瓶',after:'7 瓶',insufficient:false});assert.deepEqual(lossCalculation('1',{posted:2,bottles:10}),{delta:'加回 1 瓶',after:'11 瓶',insufficient:false});assert.equal(lossCalculation('5',{posted:3,bottles:9}).after,'7 瓶');assert.equal(lossCalculation('',{posted:2,bottles:10}).after,'—');assert.equal(lossCalculation('-1',{posted:2,bottles:10}).delta,'數量無效');assert.equal(lossCalculation('1',{posted:null,bottles:10}).delta,'無法核對');});

test('late E formula display is identity checked and never changes the booked count or stock',async()=>{
 const {fillLossFormulaDisplays,verifiedLossCatalog}=await import('../web/loss-readback.mjs');
 const date='2026-12-15',sheet='甲單方';
 const read=()=>verifiedLossCatalog({date,sources:[{name:sheet,gid:1,brand:'甲',category:'單方'}],
  sheets:{[sheet]:[['','編號','','藥品名稱'],['','','','','','','未拆封'],['','A','','甲藥','','','10']]},
  loss:[{sheet,row:3,code:'A',name:'甲藥',posted:1,stock:10,pendingPrice:true}]},date).rows[0];
 for(const [change,expected] of [[{},18000],[{unitPriceCents:0},0],[{code:'B'},undefined],[{id:'1:4'},undefined],[{pendingPrice:true},undefined]]){
  const r=read();
  assert.equal(r.pendingPrice,true);
  fillLossFormulaDisplays([r],[{...r,pendingPrice:false,unitPriceCents:18000,bottles:9,posted:2,...change}]);
  assert.equal(r.unitPriceCents,expected);assert.equal(r.pendingPrice,false);
  assert.equal(r.bottles,10);assert.equal(r.posted,1);
 }
});
test('initial JSON and a refresh with omitted nulls agree on pending loss rows and genuine zeros',async()=>{
 const {verifiedLossCatalog}=await import('../web/loss-readback.mjs');
 const date='2026-12-13',sheet='甲單方';
 const check=entry=>verifiedLossCatalog({date,sources:[{name:sheet,gid:1,brand:'甲',category:'單方'}],
  sheets:{[sheet]:[['','編號','','藥品名稱'],['','','','','','','未拆封'],['','A','','甲藥','3','','0']]},
  loss:[{sheet,row:3,code:'A',name:'甲藥',...entry}]},date).rows[0];
 const error='庫存或更新日期無法核對';
 assert.deepEqual(check({error}),check({stock:null,posted:null,error}));
 assert.equal(check({stock:2,error:'缺編號'}).posted,null);
 assert.equal(check({stock:0,posted:0}).posted,0);
 assert.equal(check({stock:0,posted:0}).bottles,0);
});

test('rapid switches share one read and a later refresh gets fresh data',async()=>{let count=0,done;const load=createLossLoader(()=>{count++;return new Promise(resolve=>done=resolve);});const requests=Array.from({length:6},()=>load('2026-11-01'));await Promise.resolve();assert.equal(count,1);assert.ok(requests.every(p=>p===requests[0]));done('first');assert.deepEqual(await Promise.all(requests),Array(6).fill('first'));const next=load('2026-11-01');await Promise.resolve();assert.equal(count,2);done('fresh');assert.equal(await next,'fresh');});
test('formula display refresh fills only the matching blocked cells and never replaces an editable row',async()=>{
 const {fillLossFormulaDisplays}=await import('../web/loss-readback.mjs');
 const a={id:'1:3',name:'甲單方',code:'藥1',drug:'甲',posted:null,bottles:null,postedError:'庫存或更新日期無法核對',pendingFormula:true};
 for(const [diff,expected] of [[{},14],[{bottles:0},0],[{name:'乙單方'},null],[{id:'1:4'},null],[{code:'藥2'},null],[{drug:'乙'},null],[{posted:1,postedError:''},null],[{bottles:null},null]]){
  const row={...a},editable={...a,id:'1:5',bottles:42,posted:1,postedError:'',pendingFormula:false};
  const before={...editable};
  fillLossFormulaDisplays([row,editable],[{...a,bottles:14,pendingFormula:false,...diff},{...editable,bottles:4}]);
  assert.equal(row.bottles,expected);assert.equal(row.pendingFormula,false);assert.equal(row.posted,null);
  assert.equal(row.postedError,a.postedError);assert.deepEqual(editable,before);
 }
});
test('failed reads can be retried',async()=>{let n=0;const load=createLossLoader(()=>{if(!n++)throw Error('offline');return 7;});await assert.rejects(load('2026-11-01'),/offline/);assert.equal(await load('2026-11-01'),7);});

test('stalled loss catalog reads time out and the next read can retry',async()=>{
 let resolveSlow,calls=0;
 const load=createLossLoader(()=>readLossWithTimeout(()=>calls++?Promise.resolve('fresh'):new Promise(resolve=>{resolveSlow=resolve;}),10));
 await assert.rejects(load('2026-11-14'),/讀取逾時/);
 assert.equal(await load('2026-11-14'),'fresh');
 resolveSlow('stale');
});
