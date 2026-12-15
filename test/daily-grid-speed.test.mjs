import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {verifiedLossCatalog} from '../web/loss-readback.mjs';

const date='2026-12-13', sheet='甲單方';
function fixture(){
 const raw=[['編號','','藥品名稱','價格','備貨量','備貨量'],['編號','','','','時間','未拆封'],
  ['A1','','甲藥',22,'',0],['A2','','乙藥',8,'',3],['','','丙藥',10,'',4],['A4','','丁藥',6,'','字'],
  ['A5','','戊藥',6,'',-1],['A6','','己藥',8,'',9],['A7','','庚藥',10,'','2026/12/13']];
 const formulas=structuredClone(raw);formulas[3][5]='=3';formulas[7][4]='=TODAY()';formulas[8][5]=46369;
 const table=[
  [['啟用','廠商','類別','工作表ID','顯示順序'],[true,'甲','單方',9,1]],
  [['日期','廠商／類別','藥品編號','藥品名稱','當日累計瓶數','版本','來源','核對狀態','備註','經手人','更新時間']],
  [['2026-12-01'],[date],[date]],
  [['日期','廠商／類別','登錄狀態','經手人','更新時間','資料指紋'],[date,sheet,'部分完成','員工','時間','old']]
 ];
 const events=[[date,sheet,'A1','甲藥',3,1,'來源','已核對'],[date,sheet,'A1','甲藥',5,2,'來源','已核對']];
 const calls=[];let released=0;
 const api={
  Values:{
   batchGet(id,{ranges}){
    calls.push(ranges.join('|'));
    if(ranges[0].startsWith("'廠商設定'"))return {valueRanges:table.map((values,i)=>({values,range:i===2?"'每日耗損明細'!A2:A4":ranges[i]}))};
    return {valueRanges:[{values:events}]};
   },
   batchGetByDataFilter({dataFilters,valueRenderOption,dateTimeRenderOption}){
    calls.push(valueRenderOption);
    if(valueRenderOption==='UNFORMATTED_VALUE')assert.equal(dateTimeRenderOption,'FORMATTED_STRING');
    const values=valueRenderOption==='FORMULA'?formulas:valueRenderOption==='FORMATTED_VALUE'?raw.map(r=>r.map(String)):raw;
    return {valueRanges:dataFilters.map(filter=>{
     const {startColumnIndex:first,endColumnIndex:end,sheetId}=filter.gridRange;assert.equal(sheetId,9);
     return {dataFilters:[filter],valueRange:{range:sheet+'!B1:G1000',values:values.map(r=>r.slice(first-1,end-1))}};
    })};
   }
  }
 };
 const ctx=vm.createContext({Date,console,ERP:{inventory:'inventory'},Sheets:{Spreadsheets:api},
  SpreadsheetApp:{openById(){throw Error('unexpected slow fallback');}},Utilities:{formatDate:()=>date},
  LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock:()=>released++})}});
 for(const name of ['loss/Code','cloud/Period','cloud/Overview','cloud/order-catalog','cloud/Direct'])
  vm.runInContext(readFileSync('gas/'+name+'.gs','utf8'),ctx);
 ctx.loss3Hash_=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
 const read=()=>ctx.erpDailyLossGrid_({date});
 return {read,calls,events,table,raw,formulas,api,ctx,released:()=>released};
}

test('a contended startup never waits on a writer, and unusual layouts defer the native read',()=>{
 const h=fixture();
 h.ctx.LockService.getScriptLock=()=>({tryLock(ms){assert.equal(ms,0);return false;}});
 assert.equal(h.ctx.erpDailyLossGrid_({date},true),undefined);
 assert.equal(h.calls.length,0);
 const h2=fixture();
 h2.table[2][0]=[46369];
 assert.equal(h2.ctx.erpDailyLossGrid_({date},true),undefined);
 assert.equal(h2.released(),1);
});

test('daily bulk reads enforce formula, date, duplicate and stock guards and preserve the latest revision',()=>{
 const h=fixture(),data=h.read(),rows=verifiedLossCatalog(data,date).rows;
 assert.equal(rows.length,7);
 assert.equal(rows[0].bottles,0);
 assert.equal(rows[0].posted,5);
 for(const row of rows.slice(1))assert.equal(row.posted,null,row.drug);
 assert.equal(rows[6].bottles,null);
 assert.equal(data.completion[sheet].pendingCount,6);
 assert.equal(data.completion[sheet].eligibleCount,1);
 assert.deepEqual(Array.from(data.completion[sheet].pendingItems,x=>x.name),['乙藥','丙藥','丁藥','戊藥','己藥','庚藥']);
 assert.equal(data.completion[sheet].status,'待重新確認');
 assert.equal(h.released(),1);
 assert.ok(h.calls.includes('FORMULA'));
 assert.ok(h.calls.includes('UNFORMATTED_VALUE'));
 assert.ok(h.calls.length<=6);
 h.raw[3][0]='A1';
 h.formulas[3][0]='A1';
 const duplicate=h.read().completion[sheet];
 assert.equal(duplicate.pendingCount,7);
 assert.equal(duplicate.pendingItems.filter(x=>x.reason==='編號缺少或重複').length,3);
 assert.match(duplicate.error,/沒有可完成/);
});

test('daily loss lists the current E-column prices, including free items, with no extra batch',()=>{
 const h=fixture();
 for(const grid of [h.raw,h.formulas]){
  grid[2][3]=120.55;grid[3][3]=0;grid[4][3]='';grid[5][3]='NT$ 1,320.50';
 }
 const listed=()=>verifiedLossCatalog(h.read(),date).rows.map(r=>r.unitPriceCents);
 assert.deepEqual([...listed().slice(0,4)],[12055,0,undefined,132050]);
 assert.ok(h.calls.length<=6);
 h.raw[2][3]=180;h.formulas[2][3]='=90*2';
 assert.equal(listed()[0],18000);
});

test('a fresh loss page learns only the tab layout and a failed fast refresh still reads changed live values',()=>{
 const h=fixture(),cache=new Map();
 h.ctx.CacheService={getUserCache:()=>({get:k=>cache.get(k),put:(k,v)=>cache.set(k,v)})};
 let storedReads=0;
 h.ctx.loss3StoredGrid_=()=>{storedReads++;throw Error('offline');};
 assert.equal(h.read().loss[0].posted,5);
 assert.equal(storedReads,0);
 assert.deepEqual(JSON.parse([...cache.values()][0]),[[9,sheet]]);
 h.events[1][4]=8;
 h.raw[2][3]=140;h.formulas[2][3]=140;
 h.raw[2][5]=2;h.formulas[2][5]=2;
 const refreshed=h.read();
 assert.equal(storedReads,1);
 assert.equal(refreshed.loss[0].posted,8);
 assert.equal(refreshed.loss[0].stock,2);
 assert.equal(refreshed.sheets[sheet][2][4],'140');
 assert.equal(h.released(),2);
});

test('an empty day skips ledger detail but rechecks the sheet on the next read',()=>{
 const h=fixture();
 h.table[2]=[['2026-12-01'],['2026-12-01'],['2026-12-01']];
 assert.equal(h.read().loss[0].posted,0);
 assert.ok(!h.calls.some(c=>/!A\d+:I/.test(c)));
 h.table[2]=[['2026-12-01'],[date],[date]];
 assert.equal(h.read().loss[0].posted,5);
 h.events[1][5]=1;
 assert.throws(h.read,/版本重複或倒退/);
 assert.equal(h.released(),3);
});

test('trailing incomplete ledger rows are never treated as an empty day',()=>{
 const h=fixture();
 h.table[2]=[['2026-12-01'],['2026-12-01']];
 h.events.splice(0,2,['',sheet,'A1']);
 assert.throws(h.read,/日期/);
 assert.equal(h.released(),1);
});

test('truncated or moved rows cannot turn posted totals into a smaller amount',()=>{
 for(const edit of [r=>r.splice(0),r=>r.splice(1),r=>r[1][0]='2026-12-12']){
  const h=fixture();
  edit(h.events);
  assert.throws(h.read,/未完整讀取/);
  assert.equal(h.released(),1);
 }
});

test('unusual identity and date cells use the native read, not a coerced match',()=>{
 const h=fixture();
 h.raw[2][0]='2026-12-13';
 h.formulas[2][0]=46369;
 assert.throws(h.read,/slow fallback/);
 h.formulas[2][0]='=TODAY()';
 assert.throws(h.read,/slow fallback/);
 const status=fixture();
 status.table[3][1][0]='not a date';
 assert.throws(status.read,/slow fallback/);
});
