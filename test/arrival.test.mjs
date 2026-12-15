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
test('only last ten closed orders, pending excluded, partial counts once, sorting numeric',async()=>{
 const {arrivalIndex,arrivalFields}=await import('../web/arrival-fields.mjs');
 const line={code,name,quantity:5};
 const groups=Array.from({length:12},(_,i)=>({sheet,closed:i!==0,lines:[{...line,received:i===1?0:i===2?3:i===11?0:5}]}));
 const index=arrivalIndex(groups),r=arrivalFields(index,{code,drug:name,name:sheet});
 assert.equal(r.stockout,'待到貨');assert.equal(r.shortage,'20%（2/10）');
 assert.equal(arrivalFields(index,{code:'A2',drug:name,name:sheet}).stockout,'未叫藥');
 assert.equal(arrivalFields(index,{code:'A2',drug:name,name:sheet}).shortage,'');
 assert.equal(sortSheetRows([r,{...r,shortage:'9%（1/11）',rate:9}],'shortage','asc')[0].rate,9);
});
