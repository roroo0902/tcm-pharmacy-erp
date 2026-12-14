import test from 'node:test';import assert from 'node:assert/strict';import {operationResult,checkLossResult,lossResultForView} from '../web/operation-result.mjs';
const d={kind:'tcm-loss-cumulative',version:3,date:'2026-11-03',actor:'驗收',lines:[{sheet:'科達單方',code:'A001',name:'藥品',total:2}]};const p={id:'LOSS-TEST',draft:d,verified:false};
for(const action of ['訂貨','建檔','沖銷'])test('receipt hides unrelated completed '+action,()=>{const x={id:'ERP-OTHER',action,verified:true,lines:[]},before=JSON.stringify(x);assert.doesNotMatch(operationResult(x,'receipt'),/ERP-OTHER|receipt-resume/);assert.equal(JSON.stringify(x),before);});
test('unrelated unresolved receipt operation retains lookup but no retry',()=>{const h=operationResult({action:'沖銷',id:'OTHER'},'receipt');assert.match(h,/receipt-check/);assert.doesNotMatch(h,/receipt-resume|receipt-edit|OTHER/);});
test('pending receipt details are collapsed and leave recovery to the form action',()=>{
 const receipt={id:'ERP-TEST',action:'進貨',date:d.date,actor:d.actor,lines:[{...d.lines[0],quantity:2}]};
 const html=operationResult(receipt,'receipt',receipt.id);
 assert.match(html,/<details><summary>查看上一筆進貨明細<\/summary>.*進貨登入-時間未記錄.*進貨 2 瓶.*<\/details>/);
 assert.doesNotMatch(html,/<button|<details open/);
 const completed=operationResult({...receipt,verified:true},'receipt');
 assert.doesNotMatch(completed,/重新核對同步結果|receipt-check/);
 assert.match(completed,/receipt-hide">隱藏此提示/);
 assert.doesNotMatch(operationResult({...receipt,verified:true},'receipt',receipt.id),/<details>/);
});
test('loss keeps its retry only while pending and hides identifiers in closed details',()=>{
 const html=operationResult(p,'loss',p.id);
 assert.match(html,/<details><summary>查看交易明細/);
 assert.match(html,/loss-resume/);
 assert.doesNotMatch(html,/<details open|核對完成|核對一致/);
 const verified={...p,verified:true};
 assert.doesNotMatch(operationResult(verified,'loss'),/loss-resume|loss-check/);
 assert.match(operationResult(verified,'loss'),/loss-hide/);
 assert.match(html,/loss-check/);
 assert.doesNotMatch(operationResult(verified,'loss',p.id),/<details>/);
});
test('loss requires complete exact date, identity and totals, including zero',()=>{const row={...d.lines[0],posted:2,error:''};assert.equal(checkLossResult(d,{date:d.date,loss:[row]}),true);for(const loss of [[],[row,row],[{...row,posted:1}],[{...row,posted:null}],[{...row,name:'不同'}],[{...row,error:'待核對'}]])assert.throws(()=>checkLossResult(d,{date:d.date,loss}));assert.throws(()=>checkLossResult(d,{date:'2026-11-02',loss:[row]}));assert.equal(checkLossResult({...d,lines:[{...d.lines[0],total:0}]},{date:d.date,loss:[{...row,posted:0}]}),true);});
test('display escapes fields and does not mutate drafts',()=>{const x={...p,draft:{...d,actor:'<script>',reason:'<img>'}},before=JSON.stringify(x);assert.doesNotMatch(operationResult(x,'loss'),/<script>|<img>/);assert.equal(JSON.stringify(x),before);});

const sheet=d.lines[0].sheet;
const slip=(total,id='loss-'+total)=>({id,verified:true,phase:'posted',draft:{
 ...d,lines:[{...d.lines[0],total}],completionSheets:[sheet]
}});
const snapshot=posted=>({date:d.date,loss:[{...d.lines[0],posted}],completion:[{sheet,date:d.date,eligibleComplete:true}]});
test('corrected daily totals are selected from the latest sheet read, independent of storage order',()=>{
 const records=[slip(1),slip(3),slip(2)],before=structuredClone(records);
 for(const order of [records,[...records].reverse()]){
  const active=lossResultForView(order,records[2].id,sheet,snapshot(1));
  assert.equal(active,records[0]);
  const html=operationResult(active,'loss');
  assert.match(html,/當日累計 1 瓶/);assert.doesNotMatch(html,/當日累計 2 瓶|供重試/);
 }
 assert.deepEqual(records,before);
 assert.equal(lossResultForView([slip(1),slip(0)],'',sheet,snapshot(0)).draft.lines[0].total,0);
});
test('a historical loss receipt is not proof of the current date, category, totals or completion',()=>{
 const base=snapshot(1),done=slip(1);
 for(const data of [null,snapshot(3),{...base,date:'2026-11-02'},{...base,loss:[...base.loss,...base.loss]},
  {...base,completion:[]},{...base,completion:[{...base.completion[0],eligibleComplete:false}]},
  ...[{posted:null},{name:'已變更'},{code:'已變更'},{error:'庫存未核對'}].map(fields=>({...base,loss:[{...base.loss[0],...fields}]}))]){
  assert.equal(lossResultForView([done],done.id,sheet,data),undefined);
 }
 assert.equal(lossResultForView([done],done.id,'其他單方',base),undefined);
 const extra={...done,draft:{...done.draft,lines:[...done.draft.lines,{...d.lines[0],sheet:'其他單方'}]}};
 assert.equal(lossResultForView([extra],extra.id,sheet,base),undefined);
});
test('unresolved loss slips stay available while the view loads or another verified slip matches',()=>{
 const other={...p,id:'other',draft:{...d,date:'2026-11-02'}},done=slip(2);
 assert.equal(lossResultForView([done,other],done.id,sheet,snapshot(2)),other);
 assert.equal(lossResultForView([p,other,done],other.id,sheet,null),other);
 assert.equal(lossResultForView([done,p],p.id,'其他單方',snapshot(3)),p);
});
test('complete-only slips and duplicate local confirmations do not depend on the local key order',()=>{
 const older={...slip(1,'a'),checkedAt:10},newer={...slip(1,'b'),checkedAt:20};
 const empty={...older,draft:{...older.draft,lines:[]}};
 assert.equal(lossResultForView([empty],'',sheet,snapshot(1)),empty);
 assert.match(operationResult(empty,'loss'),/本筆僅確認分類登錄完成/);
 const invalid={...older,draft:{...older.draft,lines:[null]}};
 assert.equal(lossResultForView([invalid,newer],'',sheet,snapshot(1)),newer);
 assert.equal(lossResultForView([newer,older],'',sheet,snapshot(1)),newer);
 assert.equal(lossResultForView([older,newer],'',sheet,snapshot(1)),newer);
});
