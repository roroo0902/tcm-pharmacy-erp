import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {sortSheetRows} from '../web/sheets-sort.mjs';
const src=readFileSync('gas/cloud/Shortage.gs','utf8');
const sheet='科達單方',code='A1',name='丹參';
function event(id,quantity=5,date='2026-12-16',change={}) {
 return {time:date+'T05:00:00Z',draft:{id,date,action:id.startsWith('o')?'訂貨':'進貨',lines:[{code,name,sheet,quantity,...change}]}};
}
const rev=(id,action='沖銷')=>({draft:{id:'undo'+id,action,reverses:id}});
function read(orders,receipts=[],events=[]){
 const ctx=vm.createContext({orders,receipts,events});
 vm.runInContext(src,ctx);
 assert.equal(typeof ctx.arrivalGroups_,'function','must derive from effective ledger entries');
 return JSON.parse(JSON.stringify(ctx.arrivalGroups_(orders,receipts,events)));
}
const close=(g,used)=>({key:g.key,kind:'close',used:used??g.lines.flatMap(l=>l.choices.map(c=>[l.code,c.id,c.quantity]))});
test('no orders, zero quantities and cancelled orders do not count',()=>{
 assert.deepEqual(read([event('o1'),rev('o1','取消訂貨'),event('o2',0)]),[]);
});
test('merge split receipts only from same sheet, code, name and eligible date',()=>{
 const orders=[event('o1')],receipts=[event('r1',2),event('r2',3),event('r3',5,undefined,{sheet:'天明單方'}),event('r4',5,'2026-12-12'),event('r5',5,undefined,{name:'其他藥'}),event('r6',5,undefined,{code:'A2'})];
 const [g]=read(orders,receipts);
 assert.equal(g.closed,false); assert.deepEqual(g.lines[0].choices.map(c=>c.id).sort(),['r1','r2']);
 const [done]=read(orders,receipts,[close(g)]);
 assert.equal(done.lines[0].received,5);assert.equal(done.closed,true);
 assert.equal(read(orders,[...receipts,rev('r2')],[close(g)])[0].closed,false);
 assert.equal(read(orders,receipts,[close(g),{kind:'open',key:g.key}])[0].closed,false);
});
test('no double receipt and no auto allocation between competing orders',()=>{
 const o=[event('o1'),event('o2')],r=[event('r1',7)];
 const [g]=read(o,r);
 assert.ok(g.lines[0].choices[0].ambiguous);
 const next=read(o,r,[close(g,[[code,'r1',5]])]).find(x=>!x.closed);
 assert.equal(next.lines[0].choices[0].quantity,2);
});
test('one order spanning suppliers can be closed separately',()=>{
 const o=event('o1');o.draft.lines.push({...o.draft.lines[0],sheet:'天明單方'});
 const [g]=read([o]);assert.equal(read([o],[],[close(g)]).filter(g=>g.closed).length,1);
});
test('latest item only, no inherited percentage, safe names and numeric sorting',async()=>{
 const {arrivalIndex,arrivalFields}=await import('../web/arrival-fields.mjs');
 const groups=Array.from({length:12},(_,i)=>({sheet,closed:i!==0,lines:[{code,name,quantity:10,received:i===1?7:i===2?0:10}]}));
 const get=(i,change={})=>arrivalFields(arrivalIndex(groups.slice(i)),{code,drug:name,name:sheet,...change});
 assert.equal(get(0).stockout,'待到貨');assert.equal(get(0).shortage,'');
 assert.equal(get(1).shortage,'30%');assert.equal(get(1).rate,30);assert.equal(get(1).stockout,'部分缺藥');
 assert.equal(get(2).shortage,'100%');assert.equal(get(3).shortage,'0%');
 assert.equal(get(1,{code:'A2'}).stockout,'');assert.equal(get(1,{name:'他廠單方'}).shortage,'');
 assert.equal(get(1,{drug:'另一種藥'}).stockout,'待核對');
 assert.equal(get(1,{warning:'編號重複'}).shortage,'');
 assert.deepEqual(sortSheetRows([get(1),get(0),get(2),get(3)],'shortage','desc').map(r=>r.rate),[100,30,0,null]);
});
test('manual, QA and calibration items cannot enter the operational ledger view',()=>{
 assert.deepEqual(read([event('o1',1,undefined,{manual:true}),event('o2',1,undefined,{sheet:'校正專用單方'}),event('o3',1,undefined,{code:'QA-01'})]),[]);
});
test('zero, partial, exact, over and missing inputs',async()=>{
 const {arrivalResult_,arrivalRows_}=await import('../src/arrival-summary.mjs');
 const result=(received,quantity=10)=>arrivalResult_({g:{closed:true},line:{quantity,received}});
 assert.deepEqual(result(0),{status:'缺藥',rate:1});assert.deepEqual(result(7),{status:'部分缺藥',rate:0.3});
 assert.deepEqual(result(10),{status:'到齊',rate:0});assert.deepEqual(result(11),{status:'到齊',rate:0});
 for(const arg of [[0,0],[-1],[null],[undefined],[2.5]])assert.equal(result(...arg).rate,null);
 const lines=[{name,code,quantity:5,received:0}];
 const old={sheet,date:'2026-12-18',id:'old',lines,closed:true};
 const newest={...old,id:'new',date:'2026-12-19',closed:false};
 assert.deepEqual(arrivalRows_([newest,old]),[[sheet+'|'+code,name,5,'','待到貨',newest.date,'new']]);
});

test('new supplier sheets use independent K and L spill headers, with quoted titles',()=>{
 const ctx=vm.createContext({});vm.runInContext(src,ctx);
 const [header,rate]=ctx.arrivalNewSheet_(712,'甲"乙單方');
 assert.equal(header.updateCells.start.columnIndex,10);
 const [k,l]=header.updateCells.rows[0].values.map(v=>v.userEnteredValue.formulaValue);
 assert.ok(k.includes('"甲""乙單方|"'));assert.ok(k.includes('COUNTIF(B3:B,code)'));
 assert.ok(l.includes('K3:K'));assert.ok(l.includes('MAX(0,(qty-got)/qty)'));
 assert.equal(rate.repeatCell.cell.userEnteredFormat.numberFormat.type,'PERCENT');
});
test('a missing derived tab warns after a commit without retrying any ledger write',()=>{
 const ctx=vm.createContext({});vm.runInContext(src,ctx);
 assert.match(ctx.arrivalAfterCommit_('訂貨').warning,/勿重複入帳/);
 assert.equal(ctx.arrivalAfterCommit_('建檔').warning,undefined);
});
