import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

function fixture() {
 const calls=[];
 const registry=[['啟用','廠商','類別','工作表ID','顯示順序'],
   [true,'甲','單方',0,10],['是','乙','複方',8,4],['TRUE','丙','OTC',9,30]];
 const staff=[['員工姓名'],['  A '],['B'],[],['A']];
 const columns={
  1:[['編號'],[],[],['019']],
  3:[['藥品名稱','價格'],['','','','未拆封'],[],['藥名','12.50','12/10','0']],
  10:[[],['缺藥','缺藥率'],[],['是','12%']]
 };
 const api={
  get(id,range,options) {
   calls.push(range);
   if(range==="'員工名冊'!B:B")return {values:staff};
   assert.equal(id,'inventory');
   assert.equal(range,"'廠商設定'!A:E");
   assert.equal(options.valueRenderOption,'UNFORMATTED_VALUE');
   return {values:registry};
  },
  batchGetByDataFilter({dataFilters,valueRenderOption},id) {
   assert.equal(id,'inventory');
   assert.equal(valueRenderOption,'FORMATTED_VALUE');
   calls.push(dataFilters.length);
   return {valueRanges:dataFilters.map(filter=>{
    if(filter.a1Range) {
     assert.equal(filter.a1Range,"'員工名冊'!B:B");
     return {dataFilters:[filter],valueRange:{range:"'員工名冊'!B1:B1000",values:staff}};
    }
    const {sheetId,startColumnIndex}=filter.gridRange;
    const range=(sheetId===0?"'甲''新單方'":'乙複方')+'!B1:L42';
    return {dataFilters:[filter],valueRange:{range,values:columns[startColumnIndex]}};
   }).reverse()};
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
 const read=()=>structuredClone(ctx.erpPageStartup_('orders').reads);
 return {calls,ctx,read,registry,staff,columns,api};
}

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
