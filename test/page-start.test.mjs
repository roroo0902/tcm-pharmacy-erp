import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

test('period sources resolve stable IDs in one metadata read without walking Sheet objects',()=>{
 const context={ERP:{inventory:'stock'},erpInventoryRegistry_:()=>({sources:[{brand:'甲',category:'單方',gid:0}]}),
  Sheets:{Spreadsheets:{get:()=>({sheets:[{properties:{sheetId:0,title:'甲新單方'}}]})}}};
 vm.runInNewContext(readFileSync('gas/cloud/order-catalog.gs','utf8'),context);
 assert.equal(context.erpOrderSources_({},false)[0].name,'甲新單方');
 context.Sheets.Spreadsheets.get=()=>({sheets:[]});
 assert.throws(()=>context.erpOrderSources_({},false),/不存在/);
});

function serve(page, overrides={}, params={}) {
 let html='<body></body>',allowed=false;
 const output={getContent:()=>html,setContent(value){html=value;},addMetaTag(){return this;},setTitle(){return this;}};
 const calls=[],value={label:'</script><img src=x>$&'};
 const context={
  HtmlService:{createHtmlOutputFromFile:()=>output},loss3Actor_(){},orderDeliveryAuth_(){allowed=true;},
  ERP:{inventory:'inv',orders:'ord',log:'inventory',orderLog:'orders'},LOSS3:{inventory:'inv',log:'loss'},
  periodToday_:()=>'2026-12-13',
  erpDirect(op,input){assert.ok(allowed);calls.push(op);return value;},
  Sheets:{Spreadsheets:{Values:{
   batchGet(id,{ranges}){assert.ok(allowed);calls.push(id);return {valueRanges:ranges.map(range=>({values:[[range]]}))};},
   batchGetByDataFilter(request,id){assert.ok(allowed);assert.equal(id,'ord');assert.equal(request.dataFilters[0].gridRange.sheetId,1285090474);return {valueRanges:[{valueRange:{values:[['','編號']]}}]};}
  }}},...overrides
 };
 vm.runInNewContext(readFileSync('gas/loss/WebApp.gs','utf8'),context);
 context.doGet({parameter:{page,...params}});
 const json=html.match(/id="erp-page-start"[^>]*>(.*?)<\/script>/s)?.[1];
 assert.ok(!json?.includes('<'));
 return {calls,initial:json&&JSON.parse(json)};
}

test('only fixed read plans run on initial GET, behind both gates',()=>{
 for(const [page,input] of Object.entries({orders:{orderGrid:true},receive:{receipt:true},items:{supplierGrid:true},photoReceive:{supplierGrid:true},shortage:{supplierGrid:true}})){
  const {initial,calls}=serve(page,{}, {operation:'commit',sheet:'other'});
  assert.equal(initial.page,page);
  assert.deepEqual(initial.reads.find(r=>r.operation==='readOrderCatalog').input,input);
  assert.equal(calls.includes('commit'),false);
  assert.equal(calls.includes('readLossPeriod'),false);
  assert.equal(calls.includes('readShortage'),page==='shortage');
  assert.equal(calls.includes('readStaff'),['orders','receive','items','photoReceive'].includes(page));
 }
 assert.deepEqual(serve('backup').calls,[]);
 assert.equal(serve('__proto__').initial,undefined);
 assert.equal(serve('history',{}, {orderId:'ERP-abc123456'}).initial,undefined);
 assert.throws(()=>serve('receive',{loss3Actor_(){throw Error('blocked');}}),/blocked/);
 assert.equal(serve('receive',{orderDeliveryAuth_(){throw Error('blocked');}}).initial,undefined);
 assert.deepEqual(serve('orders',{erpDirect(){throw Error('retry');}}).initial.reads,[]);
});

test('daily startup uses the server date, yields on contention and retains the interactive read',()=>{
 const {initial,calls}=serve('loss',{erpDailyLossGrid_(input,initial){
  assert.equal(initial,true);return {date:input.date,loss:[]};
 }},{date:'2000-12-10'});
 assert.deepEqual(calls,['readStaff']);
 assert.equal(initial.reads[0].operation,'readDailyLossGrid');
 assert.equal(initial.reads[0].input.date,'2026-12-13');
 for(const fn of [()=>undefined,()=>{throw Error('busy');}]){
  const response=serve('loss',{erpDailyLossGrid_:fn});
  assert.deepEqual(response.initial.reads.map(r=>r.operation),['readStaff']);
 }
});

test('planning uses default form dates',()=>{
 const first=serve('orderPlanning').initial.reads[0];
 assert.deepEqual(first.input,{sheet:'科達單方',start:'2026-12-10',end:'2026-12-13'});
 assert.deepEqual(first.value.legacy,[['','編號']]);
});

test('three logs use two bounded batches with stable widths and order',()=>{
 const {calls,initial}=serve('history');
 assert.deepEqual(calls,['inv','ord']);
 assert.deepEqual(initial.reads.map(r=>[r.input.log,r.value.values[0].length]),[['inventory',9],['loss',14],['orders',9]]);
});

test('one-time hosted reads require a fresh, exact operation and input match and never serve writes',async()=>{
 const {installPageReads,takePageRead,clearPageReads}=await import('../web/initial-reads.mjs');
 const {initial}=serve('receive');
 const element=()=>({remove(){},textContent:JSON.stringify(initial)});
 initial.reads.push({operation:'commit',value:{ok:true},input:null});
 assert.equal(installPageReads(element()),'receive');
 assert.equal(takePageRead('commit'),undefined);
 assert.equal(takePageRead('readOrderCatalog',{supplierGrid:true}),undefined);
 assert.ok(takePageRead('readOrderCatalog',{receipt:true}));
 assert.equal(takePageRead('readOrderCatalog',{receipt:true}),undefined);
 clearPageReads();
 assert.equal(takePageRead('readStaff'),undefined);
 initial.readAt=1;
 installPageReads(element());
 assert.equal(takePageRead('readStaff'),undefined);
 assert.equal(installPageReads({remove(){},textContent:'oops'}),undefined);
});
