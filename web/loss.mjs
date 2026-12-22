import {categoryFilter,categoryStyles} from './category-scope.mjs';
import {stockFilterStyles,filterHeading,sign} from './stock-filters.mjs';
import {lossSlips,lossSheets,showLossSlips} from './loss-pending-list.mjs?v=lossRemove20261127';
import {priceCents} from './receipt-pricing.mjs?v=compact20261030';
import {readLossForm,writeLossForm} from './loss-form-drafts.mjs';
import {lossPage} from './loss-pagination.mjs';
import {lossReasons} from './loss-reasons.mjs';
import {lossReasonFields,reviseLossSlip,lossReviewReason} from './loss-review.mjs';
import {protectDraft} from './page-safety.mjs?v=lossForm20261128';
import {createLossResultCheck,showLossCheckResult} from './loss-result-check.mjs?v=lossRemove20261127';
import {alignOrderWord} from './order-word-axis.mjs';
import {isProcessing,beginProcessing} from './processing-screen.mjs';
import {createRefreshStatus} from './refresh-status.mjs';
import {lossCompletionMarkup,mountLossCompletion} from './loss-completion.mjs?v=dailylossread20261119';
import {lossLayout} from './loss-layout.mjs?v=lossCards20261128';
import {operationResult,lossResultForView} from './operation-result.mjs?v=lossRemove20261127';
import {verifiedLossCatalog,fillLossFormulaDisplays,lossCalculation,lossEntryIssue,lossEntryNotice,assertLossAvailable,createLossLoader,readLossWithTimeout} from './loss-readback.mjs?v=googlesync20261114';
import {isCatalogWrite,watchSupplierCatalog} from './catalog-events.mjs';
import {quantitySteppers} from './quantity-stepper.mjs?v=stepper20261029';
import {runDirect,directEnabled,directReview} from './direct-sync.mjs?v=release20261120r1';
import {sheetUrl} from './sheets-data.mjs?v=compact20261030';
import {sortSheetRows} from './sheets-sort.mjs?v=postedloss20261114';
import {today} from './store.mjs';
import {LOSS_ENDPOINT,LOSS_SHEET,lossPostedRows,lossDraft,lossCorrectionReason} from './loss-cloud.mjs?v=lossrevision20261120';
const RESULT_KEY='tcm-loss-result-v1',HIDDEN_RESULT='tcm-loss-hidden-result-v1';
export function mountLoss({esc,fmt,ask,message}){
 const $=s=>document.querySelector(s),cache=new Map(),drafts=new Map();let rowById=new Map(),completionBySheet=null,sources=[],selected=null,brand='',category='',loading=false,loadFailed=false,sort='code',direction='asc',page=1,pageSize=10,disposed=false,generation=0,date=today(),pending=null,reuseResultId='',editingSnapshot='';
 let formStorage;
 try{formStorage=window.sessionStorage;}catch{}
 const draftFor=day=>{
  if(!drafts.has(day)){
   try{drafts.set(day,readLossForm(formStorage,day));}
   catch{drafts.set(day,readLossForm(null,day));message('無法讀取此分頁暫存的耗損輸入，請重新核對。',true);}
  }
  return drafts.get(day);
 };
 let dayDraft=draftFor(date);
 function saveFormDraft(day=date){
  const draft=drafts.get(day);
  if(!draft)return;
  try{writeLossForm(formStorage,day,draft);}
  catch{message('此分頁暫存空間無法寫入，目前輸入仍保留在畫面中。',true);}
 }
 const catalogPrice=row=>row.unitPriceCents==null?'':String(row.unitPriceCents/100);
 const lossPriceFor=row=>dayDraft.prices.get(row.id)??catalogPrice(row);
 const priceHint=row=>row.pendingPrice?'計算中…':row.priceWarning?'待核對':'未填';
 function lossPriceError(value){
  try{priceCents(value);return '';}catch(e){return e.message;}
 }
 function showPriceError(input){
  const error=lossPriceError(input.value);
  input.setAttribute('aria-invalid',String(!!error));
  const hint=document.getElementById('loss-price-msg-'+input.dataset.id);
  if(hint){hint.textContent=error;hint.hidden=!error;}
 }
 const slips=lossSlips(localStorage,RESULT_KEY);
 const withSlipLock=callback=>navigator.locks.request('tcm-loss-slip-update',callback);
 let currentId,slipDialog,resultRead=null;
 const readResult=()=>slips.get(currentId);
 function clearSlipInputs(r){
  const d=drafts.get(r.draft.date);if(!d)return;
  for(const [id,row] of d.rows){
   const line=r.draft.lines.find(line=>line.sheet===row.name&&line.code===row.code&&line.name===row.drug);
   if(!line||!d.quantities.has(id)||Number(d.quantities.get(id))!==line.total)continue;
   d.quantities.delete(id);
   const snapshot=r.formPrices?.find(p=>p.sheet===row.name&&p.code===row.code&&p.name===row.drug);
   if(snapshot&&d.prices.get(id)===snapshot.value)d.prices.delete(id);
   if(!d.prices.has(id))d.rows.delete(id);
  }
  if(!d.quantities.size){d.reason='';d.reasonKind='';}
  saveFormDraft(r.draft.date);
 }
 async function removePendingSlip(record){
  if(disposed||!record||record.verified)return;
  const remove=()=>{
   if(disposed)return;
   if(JSON.stringify(slips.get(record.id))!==JSON.stringify(record)){
    showPending();
    $('#loss-remove-status').textContent='這筆耗損單已變更或移除，請查看最新清單。';
    return;
   }
   slips.remove(record.id);
   if(reuseResultId===record.id){
    clearSlipInputs(record);
    reuseResultId='';
    draw();
   }
   showPending();
   $('#loss-remove-status').textContent='已從本機待處理清單移除這筆耗損單。';
  };
  try{
   if(navigator.locks)await withSlipLock(remove);
   else remove();
  }catch(e){
   if(!disposed)$('#loss-remove-status').textContent='未能移除這筆耗損單：'+e.message;
  }
 }
 function openSlips(){
  const records=slips.list().filter(r=>!r.verified);if(disposed||!records.length||slipDialog?.open)return;
  slipDialog=showLossSlips({records,esc,remove:removePendingSlip,check:r=>{
   if(JSON.stringify(slips.get(r.id))!==JSON.stringify(r)){showPending();$('#loss-remove-status').textContent='這筆耗損單已變更，請查看最新清單。';return;}
   currentId=r.id;showPending();checkPending();
  }});
 }
 const reasonOptions=(selected='')=>lossReasons.map(([id,label])=>`<option value="${id}"${selected===id?' selected':''}>${esc(label)}</option>`).join('');
 const filterCategories=categoryFilter('loss',()=>choose());let active=[];
 $('#content').innerHTML=`${stockFilterStyles}${categoryStyles}<section class="panel loss-workbench" aria-labelledby="loss-heading">
  <div class="loss-panelhead">
   <h2 id="loss-heading"><img src="./web/assets/loss-ledger.png" width="38" height="28" alt="">每日耗損</h2>
   <a class="secondary" href="${LOSS_SHEET}" target="_blank" rel="noopener">開啟耗損表 ↗</a>
  </div>
  <h3 class="loss-subheading">登錄當日累計耗損</h3>
  <p id="loss-qty-help">請填當日累計整瓶數，填 0 表示歸零。確認時會一併完成目前及有填量的分類，包含搜尋未顯示的品項。未填且沒有紀錄的正常品項視為零耗損，已有累計保留原值。</p>
  <div class="loss-selectors">
   <div class="loss-selector">${filterHeading('廠商','loss-brand-label')}<div id="loss-brands" class="order-tabs stock-filter-tabs" role="group" aria-labelledby="loss-brand-label"></div></div>
   <div class="loss-selector">${filterHeading('類別','loss-category-label')}<div id="loss-categories" class="category-field" role="group" aria-labelledby="loss-category-label"></div></div>
  </div>
  <div class="loss-fields">
   <label>耗損日期<input id="loss-date" type="date" value="${date}" max="${date}"></label>
   <label>經手人<select id="loss-actor" data-staff data-staff-compact required disabled><option value="">正在讀取員工名冊…</option></select></label>
  </div>
  <div class="loss-tools"><input id="loss-search" type="search" aria-label="搜尋耗損品項" placeholder="搜尋藥品名稱或編號"><button class="secondary" type="button" id="loss-refresh">重新讀取工作表</button></div>
  <div id="loss-state"><span id="loss-state-text" role="status"></span><a id="loss-original" target="_blank" rel="noopener" hidden>查看原表 ↗</a></div>
  <div class="tablewrap loss-items"><table id="loss-table" aria-label="每日耗損品項"><thead><tr>
   <th scope="col"><button type="button" class="sort-heading" data-sort="code">藥品名稱／編號 ↕</button></th>
   <th scope="col"><button type="button" class="sort-heading" data-sort="bottles">未拆封庫存 ↕</button></th>
   <th scope="col"><button type="button" class="sort-heading" data-sort="posted" aria-label="依當日已入帳耗損排序">已入帳累計 ↕</button></th>
   <th scope="col">當日累計耗損</th><th scope="col">單價（元／瓶）</th><th scope="col">本次差額</th><th scope="col">登錄後瓶數</th>
  </tr></thead><tbody></tbody></table></div>
  <p class="loss-price-note" id="loss-price-help">單價供本次核對，原表價格仍以工作表為準。</p>
  <div class="panelhead loss-pagination" role="group" aria-label="耗損清單分頁"><label>每頁 <select id="loss-page-size" aria-label="每頁顯示筆數"><option value="10">10 筆</option><option value="20">20 筆</option><option value="30">30 筆</option></select></label><span id="loss-page-info" role="status" aria-live="polite"></span><div><button type="button" class="secondary" id="loss-prev">上一頁</button> <button type="button" class="secondary" id="loss-next">下一頁</button></div></div><div class="actions"><span id="loss-summary"></span><button id="loss-clear" type="button" class="secondary">清除本次輸入</button><button type="button" id="loss-submit-complete" class="secondary">預覽並完成正常品項登錄</button></div><p id="loss-entry-error" role="alert" class="error" hidden></p>${lossCompletionMarkup}<p id="loss-storage-warning" role="status" hidden></p><div id="loss-pending"></div><div id="loss-remove-status" role="status"></div><p class="muted">以 Google 雲端紀錄為準，送出後仍須在 Google 預覽並確認。相同累計不重扣；確認前若有人更新庫存，系統會要求重新預覽。</p><p class="muted">新增品項請先至「藥品建帳」完成 Google 同步，再重新讀取。耗損存入獨立每日明細，不新增或覆寫原表日期欄。</p></section>`;
 $('#content').insertAdjacentHTML('afterbegin',lossLayout);
 const stopWordAxis=alignOrderWord($('#loss-table'));
 const completion=mountLossCompletion($('#content'),{esc,context:()=>({date,sheet:selected?.name})});
 const fetchLoss=(date,fresh=false)=>readLossWithTimeout(async()=>{
  try{return await runDirect('readDailyLossGrid',{date},undefined,{fresh});}
  catch(e){if(!e.message.includes('不支援的操作'))throw e;return runDirect('readLossCatalog',{date},undefined,{fresh});}
 });
 let readLoss=createLossLoader(fetchLoss);
 // A different tab can finish a write while a catalog read is in flight.
 // Never enable inputs from a reply started before the last notification.
 let writeRevision=0,loadedRevision=0;
 const outdated=()=>loadedRevision!==writeRevision;
 const status=t=>{$('#loss-state-text').textContent=t;};
 const original=$('#loss-original');
 function entryError(text=''){
  const box=$('#loss-entry-error');
  box.textContent=text;
  box.hidden=!text;
  if(text)box.scrollIntoView?.({block:'nearest'});
 }
 $('#loss-actor').addEventListener?.('change',()=>entryError());
 function summary(){entryError();const count=dayDraft.quantities.size;$('#loss-clear').disabled=!count&&!dayDraft.prices.size&&!dayDraft.reason.trim()&&!dayDraft.reasonKind;$('#loss-summary').textContent=`已填 ${count} 項（含其他分頁）`;
 document.querySelectorAll('[data-delta]').forEach(cell=>{const r=rowById.get(cell.dataset.delta),result=outdated()?{delta:'—',after:'—'}:lossCalculation(dayDraft.quantities.get(r.id),r),after=$('[data-after="'+r.id+'"]');cell.textContent=result.delta;after.textContent=result.after;after.classList.toggle('loss-insufficient',!!(result.insufficient||result.overflow));});}

 function draw(){if(disposed)return;const selection=filterCategories(sources,brand);active=selection.active;({brand,category,source:selected}=selection);
 $('#loss-brands').innerHTML=selection.brands.map(b=>sign(b,brand,'brand',esc)).join('');
 const q=$('#loss-search').value.trim().toLowerCase(),list=sortSheetRows((active.flatMap(s=>cache.get(s.gid)||[])).filter(r=>`${r.drug} ${r.code}`.toLowerCase().includes(q)),sort,direction);
 const paged=lossPage(list,page,pageSize);page=paged.page;
 $('#loss-page-size').value=String(pageSize);
 $('#loss-page-info').textContent=paged.total?'第 '+page+'／'+paged.pages+' 頁 · 第 '+paged.start+'–'+paged.end+' 筆，共 '+paged.total+' 筆':'共 0 筆';
 $('#loss-prev').disabled=page<=1;$('#loss-next').disabled=page>=paged.pages;
 $('#loss-table tbody').innerHTML=paged.rows.map(r=>`<tr data-category="${esc(r.category)}">
  <td class="loss-product" data-label="藥品名稱／編號">
   <div class="loss-item-name"><b>${esc(r.drug)}</b><span class="loss-code">${esc(r.code)}</span></div>
   <small>${esc(r.brand)} · ${esc(r.category)}</small>${r.warning?`<small class="loss-warning">${esc(r.warning)}</small>`:''}
  </td>
  <td data-label="未拆封庫存" data-loss-stock="${esc(r.id)}">${outdated()?'待更新':stockText(r)}</td>
  <td data-label="已入帳累計">${outdated()?'待更新':r.posted===null?esc(r.postedError||'待核對'):fmt(r.posted)+' 瓶'}</td>
  <td class="loss-entry-cell" data-label="當日累計耗損"><input aria-describedby="loss-qty-help" class="loss-qty" data-id="${esc(r.id)}" aria-label="${esc(r.code)} ${esc(r.drug)} 當日累計" type="number" min="0" step="1" max="1000000" inputmode="numeric" value="${esc(dayDraft.quantities.get(r.id)??'')}" ${outdated()||lossEntryIssue(r)?'disabled placeholder="待核對"':'placeholder="不修改"'}></td>
  <td class="loss-price-cell" data-label="單價（元／瓶）"><input class="loss-price" data-id="${esc(r.id)}" aria-label="${esc(r.code)} ${esc(r.drug)} 單價（元／瓶）" aria-describedby="loss-price-help loss-price-msg-${esc(r.id)}" type="text" inputmode="decimal" maxlength="18" value="${esc(lossPriceFor(r))}" placeholder="${priceHint(r)}"><small class="loss-price-error" id="loss-price-msg-${esc(r.id)}" hidden></small></td>
  <td data-label="本次差額" data-delta="${esc(r.id)}"></td><td data-label="登錄後瓶數" data-after="${esc(r.id)}"></td>
 </tr>`).join('')||'<tr><td colspan="7">沒有符合的品項</td></tr>';
 document.querySelectorAll('[data-sort]').forEach(b=>{b.parentElement.setAttribute('aria-sort',b.dataset.sort===sort?(direction==='asc'?'ascending':'descending'):'none');b.lastChild.nodeValue=b.lastChild.nodeValue.replace(/[↕↑↓]$/,b.dataset.sort===sort?(direction==='asc'?'↑':'↓'):'↕');});document.querySelectorAll('.loss-qty').forEach(i=>i.oninput=()=>{
  const id=i.dataset.id;
  if(i.value===''){dayDraft.quantities.delete(id);if(!dayDraft.prices.has(id))dayDraft.rows.delete(id);}
  else{dayDraft.quantities.set(id,i.value);dayDraft.rows.set(id,rowById.get(id));}
  saveFormDraft();summary();
 });
 document.querySelectorAll('.loss-price').forEach(input=>{
  showPriceError(input);
  input.oninput=()=>{
   const id=input.dataset.id,row=rowById.get(id);
   if(!row)return;
   dayDraft.prices.set(id,input.value);
   dayDraft.rows.set(id,row);
   showPriceError(input);saveFormDraft();summary();
  };
 });
 summary();
 quantitySteppers($('#loss-table'),'.loss-qty',{base:input=>rowById.get(input.dataset.id)?.posted??0});
 $('#loss-table').querySelectorAll('.loss-qty').forEach(input=>{
  const group=input.parentElement,clear=group.querySelector('.quantity-clear');
  clear.insertAdjacentHTML('beforebegin','<span class="quantity-unit">瓶</span>');
  if(!input.disabled)return;
  group.querySelectorAll('.quantity-adjust').forEach(b=>b.disabled=true);
  // A saved input can become blocked after a fresh read. Let the user
  // remove that one quantity without dropping the rest of the draft.
  clear.disabled=input.value==='';
  clear.onclick=()=>{input.value='';input.oninput();clear.disabled=true;};
 });
 }
 const refreshStatus=createRefreshStatus($('#loss-refresh'));
 let catalogScreen;
 const closeCatalogScreen=()=>{catalogScreen?.close();catalogScreen=undefined;};
 function showCatalog(){
  original.hidden=!selected;
  if(selected){original.href=sheetUrl(selected);original.title='查看'+selected.name+'原表（在新分頁開啟）';}
  const list=active.flatMap(s=>cache.get(s.gid)||[]);
  status(`${category?brand+category:'尚無分類'} · ${list.length} 項 · ${date} · ${lossEntryNotice(list)} · 已填累計保留。確認入帳前不扣庫存。`);
  if(completionBySheet)completion.show(active.map(s=>completionBySheet[s.name]).filter(Boolean));
  else completion.refresh();
  showPending();
 }
 function stockText(row){
  return row.pendingFormula?'公式計算中…':row.bottles===null?'待核對':fmt(row.bottles)+' 瓶';
 }
 async function refreshFormulaDisplays(items,day,ticket){
  const pending=items.filter(r=>r.pendingFormula||r.pendingPrice);
  if(!pending.length)return;
  const prices=new Set(pending.filter(r=>r.pendingPrice).map(r=>r.id));
  let fresh=[];
  try{fresh=verifiedLossCatalog(await fetchLoss(day,true),day).rows;}
  catch{/* Unavailable cells remain locked and can be refreshed manually. */}
  if(disposed||generation!==ticket||day!==date||outdated())return;
  fillLossFormulaDisplays(pending,fresh);
  // Do not redraw the table or replace even a deliberately blank override.
  document.querySelectorAll('.loss-price').forEach(input=>{
   const id=input.dataset.id;
   if(!prices.has(id))return;
   const row=rowById.get(id);
   if(!row)return;
   input.placeholder=priceHint(row);
   if(!dayDraft.prices.has(id))input.value=catalogPrice(row);
  });
  document.querySelectorAll('[data-loss-stock]').forEach(cell=>{
   const row=rowById.get(cell.dataset.lossStock);
   if(row&&pending.includes(row))cell.textContent=stockText(row);
  });
 }
 async function load({showDialog=true,postWrite}={}){
  if(disposed)return;
  const ticket=++generation,requestedDate=date,revision=writeRevision;
  resultRead=null;
  if(pending?.verified)showPending();
  original.hidden=true;
  loading=true;loadFailed=false;refreshStatus.start();completion.show();
  $('#loss-submit-complete').disabled=true;
  const catalogMessage=outdated()?'其他分頁已送出交易，正在更新庫存與累計。已填的數量與單價會保留。':'正在讀取'+requestedDate+' 的品項與當日累計…';status(catalogMessage);
  try{
   if(showDialog&&!isProcessing())catalogScreen=beginProcessing({reading:true,catalogMessage,compact:true});
   const refresh=!outdated()&&postWrite&&await postWrite;
   if(refresh?.error)throw refresh.error;
   const data=verifiedLossCatalog(refresh?refresh.value:await (outdated()?fetchLoss(requestedDate,true):readLoss(requestedDate)),requestedDate),items=data.rows;
   if(disposed||ticket!==generation||revision!==writeRevision)return;
   const nextById=new Map(items.map(row=>[row.id,row]));
   for(const [id,old] of dayDraft.rows){
    const next=nextById.get(id);
    if(!next||next.code!==old.code||next.drug!==old.drug||next.name!==old.name)throw Error('品項位置變更，請先清除未送出的數量與單價，再重新讀取');
   }
   sources=data.sources;rowById=nextById;completionBySheet=data.completion;cache.clear();
   resultRead={date:requestedDate,completion:Object.values(completionBySheet||{}),
    loss:items.map(r=>({sheet:r.name,code:r.code,name:r.drug,posted:r.posted,error:r.postedError}))};
   for(const source of sources)cache.set(source.gid,items.filter(r=>r.name===source.name));
   loadedRevision=revision;
   draw();showCatalog();
   if(postWrite)void refreshFormulaDisplays(items,requestedDate,ticket);
  }catch(e){
   if(!disposed&&ticket===generation){loadFailed=true;status(e.message+'；未送出數量仍保留，請重新讀取工作表重試');}
  }finally{
   if(!disposed&&ticket===generation){
    closeCatalogScreen();loading=false;
    if(revision!==writeRevision)void load({showDialog:false});
    else{
     refreshStatus.finish(!loadFailed);
     $('#loss-submit-complete').disabled=outdated()||loadFailed||!rowById.size;
    }
   }
  }
 }
 const choose=()=>{page=1;$('#loss-search').value='';draw();if(!loading&&!loadFailed)showCatalog();};
 function selectDate(next){
  if(next===date)return;
  date=next;page=1;reuseResultId='';dayDraft=draftFor(date);cache.clear();rowById.clear();completionBySheet=null;draw();
 }
 $('#loss-brands').onclick=e=>{const b=e.target.closest('[data-brand]');if(b){brand=b.dataset.brand;choose();}};$('#loss-search').oninput=()=>{page=1;draw();};$('#loss-refresh').onclick=()=>{if(!loading)load({showDialog:true});};
 $('#loss-clear').onclick=()=>{dayDraft.quantities.clear();dayDraft.prices.clear();dayDraft.rows.clear();dayDraft.reason='';dayDraft.reasonKind='';saveFormDraft();draw();};
 $('#loss-date').onchange=()=>{
  const field=$('#loss-date'),next=field.value;
  if(!next||!field.validity.valid){field.value=date;message('請選擇有效的耗損日期',true);return;}
  if(next!==date){selectDate(next);load();}
 };
 document.querySelectorAll('[data-sort]').forEach(b=>b.onclick=()=>{direction=sort===b.dataset.sort&&direction==='asc'?'desc':'asc';sort=b.dataset.sort;page=1;draw();});
 $('#loss-page-size').onchange=e=>{pageSize=Number(e.target.value);page=1;draw();};
 const turnPage=step=>{page+=step;draw();$('#loss-table').scrollIntoView({block:'start',behavior:'auto'});};
 $('#loss-prev').onclick=()=>turnPage(-1);$('#loss-next').onclick=()=>turnPage(1);
 function submitLoss(complete){
 if(loading||loadFailed||outdated())return;
 const previewGeneration=generation;
 try{
  entryError();
  const lines=[];
  const editingSlip=reuseResultId?slips.get(reuseResultId):null;
  const editingSheets=editingSlip&&lossSheets(editingSlip.draft);
  if(reuseResultId&&!editingSlip)throw Error('原草稿已變更，請重新核對');
  for(const [id,value] of dayDraft.quantities){
   if(value==='')continue;
   const row=rowById.get(id);
   if(editingSheets&&row&&!editingSheets.includes(row.name))continue;
   if(row?.postedError)throw Error(row.drug+'：'+row.postedError);
   if(!row||row.warning?.includes('編號'))throw Error('請核對藥品編號');
   assertLossAvailable(value,row);
   const priceError=lossPriceError(dayDraft.prices.get(id));
   if(priceError)throw Error(row.drug+'（'+row.code+'）：'+priceError);
   lines.push({row,total:Number(value)});
  }
  const corrections=lines.filter(({row,total})=>total===0||row.posted!=null&&total<row.posted);
 const proceed=async(reason='')=>{try{
  const activeSheets=editingSlip
   ? (editingSlip.draft.completionSheets??(selected&&editingSheets.includes(selected.name)?[selected.name]:[]))
   : selected?[selected.name]:[];
  // A broad filter must never silently close untouched sheets.
  if(complete&&!activeSheets.length&&!lines.length)throw Error('請先選擇一個類別，再完成該類別的正常品項登錄。');
  const completionSheets=complete?[...new Set([...activeSheets,...lines.map(l=>l.row.name)])]:undefined;
  const draft=lossDraft(lines,{date,actor:$('#loss-actor').value,reason,completionSheets});
  const formPrices=lines.filter(({row})=>dayDraft.prices.has(row.id)).map(({row})=>({
   sheet:row.name,code:row.code,name:row.drug,value:dayDraft.prices.get(row.id)
  }));
  const editId=reuseResultId;
  const record=await withSlipLock(()=>{
   if(disposed)return;
   if(previewGeneration!==generation||outdated())throw Error('庫存或累計已更新，請重新預覽。');
   const prior=slips.list().find(r=>!r.verified&&r.id!==editId&&r.draft.date===draft.date&&lossSheets(r.draft).some(sheet=>lossSheets(draft).includes(sheet)));
   if(prior)throw Error('此日期與分類已有待處理耗損單，請開啟待處理清單。');
   const old=editId&&slips.get(editId);
   if(editId&&(!old||old.verified||old.phase!=='draft'||JSON.stringify(old)!==editingSnapshot))throw Error('原草稿已變更，請重新核對');
   const next={id:editId||'LOSS-'+crypto.randomUUID(),draft,verified:false,phase:'draft',...(formPrices.length?{formPrices}:{})};
   slips.save(next);return next;
  });
  if(disposed||!record)return;
  currentId=record.id;clearSlipInputs(record);reuseResultId='';draw();showPending();sendLoss(record);
 }catch(e){if(!disposed)entryError(e.message);}};
 if(!corrections.length){proceed();return;}
 const items=corrections.map(({row,total})=>'<li>'+esc(row.name)+' · '+esc(row.drug)+'（'+esc(row.code)+'）　'+esc(row.posted)+' → '+esc(total)+' 瓶</li>').join('');
 const options=reasonOptions(dayDraft.reasonKind);
 ask('<form id="loss-correction"><h3>每日耗損更正預覽</h3><p>'+esc(date)+' · 以下品項將調低當日累計或登錄為 0 瓶</p><ul>'+items+'</ul><label>更正原因（必選）<select id="loss-reason-kind" required><option value="">請選擇更正原因</option>'+options+'</select></label><label>補充說明（選「其他原因」時必填）<textarea id="loss-reason" maxlength="490" rows="2">'+esc(dayDraft.reason)+'</textarea></label></form>',()=>{
 const kind=$('#loss-reason-kind').value;
 const note=$('#loss-reason').value.trim();
 let reason;
 try{reason=lossReviewReason(kind,note);}catch(e){message(e.message,true);return;}
 dayDraft.reasonKind=kind;dayDraft.reason=note;
 saveFormDraft();summary();
 proceed(reason);
 },'繼續核對差額');
 const reasonKind=$('#loss-reason-kind'),reasonNote=$('#loss-reason');
 function updateReason(){
  reasonNote.required=reasonKind.value==='other';
  reasonNote.setCustomValidity(reasonNote.required&&!reasonNote.value.trim()?'請填寫其他原因的說明':'');
 }
 reasonKind.onchange=updateReason;
 reasonNote.oninput=updateReason;
 updateReason();
 }catch(e){entryError(e.message);}}
 $('#loss-submit-complete').onclick=()=>submitLoss(true);
 function restoreSlipInputs(record){
  const catalog=[...rowById.values()];
  const entries=record.draft.lines.map(line=>{
   const matches=catalog.filter(row=>row.name===line.sheet&&row.code===line.code&&row.drug===line.name);
   if(matches.length!==1)throw Error('品項已變更，請重新核對');
   return {row:matches[0],total:line.total};
  });
  // Restore the extra single category being completed even if it had no quantities.
  const scope=record.draft.completionSheets||[];
  const empty=scope.find(sheet=>!record.draft.lines.some(line=>line.sheet===sheet));
  const target=empty||(selected&&!scope.includes(selected.name)?scope[0]:null);
  if(target){
   const source=sources.find(s=>s.name===target);
   if(!source)throw Error('原登錄分類已變更，請重新核對。');
   brand=source.brand;filterCategories.restore(source.category);page=1;$('#loss-search').value='';
  }
  for(const {row,total} of entries){
   dayDraft.quantities.set(row.id,String(total));
   dayDraft.rows.set(row.id,row);
   const price=record.formPrices?.find(p=>p.sheet===row.name&&p.code===row.code&&p.name===row.drug);
   if(price&&!dayDraft.prices.has(row.id))dayDraft.prices.set(row.id,price.value);
  }
  $('#loss-actor').value=record.draft.actor;
  const {kind,note}=lossReasonFields(record.draft.reason);
  dayDraft.reasonKind=kind;dayDraft.reason=note;
  saveFormDraft();
 }
 async function returnLossPreview(record,edits){
  if(disposed)return;
  try{
   const sameDraft=()=>record.phase==='draft'&&!record.verified&&JSON.stringify(slips.get(record.id))===JSON.stringify(record);
   if(!sameDraft())throw Error('耗損單狀態已變更，請先查詢同步結果。');
   if(date!==record.draft.date){
    selectDate(record.draft.date);$('#loss-date').value=date;await load();
    if(disposed||loadFailed||date!==record.draft.date)return;
   }
   await withSlipLock(()=>{
    if(disposed)return;
    if(!sameDraft())throw Error('耗損單狀態已變更，請先查詢同步結果。');
    const restored=edits?{...record,draft:{...record.draft,reason:edits.reason,
     lines:record.draft.lines.map((l,i)=>({...l,total:edits.totals[i]}))}}:record;
    restoreSlipInputs(restored);
    slips.remove(record.id);
    reuseResultId='';
    currentId=undefined;
    draw();showPending();status('已返回表單，可繼續修改各廠牌的耗損數量。');
   });
  }catch(e){if(!disposed){showPending();status(e.message);}}
 }
 const checkPending=createLossResultCheck({withSlipLock,readRecord:readResult,writeRecord:record=>slips.save(record.verified?{...record,checkedAt:Date.now()}:record),readCloud:async draft=>{const data=await runDirect('readLossCatalog',{date:draft.date});if(draft.completionSheets)data.completion=await Promise.all(draft.completionSheets.map(sheet=>runDirect('readLossDay',{date:draft.date,sheet})));return data;},begin:draft=>beginProcessing({reading:true,lossCheck:draft}),blocked:isProcessing,disposed:()=>disposed,report:showLossCheckResult,changed:()=>{reuseResultId='';showPending();}});
 function showPending(){
  if(disposed)return;
  const records=slips.list(),unverified=records.filter(r=>!r.verified);
  pending=lossResultForView(records,currentId,selected?.name,resultRead);
  currentId=pending?.id;
  $('#loss-remove-status').textContent='';
  $('#loss-pending').innerHTML=operationResult(pending,'loss',localStorage.getItem(HIDDEN_RESULT));
  const count=unverified.length;
 const warning=$('#loss-storage-warning');
 warning.hidden=!slips.unreadable.size;
 warning.textContent=warning.hidden?'':'以下本機耗損單無法讀取，已保留原始資料：'+[...slips.unreadable].join('、');
 if(count){const b=document.createElement('button');b.textContent='查看待處理耗損單（'+count+' 筆）';b.onclick=openSlips;$('#loss-pending').prepend(b);}
 if($('#loss-edit'))$('#loss-edit').disabled=pending?.phase!=='draft';
 if($('#loss-hide'))$('#loss-hide').onclick=()=>{localStorage.setItem(HIDDEN_RESULT,pending.id);showPending();};
 if($('#loss-edit'))$('#loss-edit').onclick=()=>{
  if(isProcessing()||loading)return;
  const record=readResult(),original=JSON.stringify(record);
  if(!record||record.verified)return;
  ask("<h3>修改尚未確認累計</h3><p>載入後，表單會帶回上次未確認入帳的日期、品項、經手人和耗損數量，並保留其他品項的輸入。</p><p>請填當天總共耗損幾瓶。系統會用「修改後的當日累計 − 目前已入帳耗損」重算本次差額。例如已入帳 3 瓶，改填 5 瓶，確認入帳後會扣 2 瓶。</p><p>修改後請先預覽差額，按「確認入帳」才會更新庫存。</p>",async()=>{
   if(disposed||isProcessing()||loading)return;
   if(JSON.stringify(readResult())!==original){status('待登錄內容已變更，請重新核對');return;}
   selectDate(record.draft.date);$('#loss-date').value=date;await load();if(disposed||loadFailed||date!==record.draft.date)return;
   if(JSON.stringify(readResult())!==original){status('待登錄內容已變更，請重新核對');return;}
   try{restoreSlipInputs(record);reuseResultId=record.id;editingSnapshot=original;draw();status('已載入原日期與累計量；修改後重新預覽，確認前不扣庫存。');}catch(e){status(e.message);}
  },'載入並修改');
 };
 const displayed=pending;
 if($('#loss-cancel'))$('#loss-cancel').onclick=()=>removePendingSlip(displayed);
 if($('#loss-resume'))$('#loss-resume').onclick=()=>{
  if(reuseResultId&&reuseResultId===pending?.id){
   status('這筆耗損已載入表單，請按「預覽並完成正常品項登錄」核對修改後的數量。');
   return;
  }
  if(!pending)return;
  if(pending.phase==='draft'){
   const d=draftFor(pending.draft.date);
   const overlaps=[...d.rows].some(([id,row])=>d.quantities.has(id)&&pending.draft.lines.some(
    l=>l.sheet===row.name&&l.code===row.code&&l.name===row.drug));
   if(overlaps){
    status(pending.draft.date+' 的表單有同一藥品的未送出數量，請切回該日核對後再載入草稿。');
    return;
   }
  }
  return sendLoss(pending);
 };
 if($('#loss-check'))$('#loss-check').onclick=checkPending;
 }
 function markSent(record){
  const live=slips.get(record.id);
  if(!live||live.verified||live.phase!==record.phase||JSON.stringify(live.draft)!==JSON.stringify(record.draft))throw Error('耗損單已變更或移除，請重新核對');
  const sent={...live,phase:'submitted',attempt:crypto.randomUUID()};
  slips.save(sent);
  showPending();
  return sent.attempt;
 }
 function sendLoss(record,lossSort={}){const draft={...record.draft,reason:lossCorrectionReason(record.draft.reason)};
 if(!draft.reason&&(draft.lines.some(line=>line.total===0)||/^其他原因[：:\s]*$/.test(String(record.draft.reason).trim()))){
  status(record.phase==='draft'?'請先修改此耗損單並填妥更正原因，再重新預覽。':'請先讀回這筆耗損單的入帳結果，核對更正原因。');
  return;
 }
 const onReturn=record.phase==='draft'&&!record.verified?edits=>returnLossPreview(record,edits):undefined;
 const onLossRevision=onReturn&& (async(edits,sort)=>{
  try{
   const revised=await withSlipLock(()=>{
    if(disposed)return;
    const next=reviseLossSlip(record,slips.get(record.id),edits);
    slips.save(next);
    return next;
   });
   if(!revised||disposed)return;
   currentId=revised.id;showPending();
   return sendLoss(revised,sort);
  }catch(e){if(!disposed){showPending();status(e.message);}}
 });
 let attempt;
 const beforeCommit=()=>withSlipLock(()=>{attempt=markSent(record);});
 const onLossConflict=async()=>{
  // A prior uncertain submission, a changed slip or another tab's attempt
  // must never become editable on the strength of this attempt's rejection.
  const restored=await withSlipLock(()=>{
   const live=slips.get(record.id);
   if(!attempt||record.phase!=='draft'||live?.phase!=='submitted'||live.verified||
      live.attempt!==attempt||JSON.stringify(live.draft)!==JSON.stringify(record.draft))return false;
   slips.save(record);
   return true;
  });
  if(disposed)return false;
  showPending();
  if(date===draft.date){
   const fresh=fetchLoss(date,true).then(value=>({value}),error=>({error}));
   await load({postWrite:fresh});
  }
  return restored&&!disposed&&!loadFailed;
 };
 // Start only after the write returns. Never reuse a pre-write page read or
 // publish the refresh until the independent accounting check passes.
 let postWrite;
 const onReadback=()=>{
  if(!disposed&&date===draft.date)postWrite=fetchLoss(date,true).then(value=>({value}),error=>({error}));
 };
 if(directEnabled())return directReview({...draft,deferFormulaStock:true},ask,async result=>{
  if(result.readback)postWrite={value:result.readback.grid};
  const tracked=await withSlipLock(()=>{
   const live=slips.get(record.id);
   if(live?.phase!=='submitted'||JSON.stringify(live.draft)!==JSON.stringify(record.draft))return false;
   slips.save({...live,verified:true,phase:'posted',checkedAt:Date.now()});
   return true;
  });
  if(disposed)return;
  if(tracked&&reuseResultId===record.id){reuseResultId='';clearSlipInputs(record);}
  if(date===record.draft.date){
   dayDraft=draftFor(date);cache.clear();rowById.clear();
   $('#loss-table tbody').innerHTML='';
  }
  showPending();await load({postWrite:date===draft.date?postWrite:undefined});
 },text=>{if(!disposed)message(text);},{beforeCommit,onReadback,onLossConflict,refreshOwner:sync,onReturn,onLossRevision,lossSort,reviewIntro:()=>draft.reason?'<p>更正原因：'+esc(draft.reason)+'</p>':''});
 ask('<p>將重新開啟這筆耗損的 Google 核對頁，日期與累計量保持不變，確認前不扣庫存。</p>',async()=>{try{await beforeCommit();}catch(e){status(e.message);return;}const form=document.createElement('form');form.method='POST';form.action=LOSS_ENDPOINT;form.target='_blank';const input=document.createElement('input');input.type='hidden';input.name='payload';input.value=JSON.stringify(draft);form.append(input);document.body.append(form);form.submit();form.remove();message('已開啟 Google 核對頁，請於完成後查詢同步結果。');},'開啟 Google 核對頁',undefined,onReturn);
 }
 function syncSlips(event){
  if(isCatalogWrite(event)){
   writeRevision++;
   readLoss=createLossLoader(fetchLoss);
   resultRead=null;
   $('#loss-submit-complete').disabled=true;
   draw();
   if(!loading)void load({showDialog:false});
   return;
  }
  if(event.key!==null&&!slips.ownsKey(event.key))return;
  resultRead=null;
  slipDialog?.close();
  showPending();
 }
 window.addEventListener('storage',syncSlips);
 showPending();
 if(directEnabled()){const notes=$('#loss-submit-complete').parentElement.parentElement.querySelectorAll(':scope > p.muted');notes[0].textContent='在站內核對差額後按確認入帳。相同累計不重扣；雲端資料變更時需重新預覽。';notes[1].textContent='新增品項請先至藥品建帳；耗損存入獨立每日明細。「預覽並完成正常品項登錄」會包含所有已填量的分類。若本分類沒有耗損，請單選該分類再完成登錄。';}const stopCatalogWatch=watchSupplierCatalog(load);const sync=event=>{if(event.detail?.refreshed!==sync)load();};window.addEventListener('erp-synced',sync);load({showDialog:true}).finally(openSlips);return protectDraft(()=>{disposed=true;filterCategories.dispose();slipDialog?.close();closeCatalogScreen();stopWordAxis();completion.dispose();stopCatalogWatch();generation++;window.removeEventListener('erp-synced',sync);window.removeEventListener('storage',syncSlips);},()=>[...drafts.values()].some(d=>d.quantities.size>0||d.prices.size>0||d.reason.trim()!==''||!!d.reasonKind),'本頁有尚未完成的耗損輸入，確定離開每日耗損？');
}
