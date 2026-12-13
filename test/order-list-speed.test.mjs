import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {parseSupplierCatalog} from '../web/supplier-catalog.mjs';

function fixture(page='orders') {
 const calls=[];
 const registry=[['啟用','廠商','類別','工作表ID','顯示順序'],
   [true,'甲','單方',0,10],['是','乙','複方',8,4],['TRUE','丙','OTC',9,30]];
 const staff=[['員工姓名'],['  A '],['B'],[],['A']];
 const vendors={
  0:{manual:62,initial:41,code:'V-019',original:'OLD-019'},
  8:{manual:-1,initial:-1,code:'V-020',original:'OLD-020'},
  9:{manual:-1,initial:25,code:'',original:'OTC-03'}
 };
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
   const {sheetId,startColumnIndex,endColumnIndex,endRowIndex}=filter.gridRange;
   const range=({0:"'甲''新單方'",8:'乙複方',9:'丙OTC'})[sheetId]+'!B1:L42';
   const vendor=vendors[sheetId],headers=[];
   if(vendor.manual>=0)headers[vendor.manual]='廠商品號（補登）';
   if(vendor.initial>=0)headers[vendor.initial]='建檔廠商品號';
   let values=columns[startColumnIndex]||[];
   if(endRowIndex===1)values=[headers];
   else if(endColumnIndex===13)values=[[],['缺藥','缺藥率','到貨'],[],['是','12%','12/15']];
   else if(headers[startColumnIndex])values=[[headers[startColumnIndex]],[],[],[startColumnIndex===vendor.manual?vendor.code:vendor.original]];
   return {dataFilters:[filter],valueRange:{range,values}};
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
 return {calls,ctx,read,registry,staff,columns,api,formattedRanges,vendors};
}

function parallelReceipt(page='receive') {
 const f=fixture(page),cache=new Map(),writes=[],batches=[];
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
 return {...f,writes,batches,http,cache};
}

function checkBatch(requests,ids,withStaff,vendors=null) {
 const base='https://sheets.googleapis.com/v4/spreadsheets/inventory/values';
 assert.ok(requests.length===2||(vendors&&requests.length===3));
 const get=requests.find(r=>(r.method||'get').toLowerCase()==='get');
 const posts=requests.filter(r=>r.method?.toLowerCase()==='post');
 assert.equal(posts.length,requests.length-1);
 assert.equal(decodeURIComponent(get.url),base+"/'廠商設定'!A:E?valueRenderOption=UNFORMATTED_VALUE");
 for(const request of requests)assert.equal(request.headers.Authorization,'Bearer fixture-token');
 const dataFilters=posts.flatMap(post=>{
  assert.equal(post.url,base+':batchGetByDataFilter');
  const body=JSON.parse(post.payload);
  assert.equal(body.valueRenderOption,'FORMATTED_VALUE');
  return body.dataFilters;
 });
 assert.deepEqual(dataFilters.filter(f=>f.a1Range),withStaff?[{a1Range:"'員工名冊'!B:B"}]:[]);
 const grids=dataFilters.filter(f=>f.gridRange).map(f=>f.gridRange);
 const headers=grids.filter(g=>g.endRowIndex===1);
 assert.deepEqual(headers.map(g=>g.sheetId).sort(),vendors?[...ids].sort():[]);
 for(const g of headers)assert.ok(!g.startRowIndex&&!g.startColumnIndex&&g.endColumnIndex==null);
 const columns=grids.filter(g=>g.endRowIndex!==1).map(g=>[g.sheetId,g.startColumnIndex,g.endColumnIndex]);
 const expected=ids.flatMap(id=>{
  const codes=vendors?[vendors[id].manual,vendors[id].initial].filter(n=>n>=0):[];
  return [[id,1,2],[id,3,7],[id,10,vendors?13:12],...codes.map(n=>[id,n,n+1])];
 });
 assert.deepEqual(columns.sort(),expected.sort());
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
 assert.deepEqual(photo.calls,['auth',"'廠商設定'!A:E",2,9]);
});

test('photo startup combines the roster with the full live grid and caches only ID and vendor column positions',()=>{
 const {read,calls,cache,batches,vendors,writes}=parallelReceipt('photoReceive');
 const cold=read();
 assert.deepEqual(calls,['auth',"'廠商設定'!A:E",2,9]);
 assert.deepEqual(cold.map(r=>[r.operation,r.input]),[['readOrderCatalog',{supplierGrid:true}],['readStaff',null]]);
 assert.deepEqual(cold[1].value.names,['A','B']);
 assert.equal(batches.length,0);
 assert.equal(cache.size,1);
 assert.deepEqual(JSON.parse([...cache.values()][0]).sort(),[[0,62,41],[8,-1,-1]]);
 const {rows}=parseSupplierCatalog(cold[0].value);
 assert.deepEqual(rows.map(r=>[r.code,r.row,r.vendorCode,r.stockout,r.shortage,r.arrival]),
  [['019',4,'','是','12%','12/15'],['019',4,'V-019','是','12%','12/15']]);
 assert.equal(rows[0].vendorCell,'');
 assert.match(rows[1].vendorCell,/#gid=0&range=BK4$/);
 calls.length=0;
 assert.deepEqual(read(),cold);
 assert.deepEqual(calls,['auth']);
 assert.equal(batches.length,1);
 checkBatch(batches[0],[0,8],true,vendors);
 for(const value of writes)assert.deepEqual(JSON.parse(value).sort(),[[0,62,41],[8,-1,-1]]);
});

test('photo reload rereads live supplier order, prices, both vendor IDs and stock without reading staff',()=>{
 const {read,ctx,calls,batches,vendors,staff,registry,columns}=parallelReceipt('photoReceive');
 read();
 calls.length=0;
 registry[1][1]='新甲';
 registry[1][4]=1;
 columns[3][3]=['新藥','25.50','12/14','3'];
 vendors[0].code='';
 vendors[0].original='NEW-019';
 staff[2][0]='D';
 const manual=structuredClone(ctx.erpDirect('readOrderCatalog',{supplierGrid:true}));
 assert.deepEqual(calls,[]);
 assert.equal(batches.length,1);
 checkBatch(batches[0],[0,8],false,vendors);
 assert.deepEqual(manual.sources.map(r=>[r.gid,r.brand]),[[0,'新甲'],[8,'乙']]);
 assert.deepEqual(manual.sheets["甲'新單方"][3],
  ['','019','','新藥','25.50','12/14','3','','','','是','12%','12/15','','NEW-019']);
 const row=parseSupplierCatalog(manual).rows[0];
 assert.equal(row.vendorCode,'NEW-019');
 assert.match(row.vendorCell,/#gid=0&range=BK4$/);
 const [catalog,people]=read();
 assert.deepEqual(catalog.value,manual);
 assert.deepEqual(people.value.names,['A','D']);
 assert.deepEqual(calls,['auth']);
 checkBatch(batches[1],[0,8],true,vendors);
});

test('photo supplier headers are always checked for moved, newly added and removed code columns',()=>{
 const {read,calls,batches,vendors,writes}=parallelReceipt('photoReceive');
 read();
 for(const [id,manual,initial,code,cell] of [
  [0,55,41,'V-019','BD4'],
  [8,30,-1,'V-020','AE4'],
  [0,-1,41,'OLD-019',''],
  [0,-1,-1,'','']
 ]){
  Object.assign(vendors[id],{manual,initial});
  calls.length=0;
  const live=read();
  assert.ok(calls.includes(2),'a changed layout must trigger a native header read');
  const row=parseSupplierCatalog(live[0].value).rows.find(r=>r.gid===id);
  assert.equal(row.vendorCode,code);
  assert.equal(row.vendorCell.split('&range=').at(-1),cell);
  assert.deepEqual(JSON.parse(writes.at(-1)).find(entry=>entry[0]===id),[id,manual,initial]);
  calls.length=0;
  const count=batches.length;
  assert.deepEqual(read(),live);
  assert.deepEqual(calls,['auth']);
  assert.equal(batches.length,count+1);
  checkBatch(batches.at(-1),[0,8],true,vendors);
 }
});

test('photo hints cannot be used by manual receipts or orders and survive a manual receipt read',()=>{
 const {read,ctx,batches,cache,calls,vendors}=parallelReceipt('photoReceive');
 const photo=read();
 const receipt=()=>structuredClone(ctx.erpPageStartup_('receive').reads);
 const lean=receipt();
 assert.deepEqual(lean,fixture('receive').read());
 assert.equal(cache.size,2);
 assert.equal(batches.length,0);
 assert.deepEqual(receipt(),lean);
 checkBatch(batches[0],[0,8],true);
 assert.deepEqual(read(),photo);
 checkBatch(batches[1],[0,8],true,vendors);
 calls.length=0;
 assert.deepEqual(structuredClone(ctx.erpPageStartup_('orders').reads),fixture('orders').read());
 assert.deepEqual(calls,['auth',"'廠商設定'!A:E",7]);
 assert.equal(batches.length,2);
});

test('photo refresh drops disabled suppliers and discovers a newly enabled tab even with the same tab count',()=>{
 const {read,calls,registry,writes,batches,vendors}=parallelReceipt('photoReceive');
 read();
 registry[1][0]=false;
 registry[3][0]=true;
 const live=read();
 const rows=parseSupplierCatalog(live[0].value).rows;
 assert.deepEqual(rows.map(r=>[r.gid,r.vendorCode,r.vendorCell]),[[8,'',''],[9,'OTC-03','']]);
 assert.deepEqual(JSON.parse(writes.at(-1)).sort(),[[8,-1,-1],[9,-1,25]]);
 calls.length=0;
 assert.deepEqual(read(),live);
 assert.deepEqual(calls,['auth']);
 checkBatch(batches.at(-1),[8,9],true,vendors);
});

test('photo startup rejects unauthorized requests and rereads missing headers before rendering',()=>{
 const {read,ctx,batches,calls,http,vendors}=parallelReceipt('photoReceive');
 read();
 calls.length=0;
 const auth=ctx.orderDeliveryAuth_;
 ctx.orderDeliveryAuth_=()=>{throw Error('denied');};
 assert.throws(read,/denied/);
 assert.equal(batches.length,0);
 assert.deepEqual(calls,[]);
 ctx.orderDeliveryAuth_=auth;
 const send=ctx.UrlFetchApp.fetchAll;
 ctx.UrlFetchApp.fetchAll=requests=>send(requests).map(result=>{
  const body=JSON.parse(result.getContentText());
  if(body.valueRanges)body.valueRanges=body.valueRanges.filter(r=>r.dataFilters[0].gridRange?.endRowIndex!==1);
  return http(body);
 });
 vendors[0].code='V-new';
 const [catalog,people]=read();
 assert.equal(batches.length,1);
 assert.ok(calls.includes(2));
 assert.equal(parseSupplierCatalog(catalog.value).rows[1].vendorCode,'V-new');
 assert.deepEqual(people.value.names,['A','B']);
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
