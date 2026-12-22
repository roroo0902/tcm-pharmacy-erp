import {formatStockDate} from './stock-date.mjs';
import {categoryFilter,categoryStyles} from './category-scope.mjs';
import {stockFilterStyles,filterHeading,sign} from './stock-filters.mjs';
import {orderLabel} from '../src/order-label.mjs';
import {preserveLegacyRegistration} from './registration-pending.mjs';
import {orderAddMarkup,bindOrderAdd} from './order-add.mjs';
import {chooseOrderFollowup,orderMergeTable} from './order-followup.mjs';
import {orderRpc,orderHistoryOutputLink} from './order-print.mjs';
import {lossOrderEntries} from './loss-order-fill.mjs?v=release20261120r1';
import {beginProcessing,isProcessing} from './processing-screen.mjs';
import {createRefreshStatus} from './refresh-status.mjs';
import {supplyLayout} from './supply-layout.mjs';
import {protectDraft} from './page-safety.mjs';
import {mergeUnpostedOrders} from './order-merge-draft.mjs';
import {recoverPendingTransaction,lookupPostedTransaction} from './pending-recovery.mjs';
import {selectOrderExport,exportOrder} from './order-export.mjs';
import {periodControls,mountPeriodControls} from './period-controls.mjs?v=googlesync20261114';
import {seedShortage,shortageLinks,clearShortage} from './shortage-handoff.mjs?v=release20261120r1';
import {watchSupplierCatalog,gridUpdates} from './catalog-events.mjs';
import {reconcileOrderInputs} from './order-refresh.mjs';
import {createSupplierLoader,loadOrderGridCatalog,parseSupplierCatalog} from './supplier-catalog.mjs?v=orderread20261119';
import {directReview,directLog} from './direct-sync.mjs?v=release20261120r1';
import {csvRows,sheetUrl} from './sheets-data.mjs';
import {cloudDraft} from '../src/cloud-transaction.mjs';
import {findPostedTransaction} from '../src/pending-transaction.mjs';
import {priceCents,money,pricingTotal} from './receipt-pricing.mjs';
import {orderKey,orderPrice,orderLines,sortOrderGrid} from './order-grid-data.mjs';
import {quantitySteppers} from './quantity-stepper.mjs';
import {today} from './store.mjs';
const KEY='tcm-cloud-pending-v1';
const HIDDEN_RESULT='tcm-order-hidden-result-v1';
const columns=[['code','藥品／編號'],['brandCategory','廠牌／類別'],['bottles','未拆封瓶數'],['periodLoss','期間耗損量'],['quantity','本次確認訂量'],['price','單價（元／瓶）'],['amount','訂貨小計（元）'],['updated','原表更新欄']];
import {mountArrivals} from './arrival-review.mjs';
import {arrivalCell} from './arrival-fields.mjs';
import {mountGridChecks} from './grid-checks.mjs';
export function mountOrderGrid({esc,fmt,ask}){
 const c=document.querySelector('#content'),$=s=>c.querySelector(s),quantities=new Map(),prices=new Map();let sources=[],rows=[],brand='',category='',sort='code',direction='asc',alive=true,busy=false,loadFailed=false;
 let manualLines=[],page=1,pageSize=10;
 let loadingScreen=null;let periodData=null,periodUI,periodReady=false;let shortageSeeded=false,recoveringPrevious=false;const readCatalog=createSupplierLoader(loadOrderGridCatalog);
 const status=t=>{if(alive)$('#order-grid-state').textContent=t;};
 preserveLegacyRegistration(localStorage)?.then(moved=>{if(moved&&alive)showPending();},e=>status(e.message));
 const filterCategories=categoryFilter('order',()=>selectSource());let active=[];
 c.innerHTML=`${stockFilterStyles}${categoryStyles}${supplyLayout}<style>#order-grid td.order-period-loss{white-space:normal;min-width:180px;max-width:300px;line-height:1.6}#order-grid td.order-period-loss details{font-size:13px;line-height:1.7}#order-grid td.order-period-loss summary{cursor:pointer;min-height:44px;padding:8px}#order-grid th,#order-grid td{vertical-align:middle;text-align:right;font-variant-numeric:tabular-nums}#order-grid th:first-child,#order-grid td:first-child,#order-grid th:nth-last-child(-n+2),#order-grid td:nth-last-child(-n+2){text-align:left}#order-grid .sort-heading{color:inherit;background:transparent;border:0;padding:0;font:inherit;white-space:nowrap}#order-grid input{text-align:right;min-width:0;max-width:120px}#order-grid .order-price{width:72px}#order-grid .receipt-quantity{min-width:174px}#order-grid .quantity-stepper{grid-template-columns:26px 64px 26px 16px;gap:6px;width:150px;margin-inline:auto}#order-grid .quantity-stepper input{width:64px;height:34px;min-height:34px;font-size:14px;font-weight:400;padding:4px}#order-grid .quantity-adjust{width:26px;min-width:26px;min-height:28px;height:28px;font-size:18px;border-radius:5px}#order-grid .quantity-clear{height:22px;min-height:22px;padding:0 4px;font-size:12px;justify-self:center}#order-grid th:nth-child(5),#order-grid td:nth-child(5){text-align:center}#order-grid td small{display:block;line-height:20px;font-size:11px}#order-grid .order-price{width:72px;height:34px;min-height:34px;padding:4px 6px;font-size:14px}#order-grid th .sort-heading{width:100%;text-align:inherit}
#order-grid th:not(:first-child),#order-grid td:not(:first-child){text-align:center}
#order-grid tbody td{vertical-align:top;padding-top:16px;padding-bottom:16px;line-height:34px}
#order-grid tbody td:first-child{line-height:17px}
#order-grid tbody td:first-child .muted{line-height:17px}
#order-grid .quantity-stepper{line-height:normal}
#order-grid .order-price-control{display:flex;align-items:center;justify-content:center;gap:6px;white-space:nowrap}
#order-grid .order-price-unit{flex:none}
#order-grid .order-price{box-sizing:border-box;min-width:72px;flex:0 0 72px;display:block;margin:0;text-align:center;appearance:textfield;-moz-appearance:textfield}
#order-grid .order-price::-webkit-inner-spin-button,#order-grid .order-price::-webkit-outer-spin-button{-webkit-appearance:none;margin:0}
#order-grid .quantity-clear{grid-column:2;justify-self:center;line-height:22px}
#order-grid .quantity-unit{font-size:13px;line-height:34px;text-align:center}
#content #order-grid th:first-child,#content #order-grid td:first-child{text-align:center;padding-left:60px;padding-right:60px}
#order-grid .order-brand-category{line-height:17px;white-space:nowrap}
@media(max-width:760px){
 #content #order-grid thead th:nth-child(4){display:block}
 #content #order-grid tbody td.order-brand-category{display:block!important;text-align:center!important}
 #content #order-grid tbody td.order-brand-category::before{display:block;text-align:center;margin:0 0 4px}
}
.og-list-tools{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px 16px}
#og-source{display:inline-flex;align-items:center;justify-content:center;margin-inline-start:auto;white-space:nowrap;text-decoration:none;position:relative;min-height:34px;padding:5px 6px}
@media(max-width:760px){#og-source{min-height:35px;padding-inline:4px}}
@media(pointer:coarse){#og-source::after{content:"";position:absolute;inset-inline:0;top:50%;height:max(100%,44px);transform:translateY(-50%)}}
#og-scroll{display:block;box-sizing:border-box;width:100%;height:24px;min-height:24px;margin:4px 0 0;padding:0;appearance:none;background:transparent;border:0;cursor:pointer;direction:ltr}
#og-scroll::-webkit-slider-runnable-track{height:14px;background:#e9ecdf;border-radius:8px}
#og-scroll::-webkit-slider-thumb{appearance:none;width:var(--og-thumb);height:14px;border:1px solid #50687a;border-radius:8px;background:#758b99;cursor:grab}
#og-scroll::-moz-range-track{height:14px;background:#e9ecdf;border-radius:8px}
#og-scroll::-moz-range-thumb{box-sizing:border-box;width:var(--og-thumb);height:14px;border:1px solid #50687a;border-radius:8px;background:#758b99;cursor:grab}
#og-scroll:focus-visible{outline:2px solid #254665;outline-offset:2px}
#og-scroll[hidden],#og-source[hidden]{display:none}
#og-page-options,#og-pagination{display:flex;align-items:center;justify-content:flex-end;flex-wrap:wrap;gap:8px 14px;margin:12px 0}
#og-page-options label{display:flex;align-items:center;gap:8px;margin:0}
#og-page-size{width:auto;margin:0}
#og-pagination[hidden]{display:none}
.order-planning-head{display:flex;flex-direction:column;align-items:flex-start;gap:12px}
.order-planning-head p{margin:8px 0 0}
.order-entry-intro{line-height:1.6;margin:10px 0 15px}
.order-filters{display:grid;grid-template-columns:minmax(0,1fr);align-items:center;gap:4px;border-top:1px solid #d3c2a0;padding:16px 0 8px}
.order-filters .cloud-selector-label{margin-bottom:0}
.order-filters .order-tabs{margin:0}
@media(max-width:600px){.order-filters{gap:12px}.order-filters .order-tabs{gap:8px}}
/* Match the receiving register while keeping the mobile item cards. */
#content #order-grid .aligned-drug {
 display:grid;
 grid-template-columns:40px minmax(0,1fr);
 align-items:center;
 gap:10px;
 padding:0;
 text-align:left;
}
@media(min-width:761px){
 #order-grid-form #order-grid th {
  background:#efdaa0;
  color:#213b54;
  border:1px solid #d7bf82;
  font-weight:700;
 }
 #order-grid-form #order-grid th .sort-heading {color:inherit;background:transparent}
 #order-grid-form #order-grid tbody td {border:1px solid #e0d0a5}
 #order-grid-form #order-grid tbody tr:nth-child(odd) {background:#fffef9}
 #order-grid-form #order-grid tbody tr:nth-child(even) {background:#fbf4df}
 #content #order-grid th:first-child {padding-inline:22px 16px;text-align:left}
 #content #order-grid tbody td:first-child:not([colspan]) {min-width:180px;padding-inline:16px}
 /* Include the bottle unit when centering the quantity control. */
 #content #order-grid .quantity-stepper {width:max-content!important}
 #content #order-grid .quantity-stepper .quantity-unit {position:static;grid-area:1 / 4}
}
</style>
<section class="panel order-planning-head">
 <div><h2 class="section-plaque"><img src="./web/assets/order-planning-map.webp" width="38" height="33" alt="">訂貨規劃</h2>
 <p>適用於平時補貨。依每日平均耗損與備貨天數（含運送及假期），扣除未拆封庫存，估算建議訂貨量。</p></div>
 <a class="secondary" role="button" href="#orderPlanning">試算建議訂貨量 →</a>
</section>
<section class="panel">
 <h2 class="section-plaque"><img src="./web/assets/order-entry-quill.webp" width="38" height="33" alt="">登錄本次訂貨</h2>
 <p class="order-entry-intro">留白不訂貨，可跨廠商填寫後整批確認。<br>確認量取代目前本周訂量；訂貨不增加庫存。</p>
 <div class="order-filters">
  ${filterHeading('廠商','order-brand-label')}<div id="order-brands" class="order-tabs stock-filter-tabs" role="group" aria-labelledby="order-brand-label"></div>
  ${filterHeading('類別','order-category-label')}<div id="order-categories" class="category-field" role="group" aria-labelledby="order-category-label"></div>
 </div>
<form id="order-grid-form"><div class="grid"><label>訂貨日期<input id="og-date" type="date" value="${today()}" max="${today()}" required></label><label>經手人<select id="og-actor" data-staff required disabled><option>正在讀取員工名冊…</option></select></label></div><div class="panelhead receive-tools"><input id="og-search" aria-label="搜尋訂貨品項" placeholder="搜尋藥品名稱或編號"><button type="button" class="secondary" id="og-refresh">同步工作表庫存與單價</button><button type="button" class="secondary" id="og-export" disabled>匯出目前篩選結果</button></div><p id="og-export-status" role="status"></p>${periodControls}<div class="actions"><button type="button" id="og-fill-loss" disabled>將期間耗損量帶入訂量</button></div><p id="og-fill-note" role="status">更新耗損統計後，按「將期間耗損量帶入訂量」，將目前廠商／類別各品項的有效耗損總量填入訂貨草稿。零耗損與待核對品項保留原輸入，搜尋條件不影響帶入範圍。</p><div class="og-list-tools"><label class="check-label"><input type="checkbox" id="og-only">只顯示本次已填品項（目前廠商／類別）</label><a id="og-source" class="button" target="_blank" rel="noopener" hidden>查看原表 ↗</a></div><p id="order-grid-state" role="status">正在讀取廠商與品項…</p><p id="og-changed" class="panel" role="status" hidden>其他分頁已送出異動，請核對最新庫存與單價。 <button class="secondary" type="button" id="og-keep">更新並保留輸入</button></p><p class="muted">點表頭切換升降冪；空白固定置底。只有月日的更新欄以訂貨日期年份排序。按「同步工作表庫存與單價」會以工作表最新單價取代所有本次手動單價，保留已填數量。單價帶入庫存表，可調整本次訂貨價格；不覆寫庫存表單價。</p><div id="og-page-options"><label>每頁顯示<select id="og-page-size"><option value="10">10 項</option><option value="20">20 項</option><option value="30">30 項</option></select></label><span id="og-page-range" role="status"></span></div><div id="og-viewport" class="tablewrap"><table id="order-grid"><thead><tr>${columns.map(([key,label])=>`<th>${key==='brandCategory'?'廠牌／類別':`<button type="button" class="sort-heading" data-og-sort="${key}">${label} ↕</button>${key==='code'?'<br><button type="button" class="sort-heading" data-og-sort="drug">藥名 ↕</button>':''}`}</th>`).join('')}<th>缺藥／缺藥率</th></tr></thead><tbody></tbody></table></div><input id="og-scroll" type="range" min="0" value="0" aria-label="左右捲動訂貨品項表" aria-controls="og-viewport" hidden><nav id="og-pagination" aria-label="藥品清單分頁" hidden><button type="button" class="secondary" id="og-prev">上一頁</button><span id="og-current-page" role="status"></span><button type="button" class="secondary" id="og-next">下一頁</button></nav>${orderAddMarkup}<div id="og-manual-list"></div><div class="actions"><span id="og-recovery-status" role="status"></span><strong id="og-summary" role="status"></strong><button type="button" class="secondary" id="og-clear">清除本次輸入</button><button id="og-submit" disabled>確認並預覽整批訂貨</button></div></form><div id="og-pending"></div><p class="muted">訂單單價與金額保存於 Google 訂貨紀錄；本周訂量同步至各廠商分頁。取消訂貨會還原上一筆有效確認量或原值。每批最多 100 項。</p></section>`;
 const arrivals=mountArrivals(c,$('#order-grid-state'),esc,{rows:()=>rows,editable:true});
 const checks=mountGridChecks(c,esc,{rows:()=>rows,busy:()=>busy,stale:()=>loadFailed,
  quantities,prices,key:orderKey,apply:catalog=>load(false,catalog,true),onError:()=>updates.changed()});
 function allLines(){return [...orderLines(rows,quantities,prices),...manualLines];}
 function addLine(line){if(busy||loadFailed)throw Error('請等待品項讀取完成');orderEdited();if(line.manual)manualLines.push(line);else{const k=orderKey({name:line.sheet,code:line.code,drug:line.name});quantities.set(k,String(line.quantity));prices.set(k,String(line.unitPriceCents/100));}draw();}
 function manualList(){const box=$('#og-manual-list');box.innerHTML=manualLines.length?'<h3>手動新增訂貨品項（未建檔）</h3>'+manualLines.map((l,i)=>`<div class="order-add"><strong>${esc(l.sheet+' '+l.name)}</strong><p>編號：${esc(l.code||'未填（選填）')} · 單價：${money(l.unitPriceCents)}</p><label>訂貨量（瓶）<input type="number" min="1" max="1000000" step="1" data-manual-qty="${i}" value="${l.quantity}"></label><button type="button" data-manual-remove="${i}">移除此品項</button></div>`).join(''):'';box.querySelectorAll('[data-manual-qty]').forEach(e=>e.oninput=()=>{orderEdited();manualLines[Number(e.dataset.manualQty)].quantity=Number(e.value);summary();});box.querySelectorAll('[data-manual-remove]').forEach(e=>e.onclick=()=>{orderEdited();manualLines.splice(Number(e.dataset.manualRemove),1);draw();});}
 bindOrderAdd(c,()=>rows,allLines,addLine);
 function applyPeriod(){const map=new Map((periodData?.rows||[]).map(r=>[JSON.stringify([r.sheet,r.code]),r]));for(const r of rows){const p=map.get(JSON.stringify([r.name,r.code]));r.periodLoss=p?.name===r.drug&&Number.isFinite(p.total)?p.total:null;r.periodInfo=p?.name===r.drug?p:null;} }
 $('#og-fill-loss').onclick=()=>{
  if(busy||loadFailed||!periodReady){ $('#og-fill-note').textContent='請先更新耗損統計並完成品項讀取，再帶入訂量。';return; }
  applyPeriod();const entries=active.flatMap(s=>lossOrderEntries(rows,brand,s.category)),overwrites=entries.filter(([k])=>quantities.has(k)).length;
  if(!entries.length){$('#og-fill-note').textContent='目前廠商／類別沒有可帶入的有效正數耗損量。';return;}
  const data=periodData,selected=brand+category,selectedBrand=brand,selectedCategory=category,selectedRows=rows;
  const apply=()=>{if(!alive||busy||loadFailed||periodData!==data||!periodReady||rows!==selectedRows||brand!==selectedBrand||category!==selectedCategory){if(alive)$('#og-fill-note').textContent='資料已變動，請重新帶入。';return;}orderEdited();for(const [k,q] of entries)quantities.set(k,q);draw();$('#og-fill-note').textContent=selected+'：已將 '+entries.length+' 項期間耗損帶入訂量。零耗損及待核對品項保留原輸入；尚未送出訂貨。';};
  if(overwrites)ask('<p>將 '+esc(selected)+' 的 '+entries.length+' 項耗損量帶入訂量，其中 '+overwrites+' 項會覆蓋已填訂量。其他品項保持原值。</p>',apply,'帶入期間耗損量');else apply();
 };
 function exportFilters(){return {brand,category,categories:active.map(s=>s.category),query:$('#og-search').value,only:$('#og-only').checked,sort,direction,date:$('#og-date').value};}
 $('#og-export').onclick=()=>{if(busy||loadFailed)return;try{const file=exportOrder(rows,quantities,prices,exportFilters()),url=URL.createObjectURL(new Blob([file.bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})),a=document.createElement('a');a.href=url;a.download=file.filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);$('#og-export-status').textContent='已產生 '+file.count+' 筆訂貨品項的 Excel；僅匯出，未送出訂貨。';}catch(e){$('#og-export-status').textContent=e.message;}};
 function draw(){if(!alive)return;manualList();
  applyPeriod();
  const heading=$('[data-og-sort="periodLoss"]');if(heading)heading.textContent=(periodData?.period.label||'期間耗損量')+' ↕';
  const selection=filterCategories(sources,brand);active=selection.active;({brand,category}=selection);const brands=selection.brands;
  const link=$('#og-source');
  link.hidden=!selection.source;
  if(selection.source)link.href=sheetUrl(selection.source);
  else link.removeAttribute('href');
  $('#order-brands').innerHTML=brands.map(b=>sign(b,brand,'brand',esc)).join('');

  const list=selectOrderExport(rows,quantities,prices,exportFilters());
  checks.update(list);
  const pageCount=Math.max(1,Math.ceil(list.length/pageSize));
  page=Math.min(page,pageCount);
  const start=(page-1)*pageSize;
  const end=Math.min(start+pageSize,list.length);
  $('#og-page-range').textContent=list.length?`顯示第 ${start+1}–${end} 項，共 ${list.length} 項`:'共 0 項';
  $('#og-current-page').textContent=`第 ${page} / ${pageCount} 頁`;
  $('#og-pagination').hidden=pageCount===1;
  $('#og-prev').disabled=page===1;
  $('#og-next').disabled=page===pageCount;
  $('#order-grid tbody').innerHTML=list.slice(start,end).map(r=>{const key=esc(orderKey(r));return `<tr data-category="${esc(r.category)}"><td><span class="aligned-drug"><span class="aligned-drug-icon" aria-hidden="true"></span><span class="aligned-drug-text"><b>${esc(r.drug)}</b><div class="muted">${esc(r.code||'缺編號')}</div>${checks.badge(r)}</span></span></td><td class="order-brand-category"><span>${esc(r.brand)}</span><div class="muted">${esc(r.category)}</div></td><td>${r.bottles===null?'待核對':fmt(r.bottles)+' 瓶'}</td><td class="order-period-loss" data-period-key="${key}">${r.periodLoss===null?'待核對':fmt(r.periodLoss)+' 瓶'}</td><td class="receipt-quantity"><input class="og-qty" type="number" min="1" max="1000000" step="1" inputmode="numeric" data-key="${key}" aria-label="${esc(r.code+' '+r.drug)} 本次確認訂量" value="${esc(quantities.get(orderKey(r))??'')}" placeholder="未訂貨"></td><td><span class="order-price-control"><input class="order-price" type="number" min="0" max="1000000" step="0.01" inputmode="decimal" data-price="${key}" aria-label="${esc(r.code+' '+r.drug)} 單價" value="${esc(orderPrice(r,prices))}" placeholder="未提供"><span class="order-price-unit">元</span></span>${r.priceWarning&&!prices.has(orderKey(r))?'<small class="pill warn">單價格式待核對</small>':''}</td><td data-amount="${key}">—</td><td>${esc(formatStockDate(r.updated)||'—')}</td><td data-arrival-cell="${esc(r.id)}">${arrivalCell(r,esc)}</td></tr>`;}).join('')||'<tr><td colspan="9">沒有符合的品項</td></tr>';
  c.querySelectorAll('[data-og-sort]').forEach(b=>{const active=b.dataset.ogSort===sort;b.textContent=b.textContent.replace(/[↑↓↕]$/,active?(direction==='asc'?'↑':'↓'):'↕');});
  c.querySelectorAll('.og-qty').forEach(e=>e.oninput=()=>{orderEdited();if(e.value==='')quantities.delete(e.dataset.key);else quantities.set(e.dataset.key,e.value);summary();});c.querySelectorAll('[data-price]').forEach(e=>e.oninput=()=>{orderEdited();prices.set(e.dataset.price,e.value);summary();});c.querySelectorAll('#order-grid tbody tr').forEach(tr=>[...tr.children].forEach((td,i)=>td.dataset.label=[...columns.map(x=>x[0]==='periodLoss'?(periodData?.period.label||x[1]):x[1]),'缺藥／缺藥率'][i]||''));quantitySteppers(c,'.og-qty');c.querySelectorAll('.og-qty').forEach(input=>input.parentElement.querySelector('.quantity-clear').insertAdjacentHTML('beforebegin','<span class="quantity-unit">瓶</span>'));summary();
 }
 function updateFillButton(){ $('#og-fill-loss').disabled=busy||loadFailed||!periodReady; }
 function summary(){if(!alive)return;updateFillButton();$('#og-export').disabled=busy||loadFailed||!selectOrderExport(rows,quantities,prices,exportFilters()).length;let total=manualLines.reduce((n,l)=>n+l.quantity,0),lines=[...manualLines],invalid=manualLines.some(l=>!Number.isInteger(l.quantity)||l.quantity<1||l.quantity>1000000)?'請核對新增品項訂貨量':'';for(const [key,value] of quantities){const r=rows.find(r=>orderKey(r)===key),q=Number(value);if(!r||rows.filter(x=>orderKey(x)===key).length!==1||r.warning?.includes('編號')||!Number.isInteger(q)||q<1||q>1000000){invalid='請核對品項與數量';continue;}total+=q;try{if(r.priceWarning&&!prices.has(key))throw Error();lines.push({quantity:q,unitPriceCents:priceCents(orderPrice(r,prices))});}catch{invalid='請核對單價';}}let cost;try{cost=pricingTotal(lines);}catch{invalid='金額超出範圍';}$('#og-summary').textContent=`已填 ${quantities.size+manualLines.length} 項（含其他分頁） · ${fmt(total)} 瓶 · ${invalid||((cost.missing?'已填單價小計：':'訂貨合計：')+money(cost.cents)+(cost.missing?'（'+cost.missing+' 項未提供單價）':''))}`;
 c.querySelectorAll('[data-amount]').forEach(e=>{const r=rows.find(r=>orderKey(r)===e.dataset.amount),q=quantities.get(e.dataset.amount);e.textContent='—';if(!q||!r)return;try{const p=priceCents(orderPrice(r,prices));e.textContent=p===undefined?'未提供':Number.isInteger(Number(q))&&Number(q)>0?money(p*Number(q)):'數量無效';}catch{e.textContent='單價待核對';}});$('#og-submit').disabled=busy||loadFailed||!(quantities.size+manualLines.length)||!!invalid;
 }
 const refreshStatus=createRefreshStatus($('#og-refresh'));
 const keepInputs=()=>{if(alive&&!busy&&!recoveringPrevious&&!isProcessing())return load();};
 const updates=gridUpdates($('#og-changed'),keepInputs,()=>!activeOrderPreview&&!quantities.size&&!prices.size&&!manualLines.length&&
  !document.querySelector('dialog[open]')&&!document.activeElement?.matches('input,textarea'));
 $('#og-keep').onclick=keepInputs;
 async function load(syncPrices=false,catalog,checking=false){if(busy){status('正在讀取 '+brand+category+'…');return;}
  const readComplete=!catalog&&updates.startRead();
  if(updates.pending&&!catalog)periodUI?.refresh();
  busy=true;loadFailed=false;checks.refresh();refreshStatus.start();summary();status('正在讀取 '+(brand+category||'廠商與品項')+'…');try{if(!checking&&!isProcessing())loadingScreen=beginProcessing({reading:true,compact:true,catalogMessage:'正在向 Google 讀取'+(brand+category||'廠商與品項')+'的最新庫存與單價…'});const data=catalog?parseSupplierCatalog(catalog):await readCatalog();if(!alive)return;reconcileOrderInputs(rows,data.rows,quantities,prices);sources=data.sources;rows=arrivals.apply(data.rows);if(!shortageSeeded){seedShortage('order',rows,quantities,orderKey);shortageSeeded=true;}if(syncPrices===true)prices.clear();draw();if(readComplete)readComplete();const selected=rows.filter(r=>active.some(s=>s.name===r.name));status(brand+category+'已更新，共 '+selected.length+' 項；'+new Date().toLocaleTimeString('zh-TW',{timeZone:'Asia/Taipei'})+'。數量已保留，庫存與金額已更新。');}catch(e){loadFailed=true;status('讀取失敗：'+e.message+'；已填內容仍保留，請按重新讀取工作表重試。');}finally{loadingScreen?.close();loadingScreen=null;busy=false;if(alive){refreshStatus.finish(!loadFailed);summary();checks.refresh();}}}
 function resetPage(){page=1;draw();}
 function turnPage(offset){
  page+=offset;
  draw();
  $('#og-page-options').scrollIntoView({block:'start'});
 }
 $('#og-prev').onclick=()=>turnPage(-1);
 $('#og-next').onclick=()=>turnPage(1);
 $('#og-page-size').onchange=e=>{pageSize=Number(e.target.value);resetPage();};
 function selectSource(){ $('#og-search').value='';$('#og-only').checked=false;resetPage();if(!busy&&!loadFailed)status(brand+category+'共 '+rows.filter(r=>active.some(s=>s.name===r.name)).length+' 項，已保留訂量。');}
 const recoveryStatus=(text,{untilEdit=false}={})=>{
  if(!alive)return;
  resetOrderNotice=untilEdit;
  $('#og-recovery-status').textContent=text;
 };
 let resetOrderNotice=false;
 function orderEdited(){
  if(resetOrderNotice)recoveryStatus('');
 }
 const pendingChanged='待核對的交易已變更，已保留目前待核對紀錄。';
 const postedOwnershipLost='此筆已同步；另一筆待核對紀錄及本頁輸入已保留。請先核對，勿重複送出。';
 const postedFormInputs=new Set();
 const submittedFormInputs=new Map();
 let activeOrderPreview=null;
 const orderFormFingerprint=()=>JSON.stringify([$('#og-date').value,$('#og-actor').value,allLines().map(l=>JSON.stringify(l)).sort()]);
 function openOrderPreview(saved){
  const preview={
   assertOpen(){
    if(!alive||activeOrderPreview!==preview||localStorage.getItem(KEY)!==saved)throw Error('訂單狀態已變更，請重新預覽。');
   },
   onReturn(){
    if(!alive||activeOrderPreview!==preview)return;
    activeOrderPreview=null;
    if(localStorage.getItem(KEY)===saved)recoveryStatus('已返回訂貨表單，日期、經手人、各廠牌數量與單價已保留。',{untilEdit:true});
    else recoveryStatus(pendingChanged);
    $('#og-submit')?.focus?.({preventScroll:true});
   }
  };
  activeOrderPreview=preview;
  return preview;
 }
 const savePendingIfCurrent=(expected,record)=>{
  if(localStorage.getItem(KEY)!==expected)return false;
  localStorage.setItem(KEY,JSON.stringify(record));
  return true;
 };
 function completeOwnOrder(draft,submitted,input,time){
  if(submitted==null||!savePendingIfCurrent(submitted,{...draft,verified:true,orderTime:time})){
   postedFormInputs.add(input);
   return false;
  }
  submittedFormInputs.delete(input);
  clearShortage('order');quantities.clear();prices.clear();manualLines=[];
  return true;
 }
 let resumedChoice=null;
 async function recoverPrevious(action,continueOrder=false,selection=null){
  if(recoveringPrevious||isProcessing())return;
  recoveringPrevious=true;
  const button=$('#og-recover-previous');
  button.disabled=true;
  button.textContent='處理上一筆'+action;
  let resumeRaw=null,caution='';
  const report=text=>recoveryStatus([text,caution].filter(Boolean).join('；'));
  const resume=()=>{if(alive){
   if(resumeRaw===null||resumeRaw!==localStorage.getItem(KEY)){showPending();recoveryStatus(pendingChanged);return;}
   resumedChoice=selection;$('#order-grid-form').requestSubmit();
  }};
  let autoResume=false;
  const completed=action==='進貨'?'上一筆進貨已入帳':'上一筆訂貨已同步';
  try{
   const outcome=await recoverPendingTransaction({
    action,ask,status:report,
    isActive:()=>alive,onChange:showPending,receiptRows:()=>rows,returnLabel:'返回訂貨',completionLabel:continueOrder?'繼續預覽本次訂貨':undefined,onContinue:continueOrder?resume:undefined,
    onResolved:async({alreadyPosted,posted})=>{
     const raw=localStorage.getItem(KEY);
     let matches=false;
     try{
      const shown=JSON.parse(raw||'null');
      matches=shown?.verified===true&&shown.id===posted.id&&JSON.stringify(cloudDraft(shown))===JSON.stringify(cloudDraft(posted));
     }catch{}
     showPending();
     if(!matches){caution=postedOwnershipLost;report('');return;}
     const recovered=[...submittedFormInputs].find(([,value])=>value===JSON.stringify(cloudDraft(posted)));
     if(recovered){
      const [input]=recovered;
      submittedFormInputs.delete(input);
      let unchanged=false;
      try{unchanged=input===orderFormFingerprint();}catch{}
      if(unchanged){clearShortage('order');quantities.clear();prices.clear();manualLines=[];draw();}
      else postedFormInputs.add(input);
      report(completed+'，已讀回原交易。'+(unchanged?'':'目前表單的修改已保留。'));
      return;
     }
     resumeRaw=raw;
     if(alreadyPosted&&continueOrder){autoResume=true;return;}
     if(alreadyPosted){
      recoveryStatus(completed+'。');
      ask('<h3>'+completed+'</h3><p>已填的訂貨數量和單價已保留。上一筆不會重複入帳。</p>',continueOrder?resume:()=>{},continueOrder?'繼續預覽本次訂貨':'返回訂貨',continueOrder?'返回訂貨':null);
     }else await load();
    }
   });
   if(alive&&outcome==='retry')button.textContent='再查一次';
  }catch(e){
   recoveryStatus(e.message);
  }finally{
   recoveringPrevious=false;
   if(autoResume)resume();
   if(alive&&$('#og-recover-previous'))$('#og-recover-previous').disabled=false;
  }
 }
 const checkedOrderTimes=new Set();
 function showPending(){const expected=localStorage.getItem(KEY);let p;try{p=JSON.parse(expected||'null');}catch{}
  if(p&&!p.verified&&['進貨','訂貨'].includes(p.action)){
   const count=Array.isArray(p.lines)?p.lines.length:0;
   $('#og-pending').innerHTML=`<h3>${esc(p.date)} 有一筆${esc(p.action)}待確認，共 ${count} 項</h3><p>直接按「確認並預覽整批訂貨」，會先核對上一筆，再接續本次訂貨；已填數量與單價會保留。</p><button type="button" id="og-recover-previous">處理上一筆${esc(p.action)}</button>`;
   $('#og-recover-previous').onclick=()=>{
    if(localStorage.getItem(KEY)!==expected){showPending();recoveryStatus(pendingChanged);return;}
    return p.mergeOriginal?reviewPendingMerge(p,expected).catch(e=>status(e.message)):recoverPrevious(p.action);
   };
   return;
  }
  if(p?.verified&&p.id===localStorage.getItem(HIDDEN_RESULT)){
   $('#og-pending').innerHTML='';return;
  }
  const hideButton='<button type="button" id="og-hide" class="secondary">隱藏此提示</button>';
  const checkButton='<button type="button" id="og-check" class="secondary">重新確認同步結果</button>';
  const relevant=p&&['訂貨','取消訂貨'].includes(p.action);if(p?.verified&&!relevant)p=null;
  if(relevant&&p.verified&&!p.orderTime&&!checkedOrderTimes.has(p.id)){
   checkedOrderTimes.add(p.id);
   Promise.resolve().then(()=>lookupPostedTransaction(cloudDraft(p))).then(event=>{
    if(alive&&event?.time&&savePendingIfCurrent(expected,{...p,orderTime:event.time}))showPending();
   }).catch(()=>{ /* Keep the saved result visible when its timestamp cannot be recovered. */ });
  }
  $('#og-pending').innerHTML=p?`<h3>${p.verified?'最近訂貨結果':'有一筆操作需要確認'}</h3><p>${esc(p.verified?(p.action==='取消訂貨'?'訂貨已取消，本周訂量已還原。':'訂貨量已同步至工作表。列印、下載、寄送 PDF 或取消訂單，請至「交易紀錄」展開明細。'):(relevant?'上次訂貨尚未確認完成，請先查詢結果，避免重複訂貨。':'其他頁面的操作尚未確認完成，請先查詢結果或前往交易紀錄處理。'))}</p><p class="muted">${esc([p.date,p.actor,Array.isArray(p.lines)?p.lines.length+' 個品項':''].filter(Boolean).join(' · '))}</p><details><summary>查看交易明細</summary><p>${esc(p.action+' · '+(relevant?orderLabel(p.orderTime):p.id))}</p></details>${p.verified?hideButton:checkButton}`:'';
  if(!p)return;
  if(p.verified){
   $('#og-hide').onclick=()=>{localStorage.setItem(HIDDEN_RESULT,p.id);showPending();};
   return;
  }
  $('#og-check').onclick=async()=>{
  if(localStorage.getItem(KEY)!==expected){showPending();status(pendingChanged);return;}
  try{
   const found=findPostedTransaction(csvRows(await (await directLog(['訂貨','取消訂貨'].includes(p.action)?'orders':'inventory')).text()).slice(1),cloudDraft(p));
   if(!alive)return;
   if(localStorage.getItem(KEY)!==expected){showPending();status(pendingChanged);return;}
   if(!found)throw Error('未找到交易；請沿用同一編號核對');
   const event=JSON.parse(found[1]),verified=event.draft;
   if(!savePendingIfCurrent(expected,{...verified,verified:true,orderTime:event.time||found[8]})){showPending();status(pendingChanged);return;}
   showPending();await load();status('已確認工作表中的操作結果。');
  }catch(e){status(e.message);}
 };}
 function showPreviousOrder(orderId){
  ask('<p>本筆輸入已保留。可在新分頁的交易紀錄處理上一筆訂單。</p>'+orderHistoryOutputLink(orderId,[]),()=>{},'返回訂貨');
 }
 function currentDraft(id){
  return cloudDraft({kind:'tcm-cloud',version:2,currency:'TWD',id,action:'訂貨',date:$('#og-date').value,actor:$('#og-actor').value,note:'',lines:allLines(),shortageLinks:shortageLinks('order',orderLines(rows,quantities,prices))});
 }
 function reviewCombined(draft,saved,original,inputLines,ownsInput=true){
  const preview=openOrderPreview(saved);
  const input=orderFormFingerprint();let submitted,owned=false,caution='';
  return directReview(draft,ask,async({time,catalog}={})=>{
   owned=ownsInput?completeOwnOrder(draft,submitted,input,time):savePendingIfCurrent(submitted,{...draft,verified:true,orderTime:time});
   if(!owned)caution=postedOwnershipLost;
   if(alive){showPending();if(owned)await load(false,catalog);}
  },text=>status([text,caution].filter(Boolean).join('；')),{
   refreshView:'order',afterCommit:summary,onReturn:preview.onReturn,
   reviewIntro:()=>'<h3>確認合併訂貨單</h3><p>以下為兩筆合併後的品項與數量。確認後一次同步；合併訂單可從「交易紀錄」輸出。</p>',
   reviewLabel:'確認合併訂貨並同步',
   beforeCommit:()=>{
    preview.assertOpen();
    if(input!==orderFormFingerprint())throw Error('訂貨內容已變更，請重新預覽。');
    submitted=JSON.stringify({...draft,mergeOriginal:original,mergeInputLines:inputLines});
    localStorage.setItem(KEY,submitted);
    activeOrderPreview=null;
    if(ownsInput)submittedFormInputs.set(input,JSON.stringify(draft));
    if(alive)showPending();
   }
  });
 }
 async function reviewPendingMerge(prior,saved){
  if(busy||recoveringPrevious||isProcessing())return;
  busy=true;summary();
  try{
   const event=await lookupPostedTransaction(cloudDraft(prior));
   if(!alive)return;
   if(saved!==localStorage.getItem(KEY))throw Error('訂單狀態已變更，請重新核對。');
   const currentLines=JSON.stringify(allLines());
   const ownsInput=!prior.mergeOriginal||(prior.mergeInputLines===currentLines&&prior.date===$('#og-date').value&&prior.actor===$('#og-actor').value);
   if(event){
    const posted=cloudDraft(event.draft);
    localStorage.setItem(KEY,JSON.stringify({...posted,verified:true,orderTime:event.time}));
    showPending();
    if(prior.mergeOriginal&&JSON.stringify(posted)===JSON.stringify(cloudDraft(prior))){
     // A lost response must not add the same input to the already-posted batch.
     if(ownsInput){submittedFormInputs.delete(orderFormFingerprint());clearShortage('order');quantities.clear();prices.clear();manualLines=[];draw();}
     status('已讀回合併訂單。後續輸出請至「交易紀錄」展開明細。');
     return;
    }
    resumedChoice={id:prior.id,mode:'merge'};
   }else{
    busy=false;summary();
    const original=prior.mergeOriginal||cloudDraft(prior);
    const combined=prior.mergeOriginal?cloudDraft(prior):mergeUnpostedOrders(original,currentDraft(prior.id));
    await reviewCombined(combined,saved,original,prior.mergeInputLines??currentLines,ownsInput);
    return;
   }
  }finally{busy=false;summary();}
  if(alive)$('#order-grid-form').requestSubmit();
 }
 function send(d,outputMergeIds=null,reviewIntro){
  const saved=localStorage.getItem(KEY);let input=orderFormFingerprint(),submitted,owned=false,caution='';
  const preview=openOrderPreview(saved);
  return directReview(d,(...args)=>{if(!submitted)recoveryStatus('');return ask(...args);},async({time,catalog}={})=>{
   owned=completeOwnOrder(d,submitted,input,time);
   if(!owned)caution=postedOwnershipLost;
   if(alive){showPending();if(owned)await load(false,catalog);}
  },text=>recoveryStatus([text,caution].filter(Boolean).join('；')),{
   refreshView:'order',afterCommit:summary,
   onCloudConflict:async release=>{
    const released=await release(submitted,saved);
    if(released&&submittedFormInputs.get(input)===submitted)submittedFormInputs.delete(input);
    if(!alive)return;
    showPending();
    if(!released)return;
    await load();
    return loadFailed?'已保留輸入，請重新讀取工作表後再預覽。':'已更新庫存，訂量、手動單價及經手人已保留。請重新預覽。';
   },
   historyMergeIds:()=>alive&&owned&&outputMergeIds?.length?outputMergeIds:null,reviewIntro,onReturn:preview.onReturn,returnLabel:'返回訂貨',reviewLabel:reviewIntro?'確認本筆訂貨並同步':'確認訂貨並同步 Google Sheet',
   onDiscard:()=>ask('<h3>確定取消這次訂單？</h3><p>確認後會清除本次填寫的訂貨品項、數量與單價。</p>',()=>{
    if(!alive||submitted||activeOrderPreview!==preview)return;
    if(localStorage.getItem(KEY)!==saved){recoveryStatus(pendingChanged);return;}
    if(input!==orderFormFingerprint()){recoveryStatus('訂貨內容已變更，請重新預覽。');return;}
    activeOrderPreview=null;
    clearShortage('order');
    quantities.clear();prices.clear();manualLines=[];
    draw();recoveryStatus('已取消這次訂單。',{untilEdit:true});
   },'確認取消這次訂單','返回修改',preview.onReturn),
   orderRows:()=>rows,
   onOrderAdd:line=>{
    preview.assertOpen();
    if(input!==orderFormFingerprint())throw Error('訂貨內容已變更，請重新預覽。');
    addLine(line);
   },
   onOrderDraft:next=>{preview.assertOpen();d=cloudDraft(next);input=orderFormFingerprint();},
   onOrderRevision:next=>{
    preview.assertOpen();
    if(input!==orderFormFingerprint())throw Error('訂貨內容已變更，請重新預覽。');
    const revised=cloudDraft(next);
    // Keep the same draft and item order. The sorted table is never a row index into the grid.
    const key=l=>orderKey({name:l.sheet,code:l.code,drug:l.name});
    if(revised.id!==d.id||revised.lines.length!==d.lines.length||revised.lines.some((l,i)=>{
     const old=d.lines[i];
     return key(l)!==key(old)||l.unitPriceCents!==old.unitPriceCents||l.manual!==old.manual;
    }))throw Error('訂貨品項或單價不一致，請重新預覽。');
    const byItem=new Map(revised.lines.map(l=>[key(l),l.quantity]));
    const manual=manualLines.map(l=>({...l,quantity:byItem.get(key(l))}));
    if(manual.some(l=>!l.quantity)||[...quantities.keys()].some(k=>!byItem.has(k)))throw Error('訂貨品項已變更，請重新預覽。');
    for(const k of quantities.keys())quantities.set(k,String(byItem.get(k)));
    manualLines=manual;
    d=revised;input=orderFormFingerprint();
    draw();
   },
   beforeCommit:reviewed=>{
    preview.assertOpen();
    if(input!==orderFormFingerprint()||(reviewed&&JSON.stringify(cloudDraft(reviewed))!==JSON.stringify(d)))throw Error('訂貨內容已變更，請重新預覽。');
    submitted=JSON.stringify(d);localStorage.setItem(KEY,submitted);
    activeOrderPreview=null;
    submittedFormInputs.set(input,JSON.stringify(d));
    showPending();
   }
  });
 }
 $('#order-brands').onclick=e=>{const b=e.target.closest('[data-brand]');if(b){brand=b.dataset.brand;selectSource();}};$('#og-search').oninput=resetPage;$('#og-only').onchange=resetPage;$('#og-date').onchange=draw;$('#og-refresh').onclick=()=>{if(!busy)load(true);};$('#og-clear').onclick=()=>{orderEdited();quantities.clear();prices.clear();manualLines=[];draw();};c.querySelectorAll('[data-og-sort]').forEach(b=>b.onclick=()=>{const key=b.dataset.ogSort;direction=sort===key&&direction==='asc'?'desc':'asc';sort=key;resetPage();});
 $('#order-grid-form').addEventListener('invalid',e=>{
  const field=e.target;
  recoveryStatus((field.getAttribute('aria-label')||field.closest('label')?.firstChild?.textContent||'訂貨欄位')+'：'+field.validationMessage);
 },true);
 $('#order-grid-form').onsubmit=async e=>{e.preventDefault();if(busy||loadFailed||recoveringPrevious||isProcessing()){recoveryStatus(loadFailed?'品項讀取失敗，請重新同步工作表。':'正在處理其他操作，請稍後再預覽。');return;}recoveryStatus('');try{
  if(updates.pending){
   await load();
   if(!alive||loadFailed||updates.pending)return;
  }
  const input=orderFormFingerprint();
  if(postedFormInputs.has(input))throw Error('這些輸入對應到剛完成的訂貨，請核對交易紀錄；請勿重複送出。');
  const expected=localStorage.getItem(KEY);let prior=JSON.parse(expected||'null');
  const pendingOrder=prior?.action==='訂貨'&&!prior.verified?JSON.stringify(cloudDraft(prior)):null;
  if(submittedFormInputs.has(input)&&submittedFormInputs.get(input)!==pendingOrder)throw Error('這筆訂貨已送出，請核對原交易紀錄。');
  if(pendingOrder&&[...submittedFormInputs.values()].includes(pendingOrder)){
   showPending();
   await recoverPrevious('訂貨');
   return;
  }
  if(prior&&!prior.verified&&['進貨','訂貨'].includes(prior.action)){
  const saved=localStorage.getItem(KEY);
  recoveryStatus('正在核對上一筆'+prior.action+'…');
  busy=true;summary();
  let posted;
  try{posted=await lookupPostedTransaction(cloudDraft(prior));}finally{busy=false;summary();}
  if(!alive)return;
  if(saved!==localStorage.getItem(KEY))throw Error('上一筆狀態已更新，請重新預覽。');
  recoveryStatus('');
  if(posted&&!prior.mergeOriginal){
   prior={...prior,...posted.draft,verified:true,...(prior.action==='進貨'?{receiptEvent:posted}:{orderTime:posted.time})};
   localStorage.setItem(KEY,JSON.stringify(prior));
   showPending();
  }else{
   showPending();
   if(prior.mergeOriginal){await reviewPendingMerge(prior,localStorage.getItem(KEY));return;}

   let selection=null;
   if(prior.action==='訂貨'){
    const saved=localStorage.getItem(KEY);
    busy=true;summary();
    try{
     const mode=await chooseOrderFollowup({...prior,pending:true,count:prior.lines.length},{date:$('#og-date').value,actor:$('#og-actor').value,lines:allLines()});
     if(!alive||!mode)return;
     if(mode==='current'){recoveryStatus('上一筆尚未核對入帳，請先核對上一筆；本筆輸入已保留。');return;}
     if(saved!==localStorage.getItem(KEY))throw Error('上一筆狀態已更新，請重新預覽。');
     selection={id:prior.id,mode};
    }finally{busy=false;summary();}
   }
   if(selection?.mode==='merge'){await reviewPendingMerge(prior,localStorage.getItem(KEY));return;}
   await recoverPrevious(prior.action,true,selection);
   return;
  }
 }
 if(prior&&!prior.verified){
 busy=true;summary();const checking=beginProcessing({reading:true,compact:true,catalogMessage:'正在確認上一筆結果，已填訂量會保留…'});
  try{
   const found=findPostedTransaction(csvRows(await (await directLog(['訂貨','取消訂貨'].includes(prior.action)?'orders':'inventory')).text()).slice(1),cloudDraft(prior));
   if(!alive)return;
   if(localStorage.getItem(KEY)!==expected){showPending();throw Error(pendingChanged);}
   if(!found)throw Error('尚未找到上一筆結果，已填訂量保留。請按「重新確認同步結果」查詢上一筆操作。');
   const event=JSON.parse(found[1]),posted=event.draft;
   if(!savePendingIfCurrent(expected,{...posted,verified:true,orderTime:event.time||found[8]})){showPending();throw Error(pendingChanged);}
   showPending();
 }finally{checking.close();busy=false;summary();}
 }
 const selected=resumedChoice?.id===prior?.id?resumedChoice:null;resumedChoice=null;
 let outputMergeIds=null,reviewIntro;
 if(prior?.verified&&prior.action==='訂貨'){
  const saved=localStorage.getItem(KEY);
  busy=true;summary();const checking=beginProcessing({reading:true,compact:true,catalogMessage:'正在核對上一筆訂貨的寄送狀態，本筆輸入會保留…'});
  let previous;try{previous=await orderRpc('erpOrderFollowupStatus',prior.id);}finally{checking.close();busy=false;summary();}
  if(!alive)return;
  if(localStorage.getItem(KEY)!==saved)throw Error(pendingChanged);
  if(previous.state==='sending'||previous.state==='uncertain')throw Error('上一筆寄送結果待確認，請先查收信件並核對，系統不會自動重寄。本筆輸入已保留。');
  if(selected&&previous.state==='sent'&&selected.mode!=='current')throw Error('上一筆已寄送，請重新核對本次訂貨。');
  if(previous.state==='unsent'){
   const choice=selected?.mode??'current';
   if(choice!=='current'){
    busy=true;summary();let latest;try{latest=await orderRpc('erpOrderFollowupStatus',prior.id);}finally{busy=false;summary();}
    if(!alive)return;
    if(localStorage.getItem(KEY)!==saved)throw Error(pendingChanged);
    if(latest.state!=='unsent')throw Error('上一筆寄送狀態已變更，請重新核對；本筆輸入仍保留。');
    if(choice==='previous'){showPreviousOrder(prior.id);return;}
   }
   outputMergeIds=choice==='merge'?[prior.id]:[];
   if(choice==='merge'){
    reviewIntro=current=>'<h3>確認本筆訂貨並預覽合併內容</h3><p>上一筆已同步。本筆同步後，可前往「交易紀錄」核對合併 PDF。</p><div class="tablewrap">'+orderMergeTable(previous.lines,current.lines)+'</div><h3>本步同步的品項（本筆）</h3>';
   }
  }
 }
 const d=currentDraft('ERP-'+crypto.randomUUID());await send(d,outputMergeIds,reviewIntro);}catch(e){recoveryStatus(e.message);}};
 const viewport=$('#og-viewport'), scrollBar=$('#og-scroll');
 function measureScroll(){
  const overflow=Math.max(0,viewport.scrollWidth-viewport.clientWidth);
  scrollBar.hidden=!overflow||window.matchMedia('(max-width:760px)').matches;
  scrollBar.max=String(overflow);
  scrollBar.value=String(viewport.scrollLeft);
  if(!scrollBar.hidden){
   const thumb=Math.max(28,scrollBar.clientWidth*viewport.clientWidth/viewport.scrollWidth);
   scrollBar.style.setProperty('--og-thumb',thumb+'px');
  }
 }
 scrollBar.oninput=()=>{viewport.scrollLeft=scrollBar.valueAsNumber;};
 viewport.onscroll=()=>{scrollBar.value=String(viewport.scrollLeft);};
 const scrollResize=new ResizeObserver(measureScroll);
 scrollResize.observe(viewport);
 scrollResize.observe($('#order-grid'));
 showPending();
 load();
 periodUI=mountPeriodControls(c,{
  ask,
  onAvailability(ready){ periodReady=ready;updateFillButton(); },
  onData(data){
   periodData=data;
   if(sort==='periodLoss'){draw();return;}
   // Keep focused quantity and price inputs in place as background statistics arrive.
   applyPeriod();
   const displayedLoss=new Map(rows.map(row=>[orderKey(row),row.periodLoss]));
   const label=data.period.label||'期間耗損量';
   $('[data-og-sort="periodLoss"]').textContent=label+' ↕';
   c.querySelectorAll('[data-period-key]').forEach(cell=>{
    const amount=displayedLoss.get(cell.dataset.periodKey);
    cell.textContent=amount==null?'待核對':fmt(amount)+' 瓶';
    cell.dataset.label=label;
   });
  }
 });
 const syncPeriod=()=>periodUI.refresh();window.addEventListener('erp-synced',syncPeriod);const stopCatalogWatch=watchSupplierCatalog(()=>{load();periodUI.refresh();},window,updates.changed);return protectDraft(()=>{alive=false;filterCategories.dispose();arrivals.stop();checks.stop();loadingScreen?.close();loadingScreen=null;scrollResize.disconnect();periodUI.dispose();window.removeEventListener('erp-synced',syncPeriod);stopCatalogWatch();},()=>quantities.size>0||prices.size>0||manualLines.length>0);
}
