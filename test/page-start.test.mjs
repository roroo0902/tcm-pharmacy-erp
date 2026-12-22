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

function photoSources() {
 const calls=[];
 const registry=[['啟用','廠商','類別','工作表ID','顯示順序'],[true,'甲','單方',0,1],[false,'乙','複方',1,2]];
 const api={
  Values:{get(){calls.push('registry');return {values:registry};}},
  get(){calls.push('metadata');return {sheets:[{properties:{sheetId:0,title:'甲新單方'}}]};}
 };
 const book={getSheetByName:()=>({}),getSheets(){assert.fail('unexpected tab scan');}};
 const ctx=vm.createContext({ERP:{inventory:'stock'},Sheets:{Spreadsheets:api},
  SpreadsheetApp:{openById(id){assert.equal(id,'stock');calls.push('open');return book;}}});
 for(const file of ['Overview.gs','order-catalog.gs'])vm.runInContext(readFileSync('gas/cloud/'+file,'utf8'),ctx);
 return {read:()=>structuredClone(ctx.erpOrderSources_(undefined,false)),api,book,calls,ctx};
}

test('writing paths validate every enabled supplier header in one ID batch and revalidate on each call',()=>{
 const {api,ctx,calls}=photoSources();
 const rows=api.Values.get().values;
 calls.length=0;
 rows.push([true,'丙','OTC',20,3]);
 let broken=false;
 api.Values.batchGetByDataFilter=({dataFilters,valueRenderOption},id)=>{
  calls.push('headers');
  assert.equal(id,'stock');assert.equal(valueRenderOption,'FORMATTED_VALUE');
  assert.deepEqual(Array.from(dataFilters,f=>f.gridRange.sheetId),[0,20]);
  return {valueRanges:dataFilters.map(f=>{
   const g=f.gridRange;
   assert.equal(g.endRowIndex,2);assert.equal(g.endColumnIndex,7);
   const name=g.sheetId===0?'甲新單方':'丙OTC';
   const values=[['','編號','','藥品名稱',broken&&g.sheetId===20?'錯誤':'價格'],['','','','','','','未拆封']];
   return {dataFilters:[f],valueRange:{range:"'"+name+"'!A1:G2",values}};
  }).reverse()};
 };
 assert.deepEqual(Array.from(ctx.erpOrderSources_(),s=>s.name),['甲新單方','丙OTC']);
 broken=true;
 assert.throws(()=>ctx.erpOrderSources_(),/丙OTC 欄位格式/);
 assert.deepEqual(calls,['registry','headers','registry','headers']);
});

test('photo supplier validation reads only the registry and current titles, including renamed tabs',()=>{
 const {read,api,calls}=photoSources();
 assert.deepEqual(read(),[{brand:'甲',category:'單方',gid:0,name:'甲新單方'}]);
 assert.deepEqual(calls,['registry','metadata']);
 api.get=()=>({sheets:[{properties:{sheetId:0,title:'甲舊庫存'}}]});
 assert.throws(read,/廠商名稱或分類無效/);
 api.get=()=>({sheets:[]});
 assert.throws(read,/工作表ID不存在/);
 assert.ok(!calls.includes('open'));
});

test('photo supplier validation propagates access failures instead of discovering unapproved tabs',()=>{
 const {read,api,calls}=photoSources();
 api.get=()=>{throw Error('metadata denied');};
 assert.throws(read,/metadata denied/);
 assert.deepEqual(calls,['registry']);
 api.Values.get=()=>{throw Error('registry denied');};
 assert.throws(read,/registry denied/);
});

test('missing supplier registry still discovers eligible tabs and the native path checks headers',()=>{
 const {read,api,book,ctx,calls}=photoSources();
 api.Values.get=()=>{throw Error('Unable to parse range');};
 book.getSheetByName=()=>null;
 book.getSheets=()=>['甲單方','測試甲單方','備份乙複方','庫存'].map((name,id)=>({
  getName:()=>name,getSheetId:()=>id,getRange:()=>({getDisplayValues:()=>[['bad']]})
 }));
 assert.deepEqual(read(),[{brand:'甲',category:'單方',gid:0,name:'甲單方'}]);
 assert.ok(calls.includes('open'));
 calls.length=0;
 assert.throws(()=>ctx.erpOrderSources_(),/欄位格式不符/);
 assert.deepEqual(calls,['open']);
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
 for(const [page,input] of Object.entries({orders:{orderGrid:true},receive:{receipt:true},items:{supplierGrid:true},photoReceive:{supplierGrid:true}})){
  const {initial,calls}=serve(page,{}, {operation:'commit',sheet:'other'});
  assert.equal(initial.page,page);
  assert.deepEqual(initial.reads.find(r=>r.operation==='readOrderCatalog').input,input);
  assert.equal(calls.includes('commit'),false);
  assert.equal(calls.includes('readLossPeriod'),false);
  assert.equal(calls.includes('readShortage'),false);
  assert.equal(calls.includes('readStaff'),['orders','receive','items','photoReceive'].includes(page));
 }
 assert.deepEqual(serve('backup').calls,[]);
 assert.equal(serve('__proto__').initial,undefined);
 assert.equal(serve('history',{}, {orderId:'ERP-abc123456'}).initial,undefined);
 assert.throws(()=>serve('receive',{loss3Actor_(){throw Error('blocked');}}),/blocked/);
 assert.equal(serve('receive',{orderDeliveryAuth_(){throw Error('blocked');}}).initial,undefined);
 assert.deepEqual(serve('orders',{erpDirect(){throw Error('retry');}}).initial.reads,[]);
});

test('shortage starts with the same inventory snapshot as overview, behind the existing authorization gate',async()=>{
 const snapshot={sources:[{name:'其他製劑',gid:5}],sheets:{其他製劑:[]}};
 const {initial,calls}=serve('shortage',{erpOverviewCatalog:()=>snapshot},{operation:'commit'});
 assert.deepEqual(calls,['readShortage']);
 const {installPageReads,takePageRead,clearPageReads}=await import('../web/initial-reads.mjs');
 try{
  installPageReads({textContent:JSON.stringify(initial),remove(){}});
  assert.deepEqual(takePageRead('readOverviewCatalog'),snapshot);
  assert.equal(takePageRead('readOverviewCatalog'),undefined);
  assert.ok(takePageRead('readShortage',{view:'summary'}));
 }finally{clearPageReads();}
 assert.equal(serve('shortage',{orderDeliveryAuth_(){throw Error('blocked');}}).initial,undefined);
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
