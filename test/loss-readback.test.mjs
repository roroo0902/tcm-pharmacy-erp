import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';import {lossCalculation,createLossLoader,readLossWithTimeout} from '../web/loss-readback.mjs';
test('readback calculations retain typed total against new posted and stock',()=>{assert.deepEqual(lossCalculation('5',{posted:2,bottles:10}),{delta:'扣 3 瓶',after:'7 瓶',insufficient:false});assert.deepEqual(lossCalculation('1',{posted:2,bottles:10}),{delta:'加回 1 瓶',after:'11 瓶',insufficient:false});assert.equal(lossCalculation('5',{posted:3,bottles:9}).after,'7 瓶');assert.equal(lossCalculation('',{posted:2,bottles:10}).after,'—');assert.equal(lossCalculation('-1',{posted:2,bottles:10}).delta,'數量無效');assert.equal(lossCalculation('1',{posted:null,bottles:10}).delta,'無法核對');});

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
test('failed reads can be retried',async()=>{let n=0;const load=createLossLoader(()=>{if(!n++)throw Error('offline');return 7;});await assert.rejects(load('2026-11-01'),/offline/);assert.equal(await load('2026-11-01'),7);});

test('stalled loss catalog reads time out and the next read can retry',async()=>{
 let resolveSlow,calls=0;
 const load=createLossLoader(()=>readLossWithTimeout(()=>calls++?Promise.resolve('fresh'):new Promise(resolve=>{resolveSlow=resolve;}),10));
 await assert.rejects(load('2026-11-14'),/讀取逾時/);
 assert.equal(await load('2026-11-14'),'fresh');
 resolveSlow('stale');
});
