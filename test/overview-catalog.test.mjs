import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {parseSheet} from '../web/sheets-data.mjs';

const header = ['啟用','廠商','類別','工作表ID','顯示順序'];
const config = [header, [true,'甲','單方',42,30], ['是','乙','OTC',0,10], [false,'甲','複方',5,20]];

function fixture(rows = config) {
 const calls = [];
 const api = {
  get(id, range, options) {
   calls.push([id, range, options.valueRenderOption]);
   return {values:rows};
  },
  batchGetByDataFilter(request, id) {
   calls.push([id, request.valueRenderOption, request.dataFilters.map(f => f.gridRange)]);
   return {valueRanges:request.dataFilters.map(filter => {
    const {sheetId, startColumnIndex} = filter.gridRange;
    const name = sheetId === 0 ? "'乙''櫃!OTC'" : '甲單方';
    const [range, values] = {
     1:['B1:B40', [['編號'],[],[],[sheetId === 0 ? '001' : 'A009']]],
     3:['D1:G40', [['藥品名稱','價格'],['','','','未拆封'],[],[sheetId === 0 ? '乙藥' : '甲藥','12.50','11/28','0']]],
     10:['K1:L40', [[],['缺藥','缺藥率'],[],['是','12%']]]
    }[startColumnIndex];
    return {dataFilters:[filter],valueRange:{range:name+'!'+range,majorDimension:'ROWS',values}};
   }).reverse()};
  }
 };
 const ctx = vm.createContext({
  ERP:{inventory:'inventory'}, orderDeliveryAuth_(){calls.push('auth');},
  Sheets:{Spreadsheets:{Values:api}},
  SpreadsheetApp:{openById(){assert.fail('正常路徑不需要逐一開啟或列舉分頁');}}
 });
 for (const file of ['order-catalog.gs','Overview.gs']) vm.runInContext(readFileSync('gas/cloud/'+file,'utf8'),ctx);
 return {ctx,api,calls};
}

test('overview reads only enabled inventory columns in two calls and matches unordered results by ID, including ID zero',()=>{
 const {ctx,calls}=fixture();
 const result=structuredClone(ctx.erpOverviewCatalog());
 assert.deepEqual(structuredClone(calls),[
  'auth',['inventory',"'廠商設定'!A:E",'UNFORMATTED_VALUE'],
  ['inventory','FORMATTED_VALUE',[0,42].flatMap(sheetId=>[
   {sheetId,startColumnIndex:1,endColumnIndex:2},
   {sheetId,startColumnIndex:3,endColumnIndex:7},
   {sheetId,startColumnIndex:10,endColumnIndex:12}
  ])]
 ]);
 assert.deepEqual(result.sources,[
  {name:"乙'櫃!OTC",brand:'乙',category:'OTC',gid:0},
  {name:'甲單方',brand:'甲',category:'單方',gid:42}
 ]);
 assert.deepEqual(result.registry,[{brand:'乙',category:'OTC'},{brand:'甲',category:'複方'},{brand:'甲',category:'單方'}]);
 const [first,second]=result.sources.flatMap(source=>parseSheet(result.sheets[source.name],source));
 assert.deepEqual([first.id,first.code,first.drug,first.bottles,first.stockout,first.shortage],['0:4','001','乙藥',0,'是','12%']);
 assert.deepEqual([second.id,second.code,second.drug,second.unitPriceCents],['42:4','A009','甲藥',1250]);
});

test('invalid and duplicate configured IDs or groups cannot silently select another sheet',()=>{
 for (const extra of [[true,'丙','單方',42],[true,'甲','單方',77],[true,'丙','單方',''],[true,'丙','單方',-1]]) {
  const {ctx}=fixture([...config,extra]);
  assert.throws(()=>ctx.erpOverviewCatalog(),/工作表 ID/);
 }
});

test('an incomplete, duplicated or mixed-sheet result must fail before displaying a partial inventory',()=>{
 for (const corrupt of [r=>r.pop(),r=>{r[0]=r[1];},r=>{r[1].valueRange.range='乙單方!D1:G40';}]) {
  const {ctx,api}=fixture();
  const batch=api.batchGetByDataFilter;
  api.batchGetByDataFilter=(...args)=>{
   const result=batch(...args);
   corrupt(result.valueRanges);
   return result;
  };
  assert.throws(()=>ctx.erpOverviewCatalog(),/未完整讀取/);
 }
});

test('no supplier configuration still uses the established catalog, with authorization checked first',()=>{
 const {ctx,api,calls}=fixture();
 api.get=()=>{throw Error('Unable to parse range');};
 ctx.SpreadsheetApp.openById=()=>({getSheetByName:()=>null});
 ctx.erpSupplierInventoryCatalog_=()=>({sources:[],sheets:{}});
 assert.deepEqual(ctx.erpOverviewCatalog(),{sources:[],sheets:{}});
 assert.deepEqual(calls,['auth']);
 ctx.orderDeliveryAuth_=()=>{throw Error('禁止讀取');};
 assert.throws(()=>ctx.erpOverviewCatalog(),/禁止讀取/);
});
