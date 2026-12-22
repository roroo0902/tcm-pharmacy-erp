import {categoryScope} from '../web/category-scope.mjs';
import * as stockFilters from '../web/stock-filters.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {setImmediate as tick} from 'node:timers/promises';
import {priceCents} from '../web/receipt-pricing.mjs';
import {readLossForm,writeLossForm} from '../web/loss-form-drafts.mjs';
import {lossDraft,lossCorrectionReason} from '../web/loss-cloud.mjs';
import {lossEntryIssue,lossEntryNotice,assertLossAvailable,fillLossFormulaDisplays} from '../web/loss-readback.mjs';
import {lossSheets,lossSlips} from '../web/loss-pending-list.mjs';
import {lossResultForView} from '../web/operation-result.mjs';
import {sheetUrl} from '../web/sheets-data.mjs';
import {lossPage} from '../web/loss-pagination.mjs';
import {lossReasonFields,reviseLossSlip,lossReviewReason} from '../web/loss-review.mjs';
import {lossReasons} from '../web/loss-reasons.mjs';
import {supplierSelection} from '../web/supplier-catalog.mjs';
import {protectDraft} from '../web/page-safety.mjs';
import * as catalogEvents from '../web/catalog-events.mjs';

const today='2026-11-26', date='2026-11-25', actor='驗收員';
const rows=['科達','天明','富田'].map((brand,index)=>({
 id:'id-'+index, name:brand+'單方', gid:index+1, brand, category:'單方',
 code:'QA', drug:'測試藥', bottles:10, posted:0,
}));
const prior={id:'another-slip',phase:'submitted',verified:false,
 draft:{date:'2026-11-23',actor,lines:[{sheet:'科達單方',code:'QA',name:'測試藥',total:4}]}};

async function mountForm({direct=true,withPrices=false,blankSupplier=false}={}){
 const storage=Object.create({
  getItem(key){return this[key]??null;},
  setItem(key,value){this[key]=value;},
  removeItem(key){delete this[key];}
 });
 const priceStorage=new Map();
 const sessionStorage={getItem:key=>priceStorage.get(key)??null,setItem:(key,value)=>priceStorage.set(key,value),removeItem:key=>priceStorage.delete(key)};
 const slips=lossSlips(storage,'tcm-loss-result-v1');
 slips.save(prior);
 const nodes=new Map(), previews=[], posted=[], messages=[];
 const quantities=rows.map(row=>({dataset:{id:row.id},value:''}));
 const prices=rows.map(row=>({dataset:{id:row.id},value:'',setAttribute(){}}));
 function node(selector){
  if(!nodes.has(selector))nodes.set(selector,{
   value:'',textContent:'',innerHTML:'',validity:{valid:true},
   querySelectorAll(){return [];},prepend(){},insertAdjacentHTML(){},focus(){},
  });
  return nodes.get(selector);
 }
 const $=node;
 $('#loss-submit-complete').parentElement={parentElement:{querySelectorAll:()=>[{},{}]}};
 const document={getElementById:node,querySelector:$,querySelectorAll:sel=>sel==='.loss-qty'?quantities:sel==='.loss-price'?prices:[],createElement:()=>({})};
 const noop=()=>{};
 const listeners=new Map(),reads=[];
 let onRead=()=>({sources:rows,rows,completion:{}});
 const deps={...stockFilters,categoryStyles:'',categoryFilter:()=>Object.assign((sources,brand)=>{
   const brands=[...new Set(sources.map(s=>s.brand))];
   return {brands,...categoryScope(sources,brands.includes(brand)?brand:brands[0],[])};
  },{dispose(){},restore(value){assert.equal(value,"單方");}}),isCatalogWrite:catalogEvents.isCatalogWrite,lossEntryIssue,lossEntryNotice,assertLossAvailable,fillLossFormulaDisplays,lossResultForView,
  document,localStorage:storage,window:{sessionStorage,addEventListener:(type,fn)=>listeners.set(type,fn),removeEventListener:type=>listeners.delete(type)},
  navigator:{locks:{request:(_key,fn)=>fn()}},
  lossReasonFields,reviseLossSlip,lossReviewReason,priceCents,readLossForm,writeLossForm,lossDraft,lossCorrectionReason,lossSheets,lossSlips,lossPage,lossReasons,supplierSelection,protectDraft,
  today:()=>today,lossLayout:'',lossCompletionMarkup:'',LOSS_SHEET:'#',sheetUrl,
  alignOrderWord:()=>noop,watchSupplierCatalog:()=>noop,quantitySteppers:noop,sortSheetRows:list=>list,
  mountLossCompletion:()=>({show:noop,dispose:noop}),createLossResultCheck:()=>noop,showLossCheckResult:noop,
  beginProcessing:()=>({close:noop}),isProcessing:()=>false,createRefreshStatus:()=>({start:noop,finish:noop}),
  createLossLoader:read=>read,readLossWithTimeout:read=>read(),verifiedLossCatalog:data=>data,
  runDirect:async(method,input,token,options)=>{assert.equal(method,'readDailyLossGrid');reads.push({input,options});return onRead();},
  directEnabled:()=>direct,operationResult:()=>'',showLossSlips:()=>({close:noop}),
  directReview:(draft,_ask,onSuccess,_message,options)=>previews.push({
   draft,back:options.onReturn,revise:options.onLossRevision,sort:options.lossSort,rejected:options.onLossConflict,receiveReply:()=>onSuccess({message:'ok'}),
   async post({loseReply=false}={}){
    await options.beforeCommit(draft);
    posted.push(structuredClone(draft));
    if(!loseReply)await onSuccess({message:'ok'});
   }
  }),
 };
 const source=readFileSync(new URL('../web/loss.mjs',import.meta.url),'utf8')
  .replace(/^import [^\n]+;\r?\n/gm,'').replace(/^export /gm,'');
 const mount=new Function(...Object.keys(deps),source+'\nreturn mountLoss;')(...Object.values(deps));
 let confirmEdit,confirmCorrection;
 $('#loss-reason').setCustomValidity=()=>{};
 const ask=(_html,_confirm,label,_backLabel,back)=>{
  if(label==='繼續核對差額'){confirmCorrection=_confirm;return;}
  if(label==='載入並修改'){confirmEdit=_confirm;return;}
  assert.equal(direct,false,'unexpected extra dialog');
  assert.equal(label,'開啟 Google 核對頁');
  previews.push({back});
 };
 mount({esc:String,fmt:String,ask,message:m=>messages.push(m)});
 await tick();
 $('#loss-date').value=date;$('#loss-date').onchange();await tick();
 $('#loss-actor').value=actor;
 function choose(brand){$('#loss-brands').onclick({target:{closest:()=>({dataset:{brand}})}});}
 function fill(index,value){choose(rows[index].brand);quantities[index].value=value;quantities[index].oninput();}
 function visible(index,value){
  choose(rows[index].brand);
  assert.match($('#loss-table tbody').innerHTML,new RegExp('data-id="'+rows[index].id+'"[^>]*value="'+value+'"'));
 }
 const submit=async()=>{
  confirmCorrection=null;
  $('#loss-submit-complete').onclick();await tick();
  if(confirmCorrection){
   $('#loss-reason-kind').value='unused';
   $('#loss-reason-kind').onchange();
   confirmCorrection();await tick();
  }
 };
 function setPrice(index,value){choose(rows[index].brand);prices[index].value=value;prices[index].oninput();}
 if(withPrices){setPrice(0,'132.50');setPrice(1,'0');setPrice(2,'');}
 fill(0,'2');if(blankSupplier)choose(rows[1].brand);else fill(1,'0');
 await submit();
 assert.equal(previews.length,1,messages.join('\n'));
 const edit=async()=>{assert.ok($('#loss-edit').onclick);$('#loss-edit').onclick();assert.ok(confirmEdit);await confirmEdit();};
 return {$,slips,previews,posted,choose,fill,visible,submit,setPrice,sessionStorage,messages,edit,reads,
  setRead(fn){onRead=fn;reads.length=0;},
  storage(key='tcm-supplier-catalog-write-v1',newValue='now'){listeners.get('storage')({key,newValue});},
  correct:()=>confirmCorrection(),
 };
}

function updatedGrid(posted){
 return {sources:rows,rows:rows.map(row=>({...row,posted,bottles:10-posted})),completion:{}};
}

test('another tab writing locks old totals, discards raced replies, and restores inputs from multiple suppliers',async()=>{
 const f=await mountForm({withPrices:true});
 await f.previews[0].back();
 const pending=[];
 f.setRead(()=>new Promise(resolve=>pending.push(resolve)));
 f.storage('unrelated');f.storage(undefined,null);
 assert.equal(f.reads.length,0);
 f.storage();
 assert.equal(f.$('#loss-submit-complete').disabled,true);
 f.visible(0,'2');
 assert.match(f.$('#loss-table tbody').innerHTML,/class="loss-qty"[^>]*disabled/);
 f.storage();f.storage();await tick();
 assert.equal(pending.length,1);
 assert.deepEqual(f.reads[0],{input:{date},options:{fresh:true}});
 pending[0](updatedGrid(4));await tick();
 assert.equal(f.$('#loss-submit-complete').disabled,true);
 assert.doesNotMatch(f.$('#loss-table tbody').innerHTML,/已入帳累計">4 瓶/);
 assert.equal(pending.length,2);
 pending[1](updatedGrid(1));await tick();
 assert.equal(f.$('#loss-submit-complete').disabled,false);
 f.visible(0,'2');
 assert.match(f.$('#loss-table tbody').innerHTML,/已入帳累計">1 瓶/);
 assert.match(f.$('#loss-table tbody').innerHTML,/class="loss-price"[^>]*value="132.50"/);
 f.visible(1,'0');
 assert.equal(f.$('#loss-actor').value,actor);
 assert.equal(f.posted.length,0);
});

test('failed cross-tab refresh blocks stale entries until a manual retry succeeds',async()=>{
 const f=await mountForm();
 await f.previews[0].back();
 f.setRead(()=>{throw Error('offline');});
 f.storage();await tick();
 f.visible(0,'2');
 assert.match(f.$('#loss-state-text').textContent,/offline/);
 assert.match(f.$('#loss-table tbody').innerHTML,/class="loss-qty"[^>]*disabled/);
 await f.submit();assert.equal(f.previews.length,1);
 f.setRead(()=>updatedGrid(3));
 f.$('#loss-refresh').onclick();await tick();
 assert.equal(f.reads[0].options.fresh,true);
 assert.equal(f.$('#loss-submit-complete').disabled,false);
 f.visible(0,'2');
 assert.match(f.$('#loss-table tbody').innerHTML,/已入帳累計">3 瓶/);
 assert.doesNotMatch(f.$('#loss-table tbody').innerHTML,/class="loss-qty"[^>]*disabled/);
});

test('a correction dialog opened before a remote write needs a new preview',async()=>{
 const f=await mountForm();
 await f.previews[0].back();
 f.$('#loss-submit-complete').onclick();
 f.setRead(()=>updatedGrid(5));f.storage();await tick();
 f.$('#loss-reason-kind').value='unused';f.correct();await tick();
 assert.equal(f.previews.length,1);
 assert.match(f.$('#loss-entry-error').textContent,/重新預覽/);
 f.visible(1,'0');
 await f.submit();assert.equal(f.previews.length,2);
});

test('a rejected fresh attempt can recover its own draft but cannot overwrite a newer attempt',async()=>{
 for(const changed of [false,true]){
  const f=await mountForm({withPrices:true}),p=f.previews[0];
  await p.post({loseReply:true});
  const slip=f.slips.list().find(r=>r.id!==prior.id);
  assert.ok(slip.attempt);
  if(changed)f.slips.save({...slip,attempt:'other-attempt'});
  assert.equal(await p.rejected(),!changed);
  if(changed){
   assert.equal(f.slips.get(slip.id).attempt,'other-attempt');
   assert.equal(f.slips.get(slip.id).phase,'submitted');
  }else{
   assert.equal(f.slips.get(slip.id).phase,'draft');
   await p.back();
   assert.equal(f.slips.get(slip.id),null);
   f.visible(0,'2');f.visible(1,'0');
   assert.equal(f.$('#loss-actor').value,actor);
  }
  assert.deepEqual(f.slips.get(prior.id),prior);
 }
});
test('an unresolved row cannot accept quantities and retains its original quantity for clearing',async()=>{
 const f=await mountForm(),old=rows[0];
 try{
  old.posted=null;old.postedError='庫存或更新日期無法核對';
  await f.previews[0].back();f.choose(old.brand);
  const markup=f.$('#loss-table tbody').innerHTML;
  assert.match(markup,/class="loss-qty"[^>]*disabled/);
  assert.match(markup,/class="loss-qty"[^>]*value="2"/);
  assert.doesNotMatch(markup,/class="loss-price"[^>]*disabled/);
  old.posted=0;old.postedError='';old.bottles=0;f.choose(old.brand);
  assert.doesNotMatch(f.$('#loss-table tbody').innerHTML,/class="loss-qty"[^>]*disabled/);
 }finally{old.posted=0;old.bottles=10;delete old.postedError;}
});
test('return restores the original day, actor and quantities across brands including explicit zero',async()=>{
 const f=await mountForm();
 await f.previews[0].back();
 assert.equal(f.$('#loss-date').value,date);
 assert.equal(f.$('#loss-actor').value,actor);
 assert.match(f.$('#loss-summary').textContent,/已填 2 項/);
 f.visible(0,'2');f.visible(1,'0');
 assert.deepEqual(f.slips.list(),[prior]);
 assert.equal(f.posted.length,0);
 await assert.rejects(()=>f.previews[0].post(),/耗損單已變更或移除/);
 f.fill(0,'3');f.fill(2,'1');
 await f.submit();
 assert.equal(f.previews.length,2);
 const next=f.previews[1];
 assert.deepEqual(next.draft.lines.map(line=>[line.sheet,line.total]).sort(),[
  ['科達單方',3],['天明單方',0],['富田單方',1],
 ].sort());
 assert.equal(next.draft.date,date);
 assert.equal(next.draft.actor,actor);
 await next.post();
 assert.equal(f.posted.length,1);
 assert.deepEqual(f.posted[0],next.draft);
 assert.deepEqual(f.slips.list().filter(rec=>!rec.verified),[prior]);
});

test('stale preview cannot return or repost a slip after submission or an unknown outcome',async()=>{
 const f=await mountForm();
 const preview=f.previews[0];
 await preview.post({loseReply:true});
 const pending=f.slips.list().find(r=>r.id!==prior.id);
 assert.equal(pending.phase,'submitted');
 await preview.back();
 assert.deepEqual(f.slips.get(pending.id),pending);
 assert.deepEqual(f.slips.get(prior.id),prior);
 await assert.rejects(()=>preview.post(),/耗損單已變更或移除/);
 assert.match(f.$('#loss-summary').textContent,/已填 0 項/);
 await f.submit();
 assert.equal(f.previews.length,1);
 assert.equal(f.posted.length,1);
});

test('return does not overwrite or remove a draft edited in a different tab',async()=>{
 const f=await mountForm();
 const local=f.slips.list().find(r=>r.id!==prior.id);
 const changed={...local,draft:{...local.draft,actor:'其他經手人'}};
 f.slips.save(changed);
 await f.previews[0].back();
 assert.deepEqual(f.slips.get(local.id),changed);
 assert.match(f.$('#loss-summary').textContent,/已填 0 項/);
 assert.equal(f.posted.length,0);
});

test('a late posting reply does not recreate the removed slip or clear new input',async()=>{
 const f=await mountForm(),preview=f.previews[0];
 await preview.post({loseReply:true});
 const submitted=f.slips.list().find(r=>r.id!==prior.id);
 assert.equal(submitted.phase,'submitted');
 f.slips.remove(submitted.id); // Removed by the other tab while the reply is in flight.
 f.fill(0,'2');
 f.fill(2,'5');
 await preview.receiveReply();
 assert.deepEqual(f.slips.list(),[prior]);
 assert.equal(f.posted.length,1);
 f.visible(0,'2');
 f.visible(2,'5');
});

test('an unconfirmed submission can be removed inline on the first click in the same tab',async()=>{
 const f=await mountForm();
 await f.previews[0].post({loseReply:true});
 await f.$('#loss-cancel').onclick();
 assert.deepEqual(f.slips.list(),[prior]);
 assert.equal(f.posted.length,1);
});

test('inline removal uses the displayed snapshot, preserves adjacent slips and independent inputs',async()=>{
 const f=await mountForm();
 const local=f.slips.list().find(r=>r.id!==prior.id);
 const staleClick=f.$('#loss-cancel').onclick;
 const edited={...local,draft:{...local.draft,actor:'另一位經手人'}};
 f.slips.save(edited);
 f.fill(2,'3');
 await staleClick();
 assert.deepEqual(f.slips.get(local.id),edited);
 assert.match(f.$('#loss-remove-status').textContent,/已變更或移除/);
 await f.$('#loss-cancel').onclick();
 assert.deepEqual(f.slips.list(),[prior]);
 await staleClick();
 assert.deepEqual(f.slips.list(),[prior]);
 assert.equal(f.posted.length,0);
 f.visible(2,'3');
});

test('return from the external Google review prompt also preserves both quantities',async()=>{
 const f=await mountForm({direct:false});
 await f.previews[0].back();
 f.visible(0,'2');f.visible(1,'0');
 assert.deepEqual(f.slips.list(),[prior]);
 assert.equal(f.posted.length,0);
});

test('per-brand price overrides including blank and zero survive review return, stay out of the loss payload and clear independently',async()=>{
 const f=await mountForm({withPrices:true});
 const draft=()=>readLossForm(f.sessionStorage,date);
 assert.deepEqual([...draft().prices],[[rows[2].id,'']]);
 assert(f.previews[0].draft.lines.every(line=>!Object.hasOwn(line,'unitPriceCents')&&!Object.hasOwn(line,'price')));
 await f.previews[0].back();
 assert.deepEqual([...draft().prices].sort(),[[rows[0].id,'132.50'],[rows[1].id,'0'],[rows[2].id,'']]);
 assert.deepEqual([...draft().quantities].sort(),[[rows[0].id,'2'],[rows[1].id,'0']]);
 f.$('#loss-clear').onclick();
 assert.equal(draft().rows.size,0);
});

test('a late acknowledgment keeps a new price and quantity even if it matches the submitted quantity',async()=>{
 const f=await mountForm({withPrices:true});
 await f.previews[0].post({loseReply:true});
 f.fill(0,'2');f.setPrice(0,'49.50');
 await f.previews[0].receiveReply();
 const d=readLossForm(f.sessionStorage,date);
 assert.equal(d.quantities.get(rows[0].id),'2');
 assert.equal(d.prices.get(rows[0].id),'49.50');
});

test('invalid unit price is flagged and blocks only entered loss lines',async()=>{
 const f=await mountForm();
 await f.previews[0].back();
 f.setPrice(0,'-1');
 await f.submit();
 assert.match(f.$('#loss-entry-error').textContent,/單價須為0或正數/);
 assert.equal(f.$('#loss-entry-error').hidden,false);
 assert.equal(f.previews.length,1);
 f.setPrice(0,'123.456');
 await f.submit();
 assert.match(f.$('#loss-entry-error').textContent,/最多兩位小數/);
 assert.equal(f.previews.length,1);
 f.setPrice(0,'0');
 f.setPrice(2,'-25');
 f.fill(0,'2');
 await f.submit();
 assert.equal(f.previews.length,2);
 assert.deepEqual(f.previews[1].draft.completionSheets.sort(),[rows[0].name,rows[1].name].sort());
 assert.equal(f.previews[1].draft.lines.some(line=>line.sheet===rows[2].name),false);
});

test('editing a saved slip retains its original completion sheets and other suppliers’ separate form inputs',async()=>{
 const f=await mountForm({withPrices:true});
 f.fill(2,'3');f.setPrice(2,'99.99');
 await f.edit(); // The active supplier is still third; the saved slip covers only first and second.
 await f.submit();
 assert.equal(f.previews.length,2,f.messages.join(' '));
 assert.deepEqual(f.previews[1].draft.completionSheets.sort(),[rows[0].name,rows[1].name].sort());
 assert.deepEqual(f.previews[1].draft.lines.map(l=>l.sheet).sort(),[rows[0].name,rows[1].name].sort());
 const d=readLossForm(f.sessionStorage,date);
 assert.equal(d.prices.get(rows[2].id),'99.99');assert.equal(d.quantities.get(rows[2].id),'3');
});

test('editing cannot replace another tab’s updated pending price even when the ledger payload is the same',async()=>{
 const f=await mountForm({withPrices:true});
 await f.edit();
 const local=f.slips.list().find(r=>r.id!==prior.id);
 const changed={...local,formPrices:[{...local.formPrices[0],value:'80.00'}]};
 f.slips.save(changed);
 await f.submit();
 assert.equal(f.previews.length,1);
 assert.match(f.$('#loss-entry-error').textContent,/原草稿已變更/);
 assert.equal(f.$('#loss-entry-error').hidden,false);
 assert.deepEqual(f.slips.get(local.id),changed);
});

test('the single source link follows the active loss sheet even when search returns no rows',async()=>{
 const f=await mountForm();
 const link=f.$('#loss-original');
 for(const source of rows){
  f.choose(source.brand);
  assert.equal(link.hidden,false);
  assert.equal(link.href,sheetUrl(source));
  assert.ok(link.title.includes(source.name));
  f.$('#loss-search').value='無符合資料';
  f.$('#loss-search').oninput();
  assert.match(f.$('#loss-table tbody').innerHTML,/colspan="7"/);
  assert.equal(link.href,sheetUrl(source));
 }
});

test('loss review returns edited cumulative totals across suppliers without mutating another slip',async()=>{
 const f=await mountForm({withPrices:true});
 const first=f.previews[0];
 assert.equal(typeof first.revise,'function');
 await first.back({totals:[3,1],reason:''});
 f.visible(0,'3');f.visible(1,'1');
 assert.equal(f.$('#loss-actor').value,actor);
 f.choose('科達');assert.match(f.$('#loss-table tbody').innerHTML,/value="132.50"/);
 assert.deepEqual(f.slips.list(),[prior]);
 assert.equal(f.posted.length,0);
});
test('loss recheck persists only the revised draft and ties confirmation to that exact copy',async()=>{
 const f=await mountForm({withPrices:true}),first=f.previews[0];
 const saved=f.slips.list().find(s=>s.id!==prior.id),sort={key:'after',descending:true};
 await first.revise({totals:[5,1],reason:''},sort);
 assert.equal(f.previews.length,2);assert.equal(f.posted.length,0);
 const second=f.previews[1],next=f.slips.get(saved.id);
 assert.deepEqual(second.sort,sort);assert.deepEqual(next.formPrices,saved.formPrices);
 assert.deepEqual(second.draft.lines.map(l=>l.total),[5,1]);
 assert.deepEqual(next.draft.lines,second.draft.lines);
 assert.deepEqual(next.draft.completionSheets,saved.draft.completionSheets);
 assert.equal(next.draft.reason,'');assert.equal(next.draft.actor,actor);
 await assert.rejects(first.post(),/變更/);
 await second.post();assert.equal(f.posted.length,1);
 assert.deepEqual(f.posted[0].lines.map(l=>l.total),[5,1]);
 assert.equal(f.slips.get(saved.id).verified,true);assert.deepEqual(f.slips.get(prior.id),prior);
});
test('another tab claiming a loss draft blocks recheck and return without overwriting it',async()=>{
 const f=await mountForm(),first=f.previews[0];
 const saved=f.slips.list().find(s=>s.id!==prior.id),live={...saved,phase:'submitted',attempt:'another-tab'};
 f.slips.save(live);
 const change={totals:[1,2],reason:''};
 await first.revise(change,{});await first.back(change);
 assert.equal(f.previews.length,1);assert.equal(f.posted.length,0);
 assert.deepEqual(f.slips.get(saved.id),live);
 assert.match(f.$('#loss-state-text').textContent,/變更/);
});
test('reopening a slip already loaded for editing cannot reuse old totals and leave them behind after review',async()=>{
 const f=await mountForm({withPrices:true});
 await f.edit();f.fill(0,'4');
 await f.$('#loss-resume').onclick();
 assert.equal(f.previews.length,1,'use form preview for a loaded draft');
 assert.match(f.$('#loss-state-text').textContent,/預覽並完成正常品項登錄/);
 await f.submit();
 assert.equal(f.previews.length,2);
 assert.equal(f.previews[1].draft.lines[0].total,4);
 await f.previews[1].revise({totals:[3,1],reason:''},{});
 await f.previews[2].post();
 assert.equal(readLossForm(f.sessionStorage,date).quantities.size,0);
 assert.deepEqual(f.posted[0].lines.map(l=>l.total),[3,1]);
});

test('switching days does not let a pending preview overwrite quantities still being edited',async()=>{
 const f=await mountForm();
 await f.edit();f.fill(0,'4');
 f.$('#loss-date').value=today;f.$('#loss-date').onchange();await tick();
 await f.$('#loss-resume').onclick();
 assert.equal(f.previews.length,1);
 assert.match(f.$('#loss-state-text').textContent,/2026-11-25.*表單/);
 assert.equal(readLossForm(f.sessionStorage,date).quantities.get(rows[0].id),'4');
 assert.equal(f.posted.length,0);
});
test('rechecking and returning a pending draft restores the original blank completion supplier',async()=>{
 const f=await mountForm({blankSupplier:true});
 const initial=f.previews[0].draft.completionSheets;
 assert.deepEqual(initial,['天明單方','科達單方']);
 f.choose('富田');await f.$('#loss-resume').onclick();
 await f.previews[1].revise({totals:[5],reason:''},{});
 await f.previews[2].back();
 await f.submit();
 assert.deepEqual(f.previews[3].draft.completionSheets,initial);
 assert.equal(f.previews[3].draft.lines[0].total,5);
});
