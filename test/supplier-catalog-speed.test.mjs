import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {parseSupplierCatalog} from '../web/supplier-catalog.mjs';

function fixture(){
 const calls=[];
 const config=[['啟用','廠商','類別','工作表ID','顯示順序'],[true,'乙','OTC',3,20],['是','甲','複方',0,10],[false,'丙','單方',1,30]];
 const api={
  get(id,range,options){
   assert.equal(id,'inventory');
   assert.equal(range,"'廠商設定'!A:E");
   assert.equal(options.valueRenderOption,'UNFORMATTED_VALUE');
   calls.push('registry');
   return {values:config};
  },
  batchGetByDataFilter({dataFilters,valueRenderOption},id){
   assert.equal(id,'inventory');
   assert.equal(valueRenderOption,'FORMATTED_VALUE');
   calls.push(dataFilters.map(({gridRange})=>[gridRange.sheetId,gridRange.startColumnIndex,gridRange.endColumnIndex]));
   const valueRanges=dataFilters.map(filter=>{
    const {sheetId,startColumnIndex:start,endColumnIndex:end,endRowIndex}=filter.gridRange;
    const name=sheetId===0?"'甲''新複方'":'乙OTC';
    const columns={
     1:[['編號'],[],[],['019']],
     3:[['藥品名稱','價格'],['','','','未拆封'],[],['甲藥','12.50','12/10','0']],
     10:[[],['缺藥','缺藥率'],[],end===13?['是','12%','11/24']:['是','12%']],
     62:[['廠商品號（補登）'],[],[],['B-4']],
     41:[['建檔廠商品號'],[],[],['Z-1']]
    };
    const headers=[];
    if(sheetId===0){headers[62]='廠商品號（補登）';headers[41]='建檔廠商品號';}
    const values=endRowIndex===1?[headers]:columns[start];
    return {dataFilters:[filter],valueRange:{range:name+'!A1:BL12',values}};
   });
   return {valueRanges:valueRanges.reverse()};
  }
 };
 const ctx=vm.createContext({ERP:{inventory:'inventory'},Sheets:{Spreadsheets:{Values:api}},
  SpreadsheetApp:{openById(){assert.fail('Configured catalog must not scan every sheet');}}});
 for(const file of ['order-catalog.gs','Overview.gs'])vm.runInContext(readFileSync('gas/cloud/'+file,'utf8'),ctx);
 return {ctx,calls,config,api};
}

test('ordering and manual receipt read just the configured ID ranges and keep absolute row indexes',()=>{
 const {ctx,calls}=fixture();
 const result=ctx.erpSupplierInventoryCatalog_();
 assert.equal(calls.length,2);
 assert.deepEqual(structuredClone(calls[1]),[0,3].flatMap(id=>[[id,1,2],[id,3,7],[id,10,12]]));
 assert.deepEqual(Array.from(result.sources,s=>s.name),["甲'新複方",'乙OTC']);
 assert.equal(result.sheets['乙OTC'][3].length,12);
 assert.equal(result.sheets['乙OTC'][3][6],'0');
 assert.equal(result.vendorEditColumns,undefined);
});

test('rich catalog resolves vendor headers by sheet, preserves sparse columns and omits absent links',()=>{
 const {ctx,calls}=fixture();
 const result=ctx.erpSupplierInventoryCatalog_(true);
 assert.equal(calls.length,3);
 assert.equal(calls[1].length,2);
 assert.equal(calls[2].length,8);
 const {rows}=parseSupplierCatalog(result);
 assert.equal(rows[0].arrival,'11/24');
 assert.equal(rows[0].vendorCode,'B-4');
 assert.match(rows[0].vendorCell,/#gid=0&range=BK4$/);
 assert.equal(rows[1].vendorCode,'');
 assert.equal(rows[1].vendorCell,'');
 assert.equal(result.sheets['乙OTC'][3].length,13);
});

test('malformed supplier categories and moved vendor columns still fail closed',()=>{
 const {ctx,config,api}=fixture();
 config[1][2]='任意類別';
 assert.throws(()=>ctx.erpSupplierInventoryCatalog_(),/無效/);
 config[1][2]='OTC';
 const read=api.batchGetByDataFilter;
 api.batchGetByDataFilter=(...args)=>{
  const result=read(...args);
  for(const r of result.valueRanges)if(r.dataFilters[0].gridRange.startColumnIndex===62)r.valueRange.values[0][0]='欄位已移動';
  return result;
 };
 assert.throws(()=>ctx.erpSupplierInventoryCatalog_(true),/廠商品號欄位已變更/);
});

test('supplier headers and grid must agree on the tab title for each ID',()=>{
 const {ctx,api}=fixture(),read=api.batchGetByDataFilter;
 api.batchGetByDataFilter=(...args)=>{
  const result=read(...args);
  for(const range of result.valueRanges){
   const g=range.dataFilters[0].gridRange;
   if(g.sheetId===0&&g.endRowIndex===1)range.valueRange.range="'改名前複方'!A1:BL1";
  }
  return result;
 };
 assert.throws(()=>ctx.erpSupplierInventoryCatalog_(true),/工作表名稱|來源未完整/);
});
