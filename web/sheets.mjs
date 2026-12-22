import {mountArrivals} from './arrival-review.mjs';
import {sourceCards,sourceCardStyles} from './source-cards.mjs';
import {stockFilterStyles,filterHeading} from './stock-filters.mjs';
import {mountOverviewPicker} from './overview-picker.mjs';
import {clearCatalogReads,overviewCache} from './recent-read.mjs';
import {loadOverview,previousOverview} from './overview-read.mjs';
import {beginProcessing,isProcessing} from './processing-screen.mjs';
import {exportInventory,filterInventory,selectInventory,inventoryLabels,matchesInventoryScope} from './inventory-export.mjs?v=overviewCards1';
import {overviewTable} from './overview-table.mjs';
import {mountChecks} from './overview-checks.mjs';
import {notifySupplierCatalogChanged} from './catalog-events.mjs';
import {checkStyles} from './overview-check-styles.mjs';
import {directEnabled,hostedEnabled,runDirect,directPollMs} from './direct-sync.mjs?v=release20261120r1';
import {SHEET_ID,SOURCES,parseSheet,sheetUrl,exportUrl} from './sheets-data.mjs?v=stockread20261119';
import {overviewStyles} from './overview-layout.mjs';
export function mountSheets({esc,fmt}){
 const content=document.querySelector('#content');let sources=[],alive=true,busy=false,page=0,statusFilter='all',sortKey='code',sortDirection='asc';const sortYear=Number(new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Taipei'}).slice(0,4));const controller=new AbortController(),snapshots=new Map(),errors=new Map();
 let lastSourceMarkup='';
 let registry=[];
 content.innerHTML=`${stockFilterStyles}${sourceCardStyles}${overviewStyles}${checkStyles}
 <section class="panel" id="cloud-overview">
  <div class="overview-titlebar">
   <h2 class="section-plaque"><img src="./web/assets/inventory-clipboard.webp" width="29" height="34" alt="">庫存總覽</h2>
   <button id="cloud-refresh" class="secondary">立即同步 ↻</button>
  </div>
  <p id="cloud-total"></p>
  <div id="cloud-status" role="status" aria-live="polite">正在讀取 Google Sheets…</div>
  <div class="overview-filters">
   <div>${filterHeading('廠商','cloud-brands-label')}<div id="cloud-brands"></div></div>
   <div>${filterHeading('類別','cloud-categories-label')}<div id="cloud-categories"></div></div>
  </div>
  <label class="overview-search" for="cloud-search">藥品清單<input id="cloud-search" aria-label="搜尋雲端藥品" placeholder="搜尋藥名或編號"></label>
  <div class="cards" id="cloud-cards"></div>
  <section id="cloud-checks" aria-label="核對事項分布" hidden></section>
  <section id="cloud-details">
   <div class="detail-tools">
    <h2 id="cloud-detail-title" tabindex="-1" aria-live="polite"></h2>
    <div id="cloud-check-tools"></div>
    <div class="ic-exports">
     <button id="cloud-export" class="secondary" disabled>匯出目前篩選結果</button>
     <a id="cloud-original" class="button" href="https://docs.google.com/spreadsheets/d/${SHEET_ID}/edit" target="_blank" rel="noopener">查看原表 ↗</a>
    </div>
   </div>
   <p id="cloud-export-status" class="muted" role="status"></p>
   <div id="cloud-table"></div>
   <div class="actions"><button class="secondary" id="cloud-prev">上一頁</button><span class="muted" id="cloud-page"></span><button class="secondary" id="cloud-next">下一頁</button></div>
  </section>
 </section>
 <section class="panel" id="cloud-source-panel">
  <h2>來源與同步狀態</h2><div id="cloud-sources"></div><details><summary>資料來源與排序說明</summary>
   <p class="muted">開啟此頁時讀取，停留頁面每 ${directEnabled()?directPollMs()/1000:60} 秒重新讀取。原表更新欄以 MM/DD 顯示。同步時間不代表實際盤點時間。單價取自原表 E 欄，庫存以原表 G 欄「未拆封」瓶數為準。</p>
   <p class="muted">點選上方統計卡可切換明細，保留搜尋、廠商與類別條件。點選欄位標題可切換升冪／降冪。原表有年份時依完整日期排序，只有月／日者以今年（${sortYear} 年）排序。空白或無效值固定置底。</p>
   <p class="muted">查詢內容直接從 Google 讀取，不寫入公開 GitHub 程式庫或單機帳本。${directEnabled()?'請先登入獲准使用藥庫的 Google 帳號。':'若原表停止公開分享，此查詢會停止，需另設登入授權。'}</p>
  </details>
 </section>`;
 const $=s=>content.querySelector(s),time=t=>new Date(t).toLocaleString('zh-TW',{timeZone:'Asia/Taipei',hour12:false});
 const filterChanged=()=>{page=0;draw();};
 const renderBrands=mountOverviewPicker($('#cloud-brands'),'廠商','家',filterChanged);
 const renderCategories=mountOverviewPicker($('#cloud-categories'),'類別','類',filterChanged);
 function closeOtherPickers(event){
  for(const picker of content.querySelectorAll('.overview-picker[open]')){
   if(!picker.contains(event.target))picker.open=false;
  }
 }
 document.addEventListener('click',closeOtherPickers,{signal:controller.signal});
 document.addEventListener('keyup',event=>{
  if(event.key==='Tab')closeOtherPickers(event);
 },{signal:controller.signal});
 const arrivals=mountArrivals(content,$('#cloud-status'),esc,{editable:true,redraw:()=>draw({keepScroll:true})});
 let correcting=false;
 async function saveCheck(input){
  if(!alive||busy||correcting||errors.has('catalog')||errors.has(input.gid))throw Error('請先重新同步庫存。');
  correcting=true;
  let result,problem;
  try{
   try{result=await runDirect('saveInventoryCheck',input,null,{fresh:true})}
   catch(e){problem=e}
   // A lost reply can follow a completed write. Invalidate stale copies even
   // then, and run only a read (never a second write) to reconcile the list.
   notifySupplierCatalogChanged();
   if(alive)await sync({verification:true});
   if(problem)throw Error(problem.message+' 請先核對最新原表，勿重複提交。');
   return result;
  }finally{correcting=false}
 }
 const checks=mountChecks(content,esc,()=>{statusFilter='warning';filterChanged();},controller.signal,()=>busy,directEnabled()?saveCheck:null);
 function draw({keepScroll=false}={}){if(!alive)return;
 const brands=renderBrands([...new Set(sources.map(s=>s.brand))]);
 const forBrands=s=>matchesInventoryScope(s,{brands});
 const categoriesOf=groups=>[...new Set(groups.filter(forBrands).map(s=>s.category))];
 const categories=renderCategories(categoriesOf(sources),categoriesOf(registry));
 const all=arrivals.apply(sources.flatMap(s=>snapshots.get(s.gid)?.rows??[]));const q=$('#cloud-search').value.toLowerCase();const filters={q,brands,categories,status:statusFilter,check:checks.selected,sortKey,sortDirection,sortYear};
 const matching=filterInventory(all,filters),list=selectInventory(all,filters);const exportReady=!busy&&!errors.size&&snapshots.size===sources.length&&list.length>0;$('#cloud-export').disabled=!exportReady;$('#cloud-export-status').textContent=busy?'正在同步，完成後即可匯出。':errors.size||snapshots.size!==sources.length?'來源尚未完整同步，請同步成功後再匯出。':!list.length?'目前沒有符合條件的品項。':'匯出目前條件的全部品項（含其他頁），依目前排序排列。';$('#cloud-export').onclick=()=>{if(!exportReady||busy)return;try{const file=exportInventory(all,filters,[...snapshots].map(([gid,v])=>({name:sources.find(s=>s.gid===gid).name,time:v.time})));const url=URL.createObjectURL(new Blob([file.bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})),a=document.createElement('a');a.href=url;a.download=file.filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);$('#cloud-export-status').textContent='已產生 '+file.count+' 筆品項的 Excel，請確認瀏覽器下載完成。';}catch(e){$('#cloud-export-status').textContent=e.message;}};const pages=Math.max(1,Math.ceil(list.length/50));page=Math.min(page,pages-1);$('#cloud-prev').disabled=page===0;$('#cloud-next').disabled=page===pages-1;$('#cloud-page').textContent=`第 ${page+1} / ${pages} 頁 · ${list.length} 筆`;
 const scopedSources=sources.filter(source=>matchesInventoryScope(source,filters));
 const singleSource=scopedSources.length===1?scopedSources[0]:
  (!busy&&!errors.size&&list.length&&list.every(row=>row.gid===list[0].gid)?list[0]:null);
 $('#cloud-original').href=singleSource?sheetUrl(singleSource):`https://docs.google.com/spreadsheets/d/${SHEET_ID}/edit`;
 $('#cloud-detail-title').textContent=inventoryLabels[statusFilter]+'明細 · '+list.length+' 筆';
 const checkScope={all,matching,list,errors,warning:statusFilter==='warning',partial:errors.size>0||!snapshots.size&&busy};
 arrivals.updateStock(checkScope,checks.open);
 checks.update(checkScope);
 const focusedCard=document.activeElement?.dataset?.cloudFilter;
 const bottleTotal=matching.reduce((sum,row)=>sum+(row.bottles??0),0);
 const scope=brands.length||categories.length||q?'篩選結果':'全藥庫';
 const known=matching.filter(row=>row.bottles!==null).length;
 const bottleLabel=matching.length&&!known?'未拆封瓶數待核對':('未拆封'+(known<matching.length?'已填小計':'合計')+' '+fmt(bottleTotal)+' 瓶');
 const summary=$('#cloud-total');
 if(snapshots.size){
  const count=(errors.size?'部分資料待同步 · ':'')+scope+'共 '+fmt(matching.length)+' 項藥品';
  summary.innerHTML=`<span>${esc(count)}</span> <span>${esc(bottleLabel)}</span>`;
 }else summary.textContent=errors.size?'庫存資料尚未取得':'正在讀取品項與瓶數…';
 const metrics=[
  ['all', matching.length, '筆'],
  ['filled', bottleTotal, '瓶'],
  ['zero', matching.filter(row=>row.bottles===0).length, '筆'],
  ['warning', matching.filter(row=>row.warning).length, '筆']
 ];
 $('#cloud-cards').innerHTML=metrics.map(([key,count,unit])=>`<button type="button" class="card" data-cloud-filter="${key}" aria-pressed="${statusFilter===key}" aria-controls="cloud-table">
  <img src="./web/assets/inventory-card-${key}.png" alt="">
  <span class="metric-copy"><small>${inventoryLabels[key]}</small><strong>${snapshots.size?fmt(count):'—'}<em>${unit}</em></strong></span>
 </button>`).join('');
 content.querySelectorAll('[data-cloud-filter]').forEach(button=>button.onclick=()=>{
  statusFilter=button.dataset.cloudFilter;checks.reset(statusFilter==='warning');page=0;draw();
  content.querySelector('[data-cloud-filter="'+statusFilter+'"]').focus({preventScroll:true});
 });
 if(focusedCard)content.querySelector('[data-cloud-filter="'+focusedCard+'"]').focus({preventScroll:true});
 const activeSort=table.contains(document.activeElement)?document.activeElement:null;
 const previousWrap=table.querySelector('.tablewrap');
 const left=previousWrap?.scrollLeft,top=keepScroll&&previousWrap?.scrollTop;
 table.innerHTML=list.length
  ? overviewTable(list.slice(page*50,page*50+50),{sortKey,sortDirection,errors,esc})
  : `<div class="empty">${busy?'正在讀取…':errors.size===sources.length?'目前無法取得來源資料，請稍後重新同步。':'沒有符合的藥品。'}</div>`;
 const wrap=table.querySelector('.tablewrap');
 if(wrap&&left)wrap.scrollLeft=left;
 if(wrap&&top)wrap.scrollTop=top;
 if(activeSort?.dataset.checkId)table.querySelector('[data-check-id="'+activeSort.dataset.checkId+'"]')?.focus({preventScroll:true});
 if(activeSort?.matches('[data-overview-sort]'))table.querySelector('[data-overview-sort]')?.focus({preventScroll:true});
 if(activeSort?.dataset.sort)table.querySelector('[data-sort="'+activeSort.dataset.sort+'"]')?.focus({preventScroll:true});
 drawSources();
 }
 function drawSources(){
  const markup=sourceCards({sources,snapshots,errors,busy,esc,fmt,time});
  if(markup===lastSourceMarkup)return;
  const container=$('#cloud-sources'),focus=document.activeElement?.dataset.sourceGid;
  const scroll=container.querySelector('.source-scroll')?.scrollLeft || 0;
  container.innerHTML=markup;
  lastSourceMarkup=markup;
  const scroller=container.querySelector('.source-scroll');
  if(scroller)scroller.scrollLeft=scroll;
  if(focus)Array.from(container.querySelectorAll('[data-source-gid]')).find(a=>a.dataset.sourceGid===focus)?.focus({preventScroll:true});
 }
 let loadingScreen;
 function showSyncDialog(){
  if(!loadingScreen&&!isProcessing())loadingScreen=beginProcessing({reading:true,compact:true,readOnly:true,inventorySync:true,catalogMessage:'正在從 Google Sheets 讀取最新庫存。'});
 }
 function onSynced(event){
  if(!event.detail?.connected) return sync();
  if(busy) return showSyncDialog();
  return sync({showDialog:true});
 }
 function showCatalog({snapshot,readAt}){
  sources=snapshot.sources;
  registry=snapshot.registry??sources;
  errors.clear();
  for(const gid of snapshots.keys())if(!sources.some(s=>s.gid===gid))snapshots.delete(gid);
  for(const source of sources){
   try{
    const values=snapshot.sheets[source.name];
    if(!values)throw Error('來源缺少 '+source.name);
    snapshots.set(source.gid,{rows:parseSheet(values,source),time:readAt});
   }catch(error){errors.set(source.gid,error.message);}
  }
 }
 async function sync({showDialog=false,initial,previous,verification=false}={}){
  if(busy||!alive||(correcting&&!verification))return;
  busy=true;
  checks.refreshDialog();
  arrivals.refresh();
  $('#cloud-export').disabled=true;
  $('#cloud-export-status').textContent='正在同步，完成後即可匯出。';
  $('#cloud-refresh').disabled=true;
  $('#cloud-status').textContent=previous
   ? '顯示 '+time(previous.readAt)+' 的庫存，正在更新…'
   : '正在向 Google 讀取最新內容…';
  if(previous)draw();else drawSources();
  let readAt;
  try{
   if(showDialog)showSyncDialog();
   if(directEnabled()){
    const read=()=>verification?runDirect('readOverviewCatalog',null,null,{fresh:true}):runDirect('readOverviewCatalog');
    const result=hostedEnabled()?await loadOverview(read,initial):{snapshot:await read(),readAt:Date.now()};
    if(!alive)return;
    showCatalog(result);
    readAt=result.readAt;
    if(errors.size&&hostedEnabled())overviewCache.clear();
   }else{
    sources=SOURCES;
    registry=sources;
    errors.clear();
    await Promise.all(sources.map(async source=>{
     try{
      const response=await fetch(exportUrl(source),{credentials:'omit',cache:'no-store',signal:AbortSignal.any([controller.signal,AbortSignal.timeout(25000)])});
      if(!response.ok)throw Error('Google 回應 '+response.status);
      if(!response.headers.get('content-type')?.includes('text/csv'))throw Error('來源需要登入或未提供資料');
      const rows=parseSheet(await response.text(),source);
      if(alive)snapshots.set(source.gid,{rows,time:Date.now()});
     }catch(e){
      if(alive)errors.set(source.gid,e.name==='TimeoutError'?'讀取逾時':e.message==='Failed to fetch'?'連線或分享權限有變，請重試':e.message);
     }
    }));
    readAt=Date.now();
   }
  }catch(e){
   errors.set('catalog',e.message);
  }finally{
   loadingScreen?.close();
   loadingScreen=null;
   busy=false;
   if(alive){
    $('#cloud-refresh').disabled=false;
    $('#cloud-status').textContent=errors.has('catalog')?'廠商設定讀取失敗：'+errors.get('catalog')+'；保留上次資料，請重新同步。'
     :errors.size?`有 ${errors.size} 個分頁同步失敗；成功分頁已更新，舊資料已標示。`
     :`已同步 ${sources.length} 個分頁 · ${time(readAt)}`;
    draw({keepScroll:true});
   }
  }
 }
 const table=$('#cloud-table');
 table.onclick=event=>{
  const button=event.target.closest('button[data-sort]');
  if(!button)return;
  const key=button.dataset.sort;
  sortDirection=key===sortKey&&sortDirection==='asc'?'desc':'asc';
  sortKey=key;page=0;draw();
 };
 table.onchange=event=>{
  if(!event.target.matches('select[data-overview-sort]'))return;
  [sortKey,sortDirection]=event.target.value.split(':');
  page=0;draw();
 };
 $('#cloud-search').oninput=()=>{page=0;draw();};
 $('#cloud-prev').onclick=()=>{page--;draw();};$('#cloud-next').onclick=()=>{page++;draw();};$('#cloud-refresh').onclick=()=>{clearCatalogReads();return sync({showDialog:true});};
 const onVisible=()=>{if(!document.hidden)sync();};
 document.addEventListener('visibilitychange',onVisible);
 const timer=setInterval(()=>{if(!document.hidden)sync();},directEnabled()?directPollMs():60000);
 window.addEventListener('erp-synced',onSynced);
 const initial=hostedEnabled()&&document.getElementById('erp-overview-start');
 const previous=hostedEnabled()&&previousOverview();
 if(previous)showCatalog(previous);else draw();
 sync({initial,previous,showDialog:!initial&&!previous});
 return()=>{alive=false;arrivals.stop();loadingScreen?.close();loadingScreen=null;window.removeEventListener('erp-synced',onSynced);controller.abort();clearInterval(timer);document.removeEventListener('visibilitychange',onVisible);};
}

