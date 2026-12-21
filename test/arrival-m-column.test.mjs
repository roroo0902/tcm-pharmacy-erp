import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {arrivalRows_,arrivalResult_} from '../src/arrival-summary.mjs';

const script=readFileSync('gas/cloud/Shortage.gs','utf8');
const sheet='模擬單方',code='T-01',name='測試甲',key=sheet+'|'+code;
const item=(quantity,n=1,tab=sheet)=>({sheet:tab,code:n===1?code:'T-02',name:n===1?name:'測試乙',quantity});
const evt=(id,action,lines,min=0,reverses)=>({time:new Date(Date.UTC(2026,11,23,3,min)).toISOString(),
 draft:{id,action,date:'2026-12-23',lines,reverses}});
const order=evt('o1','訂貨',[item(10),item(5,2),item(3,1,'模擬複方'),item(5,1,'別家單方')]);
const plain=v=>JSON.parse(JSON.stringify(v));

function fixture(){
 const calls=[],rows=[],data=[['','',''],[code,'',name],['T-02','','測試乙']];
 const amounts=[[50],[0]],formulas=[[''],['']];
 const index={getSheetId:()=>111,getLastRow:()=>rows.length,getMaxRows:()=>4,getMaxColumns:()=>22,
  getRange:(r,c,n,k)=>({getValues:()=>rows.slice(r-1,r-1+n).map(x=>x.slice(c-1,c-1+k)),getDisplayValues:()=>[rows[0].slice(0,7)]})};
 const vendor={getSheetId:()=>333,getLastRow:()=>4,getRange:(r,c,n,k)=>{
  calls.push([r,c,n,k]);
  if(r===2&&c===13)return {getDisplayValue:()=>'入貨量'};
  if(r===3&&c===2)return {getDisplayValues:()=>data.slice(1)};
  if(r===3&&c===13)return {getValues:()=>amounts,getFormulas:()=>formulas};
  throw Error('unexpected read');
 }};
 const ss={getSheetByName:t=>t==='缺藥比對'?index:t===sheet?vendor:null};
 const ctx=vm.createContext({ERP:{inventory:'book'},SpreadsheetApp:{openById:()=>ss}});
 vm.runInContext(script,ctx);
 const headers=vm.runInContext('ARRIVAL_M_HEADERS',ctx);
 rows.push(['分頁與編號','藥品名稱','訂購量','實到量','狀態','訂貨日','訂單編號',...headers.slice(0,2),...Array(6).fill(''),...headers.slice(2)]);
 const blank=()=>Array(22).fill('');
 const bind=(value,orderId='o1',i=1,product=item(10))=>{
  const row=rows[i]??=blank();
  row.splice(0,9,product.sheet+'|'+product.code,product.name,product.quantity,'','','2026-12-23',orderId,value,ctx.arrivalMBatch_(orderId,product.sheet));
 };
 const archive=(v,id='',prior=false)=>{
  const row=blank();row.splice(15,7,key,name,id,v,'next','2026-12-23',prior);rows.push(row);
 };
 const state=()=>ctx.arrivalMRead_([order]);
 const project=(orders,receipts=[])=>{
  const groups=ctx.arrivalGroups_(orders,receipts,[]);return plain(ctx.arrivalProjection_(ss,groups,state()));
 };
 const groups=(orders=[order],receipts=[])=>plain(ctx.arrivalMApply_(ctx.arrivalGroups_(orders,receipts,[]),state()));
 const view=(...args)=>arrivalRows_(groups(...args)).map(r=>r.slice(3,5));
 return {ctx,rows,bind,archive,state,project,groups,view,calls,amounts,data,formulas};
}
test('M blank, explicit zero, correction, over-delivery and clearing use the same status as the site',()=>{
 const {bind,view,groups}=fixture();
 bind('');assert.deepEqual(view(),Array(4).fill(['','待到貨']));
 bind(0);assert.deepEqual(view(),[[0,'缺藥'],...Array(3).fill(['','待到貨'])]);
 bind(7);assert.deepEqual(view(),[[7,'部分缺藥'],[0,'缺藥'],[0,'缺藥'],['','待到貨']]);
 bind(12);assert.deepEqual(view()[0],[12,'到齊']);
 bind('');assert.deepEqual(view()[0],['','待到貨']);
 bind('核對');assert.deepEqual(view()[0],['','待核對']);
 assert.equal(groups()[0].lines[0].columnInvalid,true);
});
test('M and web amounts are two cumulative totals, never two lots to add together',()=>{
 const {bind,groups,view}=fixture();
 const first=evt('r1','進貨',[item(7)],1),second=evt('r2','進貨',[item(3)],2);
 const undo=evt('undo','沖銷',[item(3)],3,'r2');
 bind(7);
 const a=groups([order],[first])[0].lines[0];
 assert.equal(a.columnReceived,7);assert.equal(a.postedReceived,7);assert.equal(a.received,7);
 assert.deepEqual(view([order],[first,second])[0],[10,'到齊']);
 assert.deepEqual(view([order],[first,second,undo])[0],[7,'部分缺藥']);
 bind(9);assert.deepEqual(view([order],[first])[0],[9,'部分缺藥']);
 bind(0);assert.deepEqual(view([order],[first])[0],[7,'部分缺藥']);
 bind('');assert.deepEqual(view([order],[first])[0],[7,'部分缺藥']);
});
test('only matching active identities can use M and a superseded order retains its own amount',()=>{
 const {bind,groups,view,archive}=fixture(),newer=evt('o2','訂貨',[item(4)],3);
 bind(7);assert.deepEqual(view([order,newer])[0],['','待到貨']);
 archive(7,'o1');bind(2,'o2');
 const both=groups([order,newer]);
 assert.equal(both[0].lines[0].received,2);
 const older=both.find(g=>g.id==='o1'&&g.sheet===sheet);
 assert.equal(older.lines[0].received,7);
 assert.deepEqual(arrivalResult_({g:older,line:older.lines[0]}),{status:'部分缺藥',rate:0.3});
 assert.deepEqual(view([order,newer,evt('cancel','取消訂貨',[item(4)],4,'o2')])[0],[7,'部分缺藥']);
 assert.deepEqual(view([evt('bad','訂貨',[{...item(4),name:'另一個藥名'}],2)])[0],['','待到貨']);
});
test('binding is atomic, stores the previous M value and never targets stock, prices, old K/L or logs',()=>{
 const {project,bind,archive}=fixture(),small=evt('o1','訂貨',[item(10)]);
 const changes=project([small]);
 const [save,copy,clear,grid]=changes;
 assert.equal(save.updateCells.start.columnIndex,15);
 assert.equal(save.updateCells.start.sheetId,111);
 assert.equal(save.updateCells.rows[0].values[0].userEnteredValue.stringValue,key);
 assert.equal(copy.copyPaste.pasteType,'PASTE_VALUES');
 assert.equal(copy.copyPaste.destination.startColumnIndex,18);
 assert.deepEqual(copy.copyPaste.source,{sheetId:333,startRowIndex:2,endRowIndex:3,startColumnIndex:12,endColumnIndex:13});
 assert.deepEqual(clear.repeatCell.range,copy.copyPaste.source);
 assert.deepEqual(clear.repeatCell.cell,{});
 assert.equal(clear.repeatCell.fields,'userEnteredValue');
 assert.equal(grid.updateCells.range.endColumnIndex,9);
 const cells=grid.updateCells.rows[0].values.map(v=>v.userEnteredValue);
 assert.match(cells[3].formulaValue,/COUNTIFS/);assert.match(cells[7].formulaValue,/ISBLANK/);
 assert.match(cells[7].formulaValue,/ISFORMULA/);assert.match(cells[7].formulaValue,/\$M\$3:\$M/);
 assert.equal(cells[8].stringValue,'o1|模擬');
 bind(7);archive(0);
 const same=project([small],[evt('r1','進貨',[item(4)],1)]);
 assert.equal(same.length,1);assert.match(same[0].updateCells.rows[0].values[3].userEnteredValue.formulaValue,/MAX\(4,H2\)/);
 const reverted=project([small,evt('c1','取消訂貨',[item(10)],2,'o1')]);
 const restore=reverted.find(r=>r.repeatCell?.range.sheetId===333);
 assert.equal(restore.repeatCell.cell.userEnteredValue.numberValue,0);
 assert.equal(reverted.at(-1).repeatCell.range.endColumnIndex,9);
});
test('duplicates, mismatched identifiers and invalid existing inputs fail safely before clearing M',()=>{
 const {data,formulas,amounts,project,bind,rows,state,ctx}=fixture();
 const orders=[evt('o1','訂貨',[item(10)])];
 data[2][0]=code;assert.throws(()=>project(orders),/編號或藥名/);data[2][0]='T-02';
 data[1][2]='已變更';assert.throws(()=>project(orders),/編號或藥名/);data[1][2]=name;
 formulas[0][0]='=1+1';assert.throws(()=>project(orders),/核對/);formulas[0][0]='';
 for(const value of [NaN,-1,1.2,'7',new Date()]){amounts[0][0]=value;assert.throws(()=>project(orders),/核對/);}
 bind(7);rows[1][8]='unrelated';assert.throws(state,/訂單識別/);
 rows[0][15]='changed';assert.throws(state,/標題/);
 assert.equal(ctx.arrivalMRead_([]),null);
});
test('new supplier tabs include a manual quantity field, validation and safely quoted formula references',()=>{
 const {ctx}=fixture(),sh="測'試單方";
 const [headers,,rule]=ctx.arrivalNewSheet_(88,sh);
 const m=headers.updateCells.rows[0].values[2];
 assert.equal(m.userEnteredValue.stringValue,'入貨量');assert.match(m.note,/不會增加庫存/);
 assert.equal(rule.setDataValidation.range.startColumnIndex,12);
 assert.equal(rule.setDataValidation.rule.strict,true);
 const formula=ctx.arrivalMCells_(9,{key:sh+'|A1',batch:'batch'},'',false)[2].userEnteredValue.formulaValue;
 assert.ok(formula.includes("'測''試單方'!$M$3:$M"));
});
