import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseSheet} from '../web/sheets-data.mjs?v=stockread20261119';
import {checkDialog} from '../web/overview-checks.mjs';
import * as editor from '../web/inventory-editor.mjs';

const tab={name:'測試複方',gid:51,brand:'測試',category:'複方'};
const rows=parseSheet([['','編號','','藥品名稱'],['','','','','','','未拆封'],
 ['','B037','','定喘湯','','',''],['','','','大棗','','','2'],['','A1003','','大棗','','','2'],
 ['','H1','','荷葉','','','-4'],['','F1','','加味逍遙散','','','二瓶'],
 ['','T3','','白芍','','','6'],['','T3','','赤芍','','','3'],['','','','甲','','','']
],tab);
const esc=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');
test('editor renders five issue-specific inputs, handles two defects and makes correct source links',()=>{
 for(const [index,key,cell] of [[0,'missing','G3'],[1,'code','B4'],[3,'negative','G6'],[4,'format','G7'],[5,'duplicate','B8']]){
  const html=checkDialog(rows[index],rows,esc).details;
  assert.ok(html.includes('data-correct="'+key+'"'));
  assert.ok(html.includes('gid=51&amp;range='+cell));
  assert.ok(html.includes('前往原表'));
 }
 const both=checkDialog(rows[7],rows,esc).details;
 assert.equal(both.match(/data-correct=/g).length,2);
 assert.equal(both.match(/前往原表/g).length>=2,true);
});
test('same-name references stay outside the blank input, respect source tabs and escape labels',()=>{
 const html=checkDialog(rows[1],[...rows,{...rows[2],gid:22,code:'Other'}],esc).details;
 assert.match(html,/同名品項/);assert.match(html,/range=B5/);assert.match(html,/A1003/);
 assert.doesNotMatch(html,/value="A1003"|Other/);
 const paused=checkDialog(rows[1],rows,esc,{syncing:true}).details;
 assert.doesNotMatch(paused,/href=/);
});
test('client validates independently from display text and never fills a blank with zero',()=>{
 for(const x of ['',' ','-1','1.4','3 瓶','1e2','1000001']){
  assert.equal(editor.correctionPlan(rows[0],rows,{missing:x}).canSubmit,false);
 }
 for(const x of ['A1003','a1003','Ａ１００３','=1','x|x','-1']){
  assert.equal(editor.correctionPlan(rows[1],rows,{code:x}).canSubmit,false);
 }
 const p=editor.correctionPlan(rows[7],rows,{missing:'0',code:' 0012 '});
 assert.equal(p.canSubmit,true);
 assert.deepEqual(p.input,{name:'測試複方',gid:51,row:10,code:'',drug:'甲',stockRaw:'',changes:[{key:'code',value:'0012'},{key:'missing',value:0}]});
 assert.equal(editor.correctionPlan(rows[7],rows,{missing:'0',code:'T3'}).canSubmit,false);
 assert.deepEqual(editor.correctionPlan(rows[7],rows,{missing:'0'}).input.changes,[{key:'missing',value:0}]);
 assert.equal(editor.correctionPlan(rows[1],rows,{code:'B-123'}).canSubmit,true);
});
test('success requires current row, identity, changed values, unchanged companion fields and cleared issues',()=>{
 const input=editor.correctionPlan(rows[0],rows,{missing:'0'}).input;
 const saved={...rows[0],stockRaw:'0',bottles:0,warning:''};
 assert.equal(editor.matchesCorrection(input,saved),true);
 for(const x of [{gid:7},{name:'移動'},{drug:'大棗'},{stockRaw:''},{bottles:2},{code:'BXX'},{row:33},{warning:'未填庫存'}]){
  assert.equal(editor.matchesCorrection(input,{...saved,...x}),false);
 }
 assert.equal(editor.matchesCorrection(input,null),false);
 const update=editor.correctionPlan(rows[7],rows,{code:'A09'}).input;
 assert.equal(editor.matchesCorrection(update,{...rows[7],code:'A09',warning:'未填庫存'}),true);
 assert.equal(editor.matchesCorrection(update,{...rows[7],code:'A09',warning:'同分頁編號重複'}),false);
});

test('a code correction carries entered quantity and price only to that confirmed unique item',()=>{
 const old=rows[1],fresh={...old,code:'A005'},key=x=>[x.name,x.code,x.drug].join('|');
 const quantities=new Map([[key(old),4],['unrelated',12]]),prices=new Map([[key(old),'12.10']]);
 const migrate=(before,after)=>editor.moveDraft(before,after,old,fresh,key,[quantities,prices]);
 assert.throws(()=>migrate([...rows,{...old,row:12}],rows),/多筆/);
 assert.equal(quantities.get(key(old)),4);
 assert.throws(()=>migrate(rows,rows.map(r=>r===old?{...fresh,drug:'別品'}:r)),/位置|核對/);
 assert.equal(prices.get(key(old)),'12.10');
 migrate(rows,rows.map(r=>r===old?fresh:r));
 assert.deepEqual([...quantities],[['unrelated',12],[key(fresh),4]]);
 assert.deepEqual([...prices],[[key(fresh),'12.10']]);
});

import * as arrival from '../web/arrival-fields.mjs';
import {sheetUrl} from '../web/sheets-data.mjs?v=stockread20261119';
test('status, rate and combined cells open the same record even without a rate, never guess unmatched items',()=>{
 const row={...rows[0],stockout:'待到貨',shortage:'',arrivalKey:'["測試複方","B037"]'};
 for(const mode of ['status','rate','both']){
  const html=arrival.arrivalCell(row,esc,mode);
  assert.match(html,/data-arrival-history/);
  assert.match(html,/aria-label="定喘湯.*到貨量/);
  assert.match(html,/type="button"/);
  assert.doesNotMatch(arrival.arrivalCell({...row,arrivalKey:''},esc,mode),/button/);
 }
});
test('arrival source links use the exact matched M or legacy E row and never infer a history cell',()=>{
 const row=rows[0],g={sheet:row.name},line={name:row.drug,code:row.code};
 const manual=sheetUrl({gid:700});
 const link=(target,patch={},url=manual,source=row)=>arrival.arrivalSource({g,line:{...line,edit:{target},...patch}},source,url);
 assert.equal(link('M'),sheetUrl(row)+'&range=M3');
 assert.equal(link('E',{sheetRow:88}),manual+'&range=E88');
 assert.equal(link('history'),'');
 assert.equal(link('M',{},manual,{...row,drug:'不同名'}),'');
 assert.equal(link('M',{},manual,{...row,code:'另一編號'}),'');
 assert.equal(link('E',{sheetRow:1}),'');
 assert.equal(link('E',{sheetRow:88},'https://unrelated.example/'),'');
 assert.equal(link('M',{},manual,{...row,row:0}),'');
});

test('an explicit stale arrival rejection is not an uncertain write or an instruction to close an order',()=>{
 const problem='Error: 到貨資料已有更新，本次未寫入';
 const message=arrival.arrivalQuantityWarning(problem,true);
 assert.match(message,/本次未寫入.*重開明細/);
 assert.doesNotMatch(message,/結單|Error|尚未確認/);
 assert.match(arrival.arrivalQuantityWarning('連線中斷',false),/尚未確認.*勿重複/);
 assert.match(arrival.arrivalQuantityWarning('',true),/尚未確認/);
 assert.match(arrival.arrivalQuantityWarning(problem,false),/重新讀取/);
});
