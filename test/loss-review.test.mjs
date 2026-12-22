import {lossReviewEditor} from '../web/loss-review-editor.mjs';
import {assertLossReadback} from '../web/loss-unified.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {planCumulative} from '../src/loss-cumulative.mjs';
import {orderReviewIndices} from '../web/order-review-sort.mjs';
import {lossReviewRows,lossReviewLine,lossReviewTotals,lossReasonFields,lossReviewReason,reviseLossSlip} from '../web/loss-review.mjs';

const lines=[
 {sheet:'科達單方',code:'A1027',name:'白朮',total:6},
 {sheet:'科達單方',code:'A083',name:'陳皮',total:4},
 {sheet:'天明單方',code:'A1027',name:'白朮',total:3}
];
const draft={kind:'tcm-loss-cumulative',version:3,date:'2026-12-09',actor:'甲',lines,reason:'',confirmBlankZero:true,completionSheets:['科達單方','天明單方']};
const raw=lines.map((l,i)=>({...l,date:draft.date,key:String(i),row:2+i,stock:[14,7,21][i],before:[2,1,0][i],revision:0}));
const preview={token:'checked',lines:planCumulative(raw)};

test('loss review uses stock as inventory and booked quantity only as the delta baseline',()=>{
 const rows=lossReviewRows(draft,preview);
 assert.deepEqual(rows.map(r=>[r.quantity,r.before,r.posted,r.delta,r.after]),[[6,14,2,4,10],[4,7,1,3,4],[3,21,0,3,18]]);
 for(const [n,d,after,correct] of [[6,4,10,false],[5,3,11,false],[2,0,14,false],[1,-1,15,true],[0,-2,16,true],[16,14,0,false]]){
  const r=lossReviewLine(rows[0],String(n));
  assert.deepEqual([r.delta,r.after,r.correct,r.quantity],[d,after,correct,n]);
  assert.equal(r.after,planCumulative([{...raw[0],total:n}],'更正')[0].stockAfter);
 }
 assert.equal(lossReviewLine(rows[2],0).correct,true);
 assert.deepEqual(lossReviewTotals(rows),{quantity:13,posted:3,subtract:10,restore:0,net:10});
 assert.deepEqual(lossReviewTotals([lossReviewLine(rows[0],1),...rows.slice(1)]),{quantity:8,posted:3,subtract:6,restore:1,net:5});
 assert.equal(lossReviewTotals([lossReviewLine(rows[0],0)]).net,-2);
});
test('loss review validates the exact draft, identity and server math before editing',()=>{
 const row=preview.lines[0];
 for(const change of [{date:'2026-12-08'},{name:'白芷'},{code:'A111'},{sheet:'天明單方'},{stock:null},{delta:5},{stockAfter:11},{before:null},{total:4},{revision:null}]){
  assert.throws(()=>lossReviewRows(draft,{...preview,lines:[{...row,...change},...preview.lines.slice(1)]}),/核對/);
 }
 for(const bad of [{lines:preview.lines},{token:'x',lines:[]},{...preview,lines:[row,row,preview.lines[2]]}])assert.throws(()=>lossReviewRows(draft,bad),/核對/);
 const reversed=lossReviewRows(draft,{...preview,lines:[...preview.lines].reverse()});
 assert.deepEqual(reversed.map(r=>[r.sheet,r.name,r.before]),[['科達單方','白朮',14],['科達單方','陳皮',7],['天明單方','白朮',21]]);
});
test('all four loss sorts reflect current numbers without changing draft order or mixing duplicate codes',()=>{
 const rows=lossReviewRows(draft,preview);
 rows[0]=lossReviewLine(rows[0],'12');
 for(const [key,asc,desc] of [['code',[1,0,2],[0,2,1]],['quantity',[2,1,0],[0,1,2]],['before',[1,0,2],[2,0,1]],['after',[0,1,2],[2,0,1]]]){
  assert.deepEqual(orderReviewIndices(rows,key,false),asc);assert.deepEqual(orderReviewIndices(rows,key,true),desc);
 }
 assert.deepEqual(rows.map(r=>r.quantity),[12,4,3]);
 assert.deepEqual(draft.lines.map(r=>r.total),[6,4,3]);
 assert.deepEqual(preview.lines.map(r=>r.total),[6,4,3]);
});
test('invalid loss inputs do not silently become zero or contribute to totals',()=>{
 const rows=lossReviewRows(draft,preview);
 for(const bad of ['',null,undefined,'  ',false,'-1','3.5',17,1000001,'x']){
  const r=lossReviewLine(rows[0],bad);
  assert.ok(r.error);assert.equal(r.after,null);assert.equal(r.quantity,null);
  assert.equal(lossReviewTotals([r]),null);
  for(const key of ['after','quantity'])for(const desc of [false,true])assert.equal(orderReviewIndices([r,rows[1]],key,desc).at(-1),0);
 }
 assert.match(lossReviewLine({...rows[0],before:1000000},0).error,/上限/);
 assert.match(lossReviewLine(rows[0],17).error,/庫存不足/);
});
test('corrections retain saved text, support standard reasons, and require a specific other reason',()=>{
 for(const label of ['數量誤填','其他原因：依實際盤點','原登錄數量有誤，依實際耗損更正累計。','重複登錄：同一筆']){
  const {kind,note}=lossReasonFields(label);assert.equal(lossReviewReason(kind,note),label);
 }
 assert.equal(lossReviewReason('quantity',''), '數量誤填');
 assert.equal(lossReviewReason('other',' 調整 '),'其他原因：調整');
 for(const kind of ['','bad','other'])assert.throws(()=>lossReviewReason(kind,' '),/原因/);
 assert.throws(()=>lossReviewReason('other','字'.repeat(501)),/500/);
});
test('only an unchanged unsent loss slip may be revised, keeping its prices, scope and identifier',()=>{
 const saved={id:'LOSS-example',phase:'draft',verified:false,draft,formPrices:[{...lines[0],value:'201'}]};
 const changes={totals:[5,2,1],reason:''},revised=reviseLossSlip(saved,structuredClone(saved),changes);
 assert.deepEqual(revised,{...saved,draft:{...draft,lines:lines.map((l,i)=>({...l,total:changes.totals[i]}))}});
 for(const live of [null,{...saved,phase:'submitted'},{...saved,verified:true},{...saved,draft:{...draft,actor:'乙'}},{...saved,id:'another'}])assert.throws(()=>reviseLossSlip(saved,live,changes),/變更/);
 for(const totals of [[1],[0,2,3],[2,-1,4],[1,2,3.5],[1,2,1000001],[null,2,3]])assert.throws(()=>reviseLossSlip(saved,saved,{totals,reason:''}));
 assert.equal(reviseLossSlip(saved,saved,{totals:[0,1,2],reason:'數量誤填'}).draft.reason,'數量誤填');
 assert.equal(saved.draft.lines[0].total,6);
});

test('the correction editor preserves an existing multiline note without joining digits',()=>{
 const reason='其他原因：補登第 1\n2 號調整';
 const {html}=lossReviewEditor({...draft,reason,completionSheets:undefined},preview,String);
 assert.match(html,/<textarea [^>]*id="review-loss-note"/);
 const parsed=lossReasonFields(reason);
 assert.equal(lossReviewReason(parsed.kind,parsed.note),reason);
});
test('readback matches independent row orders by supplier and drug and rejects duplicates or changed data',()=>{
 const d={...draft,completionSheets:undefined};
 const lines=preview.lines.map(r=>({...r,before:r.total,delta:0,stock:r.stockAfter,revision:r.revision+1}));
 const p={...preview,lines:[...preview.lines].reverse()};
 assert.doesNotThrow(()=>assertLossReadback(d,p,{lines:[lines[1],lines[2],lines[0]]}));
 for(const bad of [lines[1],{...lines[0],revision:4},{...lines[0],name:'別項'},{...lines[0],stock:1}]){
  assert.throws(()=>assertLossReadback(d,p,{lines:[bad,lines[1],lines[2]]}),/核對/);
 }
});
