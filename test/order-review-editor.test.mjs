import test from 'node:test';
import assert from 'node:assert/strict';
import {projectedStock,orderReviewIndices} from '../web/order-review-sort.mjs';
import {cloudDraft} from '../src/cloud-transaction.mjs';
import {orderReviewModel} from '../web/order-review-editor.mjs';

const items=[
 ['A1027','白朮',6,14,29000],['A083','陳皮',6,7,18000],['A1024','白芷',3,4,18000],
 ['A1023','白芍',2,9,24000],['A1034','肉蓯蓉',1,4,45000],['A1051','板藍根',1,3,20000]
];
const lines=items.map(([code,name,quantity,,unitPriceCents])=>({sheet:'科達單方',code,name,quantity,unitPriceCents}));
const draft=cloudDraft({kind:'tcm-cloud',version:2,currency:'TWD',action:'訂貨',id:'ERP-order-preview',date:'2026-12-22',actor:'測試',note:'保留',lines});
const preview=lines.map((l,i)=>({...l,before:items[i][3],after:items[i][3],amountCents:[174000,108000,54000,48000,45000,20000][i]}));

test('order edit recalculates projected stock, bottle count, line amounts and difference without receiving stock',()=>{
 const read=orderReviewModel(draft,preview);
 const before=read(['6','6','3','2','1','1']);
 assert.deepEqual([before.count,before.cents,before.delta,before.changed],[19,449000,0,[]]);
 const e=read(['8','6','3','2','1','1']);
 assert.deepEqual([e.count,e.cents,e.delta,e.changed],[21,507000,58000,[0]]);
 assert.deepEqual(e.lines.map(projectedStock),[22,13,7,11,5,4]);
 assert.deepEqual(e.lines.map(l=>l.amountCents),[232000,108000,54000,48000,45000,20000]);
 assert.deepEqual(e.lines.map(l=>l.after),[14,7,4,9,4,3]);
 assert.deepEqual(e.next,cloudDraft({...draft,lines:[{...lines[0],quantity:8},...lines.slice(1)]}));
 assert.deepEqual([draft.lines[0].quantity,preview[0].amountCents],[6,174000]);
 const reduced=read(['1','12','3','2','1','1']);
 assert.deepEqual([reduced.count,reduced.cents,reduced.delta],[20,412000,-37000]);
 assert.deepEqual(orderReviewIndices(reduced.lines,'projected',true),[1,0,3,2,4,5]);
 assert.deepEqual(orderReviewIndices(reduced.lines,'quantity',false),[0,4,5,3,2,1]);
});

test('order edit matches the original identity across vendors, prices, reversed previews and manual items',()=>{
 const d=cloudDraft({...draft,lines:[
  lines[0],{...lines[0],sheet:'天明單方',unitPriceCents:1275},
  {sheet:'測試OTC',code:'',name:'免費',quantity:2,manual:true,unitPriceCents:0},
  {sheet:'測試OTC',code:'',name:'未提供',quantity:2,manual:true}
 ],shortageLinks:[{shortageId:'SH-11111111-1111-1111-1111-111111111111',sheet:'科達單方',code:'A1027',quantity:6}]});
 const p=d.lines.map((l,i)=>({...l,before:[14,1,'未建檔','未建檔'][i]})).reverse();
 const e=orderReviewModel(d,p)(['4','3','5','2']);
 assert.deepEqual(e.next.lines.map(l=>l.quantity),[2,5,3,4]);
 assert.deepEqual(e.lines.map(projectedStock),['待核對','待核對',6,16]);
 assert.deepEqual(e.lines.map(l=>l.amountCents),[undefined,0,6375,58000]);
 assert.deepEqual([e.count,e.missing,e.cents,e.delta],[14,1,64375,-117275]);
 assert.equal(e.next.shortageLinks[0].quantity,2);
 assert.equal(orderReviewModel(d,p)(['2','2','6','9']).next.shortageLinks[0].quantity,9);
 assert.deepEqual(cloudDraft(e.next),e.next);
 assert.equal(d.shortageLinks[0].quantity,6);
});

test('invalid or incomplete quantities produce no order to submit and sort last',()=>{
 const read=orderReviewModel(draft,preview);
 for(const v of ['','0','-1','2.5','1000001','abc']){
  const e=read(['2',v,'3','2','1','1']);
  assert.ok(e.issue);assert.ok(!e.next);
  assert.equal(e.lines[1].quantity,null);assert.equal(e.lines[1].amountCents,undefined);
  assert.equal(e.cents,undefined);assert.equal(e.count,undefined);
  for(const desc of [true,false])for(const k of ['quantity','projected'])assert.equal(orderReviewIndices(e.lines,k,desc).at(-1),1);
 }
 assert.equal(read(['1000000','1','1','1','1','1']).count,1000005);
 assert.throws(()=>read(['1']),/不一致/);
});

test('an extra or mismatched server row and unsafe totals cannot become a confirmable order',()=>{
 for(const rows of [preview.slice(1),[...preview,preview[0]],[preview[0],...preview.slice(0,-1)],
  ...['quantity','code','sheet','unitPriceCents','name','manual'].map(k=>[{...preview[0],[k]:k==='manual'?true:123},...preview.slice(1)])]){
  assert.throws(()=>orderReviewModel(draft,rows),/不一致/);
 }
 const many=Array.from({length:100},(_,i)=>({...lines[0],code:'A'+i,unitPriceCents:100000000,quantity:1}));
 const r=orderReviewModel(cloudDraft({...draft,lines:many}),many)(Array(100).fill('1000000'));
 assert.match(r.issue,/金額/);assert.ok(!r.next);assert.equal(r.cents,undefined);
});
