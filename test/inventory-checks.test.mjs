import test from 'node:test';
import assert from 'node:assert/strict';
import {parseSheet, SHEET_ID} from '../web/sheets-data.mjs?v=stockread20261119';
import {selectInventory, exportInventory} from '../web/inventory-export.mjs';

const parse = (items, gid=31, brand='演練') => parseSheet([
  ['', '編號', '', '藥品名稱'], ['', '', '', '', '', '', '未拆封'],
  ...items.map(([code,drug,raw])=>['',code,'',drug,'','',raw])
], {gid,name:brand+'單方',brand,category:'單方'});

const rows = parse([
  ['A4','甲',''],['A2','乙','0'],['A3','丙','-2'],['A1','丁','二瓶'],
  ['','戊',''],['D1','己','-3'],['D1','庚','4'],['','辛','0'],
  ['','壬','?'],['','癸','-5']
]).map(Object.freeze);

test('issue filters include every affected row, including missing codes, while keeping recorded zero separate',()=>{
 const names=check=>selectInventory(rows,{status:'warning',check,sortKey:'code',sortDirection:'asc'}).map(x=>x.drug);
 assert.deepEqual(names('missing'),['甲','戊']);
 assert.deepEqual(names('negative'),['丙','己','癸']);
 assert.deepEqual(names('duplicate'),['己','庚']);
 assert.deepEqual(names('code'),['戊','辛','壬','癸']);
 assert.deepEqual(names('format'),['丁','壬']);
 assert.deepEqual(selectInventory(rows,{status:'zero'}).map(r=>r.drug),['乙','辛']);
 assert.equal(names('').length,9);
 assert.equal(rows[4].warning,'缺編號');
});

test('the workbook uses the chart scope and sorting across pages and records both reasons',()=>{
 const bulk=parse(Array.from({length:52},(_,i)=>['E'+i,'驗收'+i,'']),22);
 const extra=parse([['Q','驗收排除','']],23,'別家');
 const f={status:'warning',brands:['演練'],categories:['單方'],q:'驗收',check:'missing',sortKey:'code',sortDirection:'desc'};
 const source=[...bulk,...extra,...parse([['AA','驗收異常','-1'],['','驗收空白','']])];
 const file=exportInventory(source,f), xml=new TextDecoder().decode(file.bytes);
 assert.equal(file.count,53);
 assert.match(xml,/未填庫存/);assert.match(xml,/缺編號；未填庫存/);
 assert.doesNotMatch(xml,/驗收排除|驗收異常/);
 assert.ok(xml.indexOf('驗收51')<xml.indexOf('驗收0<'));
 assert.match(file.filename,/未填庫存/);
});

test('count an affected item once, count each actionable reason and leave the source untouched',async()=>{
 const {checkSummary,checksFor}=await import('../web/inventory-checks.mjs');
 assert.deepEqual(checkSummary(rows),{items:9,total:13,counts:{missing:2,negative:3,duplicate:2,code:4,format:2}});
 assert.deepEqual(checksFor(rows[1]),[]);
 assert.deepEqual(checksFor(rows[4]),['code','missing']);
 assert.deepEqual(checksFor(rows[5]),['negative','duplicate']);
 assert.equal(checkSummary([]).total,0);
 assert.deepEqual(checksFor(parse([['0','甲','.5']])[0]),[]);
});

test('duplicate peers are the same non-empty code on the same tab including off-page names',async()=>{
 const {relatedRows}=await import('../web/inventory-checks.mjs');
 const all=[...rows,...parse([['D1','同號不同頁','']],99)];
 assert.deepEqual(relatedRows(all,rows[5]).map(r=>r.drug),['庚']);
 assert.deepEqual(relatedRows(all,rows[4]),[]);
 assert.deepEqual(relatedRows(all,rows[1]),[]);
});

test('deep links use the physical sheet row even after blank lines, never an arbitrary target',async()=>{
 const {checkLink}=await import('../web/inventory-checks.mjs');
 const [r]=parse([['','',''],['','定位','']],0);
 const base='https://docs.google.com/spreadsheets/d/'+SHEET_ID+'/edit#gid=0&range=';
 assert.equal(checkLink(r,'missing'),base+'G4');
 assert.equal(checkLink(r,'code'),base+'B4');
 assert.equal(checkLink(rows[5],'duplicate'),base.replace('gid=0','gid=31')+'B8');
 for(const bad of [{gid:'2&foo'},{row:2},{row:1.5},{row:Infinity},{gid:-1}])
  assert.equal(checkLink({...r,...bad},'missing'),'');
 assert.equal(checkLink(r,'bogus'),'');
});
