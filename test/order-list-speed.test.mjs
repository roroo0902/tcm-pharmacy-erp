import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

function fixture(page='orders') {
 const calls=[];
 const registry=[['啟用','廠商','類別','工作表ID','顯示順序'],
   [true,'甲','單方',0,10],['是','乙','複方',8,4],['TRUE','丙','OTC',9,30]];
 const staff=[['員工姓名'],['  A '],['B'],[],['A']];
 const columns={
  1:[['編號'],[],[],['019']],
  3:[['藥品名稱','價格'],['','','','未拆封'],[],['藥名','12.50','12/10','0']],
  10:[[],['缺藥','缺藥率'],[],['是','12%']]
 };
 function formattedRanges({dataFilters,valueRenderOption},id) {
  assert.equal(id,'inventory');
  assert.equal(valueRenderOption,'FORMATTED_VALUE');
  return {valueRanges:dataFilters.map(filter=>{
   if(filter.a1Range) {
    assert.equal(filter.a1Range,"'員工名冊'!B:B");
    return {dataFilters:[filter],valueRange:{range:"'員工名冊'!B1:B1000",values:staff}};
   }
   const {sheetId,startColumnIndex}=filter.gridRange;
   const range=({0:"'甲''新單方'",8:'乙複方',9:'丙OTC'})[sheetId]+'!B1:L42';
   return {dataFilters:[filter],valueRange:{range,values:columns[startColumnIndex]}};
  }).reverse()};
 }
 const api={
  get(id,range,options) {
   calls.push(range);
   if(range==="'員工名冊'!B:B")return {values:staff};
   assert.equal(id,'inventory');
   assert.equal(range,"'廠商設定'!A:E");
   assert.equal(options.valueRenderOption,'UNFORMATTED_VALUE');
   return {values:registry};
  },
  batchGetByDataFilter(request,id) {
   calls.push(request.dataFilters.length);
   return formattedRanges(request,id);
  }
 };
 const ctx=vm.createContext({
  ERP:{inventory:'inventory'},LOSS3:{inventory:'inventory'},Sheets:{Spreadsheets:{Values:api}},
  Session:{getActiveUser:()=>({getEmail:()=>'ok'})},
  PropertiesService:{getScriptProperties:()=>({getProperty:()=>'ok'})},
  loss3Actor_(){},orderDeliveryAuth_(){calls.push('auth');}
 });
 for(const file of ['cloud/order-catalog.gs','cloud/Overview.gs','cloud/Direct.gs','loss/WebApp.gs'])
  vm.runInContext(readFileSync('gas/'+file,'utf8'),ctx);
 const read=()=>structuredClone(ctx.erpPageStartup_(page).reads);
 return {calls,ctx,read,registry,staff,columns,api,formattedRanges};
}

function parallelReceipt() {
 const f=fixture('receive'),cache=new Map(),writes=[],batches=[];
 const store={
  get:key=>cache.get(key)??null,
  put(key,value){writes.push(value);cache.set(key,value);}
 };
 f.ctx.CacheService={getUserCache:()=>store};
 f.ctx.ScriptApp={getOAuthToken:()=>'fixture-token'};
 const http=(value,status=200)=>({getResponseCode:()=>status,getContentText:()=>JSON.stringify(value)});
 f.ctx.UrlFetchApp={fetchAll(requests){
  batches.push(structuredClone(requests));
  return requests.map(request=>(request.method||'get').toLowerCase()==='get'?
   http({values:f.registry}):http(f.formattedRanges(JSON.parse(request.payload),'inventory')));
 }};
 return {...f,writes,batches,http};
}

function checkBatch(requests,ids,withStaff) {
 const base='https://sheets.googleapis.com/v4/spreadsheets/inventory/values';
 assert.equal(requests.length,2);
 const get=requests.find(r=>(r.method||'get').toLowerCase()==='get');
 const post=requests.find(r=>r.method?.toLowerCase()==='post');
 assert.equal(decodeURIComponent(get.url),base+"/'廠商設定'!A:E?valueRenderOption=UNFORMATTED_VALUE");
 assert.equal(post.url,base+':batchGetByDataFilter');
 for(const request of requests)assert.equal(request.headers.Authorization,'Bearer fixture-token');
 const {dataFilters,valueRenderOption}=JSON.parse(post.payload);
 assert.equal(valueRenderOption,'FORMATTED_VALUE');
 assert.deepEqual(dataFilters.filter(f=>f.a1Range),withStaff?[{a1Range:"'員工名冊'!B:B"}]:[]);
 const columns=dataFilters.filter(f=>f.gridRange).map(({gridRange:g})=>[g.sheetId,g.startColumnIndex,g.endColumnIndex]);
 assert.deepEqual(columns.sort(),ids.flatMap(id=>[[id,1,2],[id,3,7],[id,10,12]]).sort());
}

test('receipt parallel read caches only numeric tab IDs and fetches fresh registry, grids and roster together',()=>{
 const {read,calls,writes,batches,columns,registry,staff}=parallelReceipt();
 const cold=read();
 assert.deepEqual(calls,['auth',"'廠商設定'!A:E",7]);
 assert.equal(batches.length,0);
 assert.equal(writes.length,1);
 assert.deepEqual(JSON.parse(writes[0]).sort(),[0,8]);
 calls.length=0;
 assert.deepEqual(read(),cold);
 assert.deepEqual(calls,['auth']);
 assert.equal(batches.length,1);
 checkBatch(batches[0],[0,8],true);
 registry[1][1]='新甲';
 registry[1][4]=1;
 columns[3][3][1]='121.50';
 staff[1][0]='D';
 const [catalog,people]=read();
 assert.deepEqual(catalog.value.sources.map(s=>[s.gid,s.brand]),[[0,'新甲'],[8,'乙']]);
 assert.equal(catalog.value.sheets["甲'新單方"][3][4],'121.50');
 assert.deepEqual(people.value.names,['D','B','A']);
 assert.equal(batches.length,2);
 for(const value of writes)assert.deepEqual(JSON.parse(value).sort(),[0,8]);
});

test('receipt refresh rejects a stale ID hint when suppliers are added, disabled or replaced',()=>{
 const {read,registry,batches,writes}=parallelReceipt();
 read();
 const expected=fixture('receive');
 for(const [active,ids] of [
  [[true,'是','啟用'],[0,8,9]],
  [[true,false,'啟用'],[0,9]],
  [[true,true,false],[0,8]]
 ]){
  active.forEach((value,i)=>{registry[i+1][0]=expected.registry[i+1][0]=value;});
  const live=expected.read();
  assert.deepEqual(read(),live);
  assert.deepEqual(JSON.parse(writes.at(-1)).sort(),ids);
  const count=batches.length;
  assert.deepEqual(read(),live);
  assert.equal(batches.length,count+1);
  checkBatch(batches.at(-1),ids,true);
 }
});

test('manual receipt rereads grids without staff and never changes the order or photo read path',()=>{
 const {ctx,read,calls,batches,columns}=parallelReceipt();
 const [cold]=read();
 calls.length=0;
 columns[3][3][1]='25.50';
 const manual=structuredClone(ctx.erpDirect('readOrderCatalog',{receipt:true}));
 for(const sheet of Object.values(cold.value.sheets))sheet[3][4]='25.50';
 assert.deepEqual(manual,cold.value);
 assert.equal(batches.length,1);
 checkBatch(batches[0],[0,8],false);
 assert.deepEqual(calls,[]);
 for(const page of ['orders','photoReceive']){
  const original=fixture(page);
  original.columns[3][3][1]='25.50';
  const baseline=original.read();
  calls.length=0;
  assert.deepEqual(structuredClone(ctx.erpPageStartup_(page).reads),baseline);
  assert.deepEqual(calls,original.calls);
 }
 assert.equal(batches.length,1);
});

test('parallel receipt requests still require authorization and retry live reads on transport or response errors',()=>{
 for(const failure of ['transport','registry','grids','incomplete']){
  const {ctx,read,calls,batches,http,columns}=parallelReceipt();
  read();
  calls.length=0;
  const auth=ctx.orderDeliveryAuth_;
  ctx.orderDeliveryAuth_=()=>{throw Error('denied');};
  assert.throws(read,/denied/);
  assert.equal(batches.length,0);
  assert.deepEqual(calls,[]);
  ctx.orderDeliveryAuth_=auth;
  const send=ctx.UrlFetchApp.fetchAll;
  ctx.UrlFetchApp.fetchAll=requests=>{
   const results=send(requests);
   if(failure==='transport')throw Error('offline');
   const index=requests.findIndex(r=>r.url.includes(':batchGetByDataFilter'));
   results[failure==='registry'?1-index:index]=failure==='incomplete'?
    http({valueRanges:[]}):http({error:'service unavailable'},503);
   return results;
  };
  columns[3][3][1]='500';
  const [catalog,staff]=read();
  assert.equal(batches.length,1,failure);
  assert.ok(calls.includes(7),failure);
  assert.equal(catalog.value.sheets['乙複方'][3][4],'500');
  assert.deepEqual(staff.value.names,['A','B']);
 }
});

test('manual receipt batches the roster and receives the exact fresh receipt projection, not the order or AI grids',async()=>{
 const {read,ctx,calls,columns,staff}=fixture('receive');
 const actual=read();
 assert.deepEqual(calls,['auth',"'廠商設定'!A:E",7]);
 assert.deepEqual(actual,[
  {operation:'readOrderCatalog',input:{receipt:true},value:structuredClone(ctx.erpDirect('readOrderCatalog',{receipt:true}))},
  {operation:'readStaff',input:null,value:structuredClone(ctx.erpDirect('readStaff',null))}
 ]);
 const {installPageReads,takePageRead,clearPageReads}=await import('../web/initial-reads.mjs');
 try {
  installPageReads({remove(){},textContent:JSON.stringify({page:'receive',reads:actual,readAt:Date.now()})});
  for(const input of [{supplierGrid:true},{orderGrid:true}])assert.equal(takePageRead('readOrderCatalog',input),undefined);
  assert.deepEqual(takePageRead('readOrderCatalog',{receipt:true}),actual[0].value);
  assert.deepEqual(takePageRead('readStaff'),actual[1].value);
  assert.equal(takePageRead('readOrderCatalog',{receipt:true}),undefined);
 } finally {clearPageReads();}
 columns[3][3][1]='175.50';
 staff[2][0]='C';
 const [catalog,people]=read();
 assert.equal(catalog.value.sheets['乙複方'][3][4],'175.50');
 assert.deepEqual(people.value.names,['A','C']);
});

test('receipt honors access checks, bad roster fallback and first-load separation from photo matching',()=>{
 const {read,ctx,calls,staff}=fixture('receive');
 const auth=ctx.orderDeliveryAuth_;
 ctx.orderDeliveryAuth_=()=>{throw Error('denied');};
 assert.throws(read,/denied/);
 assert.deepEqual(calls,[]);
 ctx.orderDeliveryAuth_=auth;
 staff[0][0]='bad';
 assert.deepEqual(read().map(r=>r.input),[{receipt:true}]);
 const photo=fixture('photoReceive');
 assert.deepEqual(photo.read()[0].input,{supplierGrid:true});
 assert.ok(photo.calls.includes("'員工名冊'!B:B"));
});

test('orders startup batches staff with formatted grids without changing any data or starting a period read',()=>{
 const {ctx,calls,read}=fixture();
 const actual=read();
 assert.deepEqual(calls,['auth',"'廠商設定'!A:E",7]);
 const original=['readOrderCatalog','readStaff'].map((operation,i)=>{
  const input=i?null:{orderGrid:true};
  return {operation,input,value:structuredClone(ctx.erpDirect(operation,input))};
 });
 assert.deepEqual(actual,original);
 assert.deepEqual(actual[0].value.sources.map(s=>s.name),['乙複方',"甲'新單方"]);
 assert.deepEqual(actual[1].value.names,['A','B']);
});

test('orders startup observes price, staff and supplier changes immediately, even after a successful read',()=>{
 const {read,registry,staff,columns}=fixture();
 read();
 registry[2][0]=false;
 staff[1][0]='C';
 columns[3][3][1]='150';
 const [catalog,people]=read();
 assert.equal(catalog.value.sources.length,1);
 assert.deepEqual(catalog.value.sheets["甲'新單方"][3],['','019','','藥名','150','12/10','0','','','','是','12%']);
 assert.deepEqual(people.value.names,['C','B','A']);
});

test('no reads before authorization, and malformed staff or inventory cannot contaminate the other read',()=>{
 const {read,staff,columns,ctx,calls}=fixture();
 const auth=ctx.orderDeliveryAuth_;
 ctx.orderDeliveryAuth_=()=>{throw Error('denied');};
 assert.throws(read,/denied/);
 assert.deepEqual(calls,[]);
 ctx.orderDeliveryAuth_=auth;
 staff[0][0]='bad';
 assert.deepEqual(read().map(r=>r.operation),['readOrderCatalog']);
 staff[0][0]='員工姓名';
 columns[3][1][3]='bad';
 assert.deepEqual(read().map(r=>r.operation),['readStaff']);
});

test('if mixed filters are unavailable the original two independent reads still work',()=>{
 const {api,read}=fixture(),original=api.batchGetByDataFilter;
 api.batchGetByDataFilter=(request,id)=>{
  if(request.dataFilters.some(f=>f.a1Range))throw Error('unavailable');
  return original(request,id);
 };
 assert.deepEqual(read().map(r=>r.operation),['readOrderCatalog','readStaff']);
});
