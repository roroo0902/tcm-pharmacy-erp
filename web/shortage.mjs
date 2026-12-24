import {transactionLabel} from '../src/order-label.mjs';
import {isOperationalOrderQa} from '../src/orders.mjs?v=release20261120r1';
import {medicineLabel,substitutionPicker,mountSubstitutionPicker} from './substitution-picker.mjs';
import {runDirect,authorize} from './direct-sync.mjs?v=release20261120r1';
import {delivery,shortageInventory,shortageMetric} from './shortage-view.mjs';
import {mountOverviewPicker} from './overview-picker.mjs';
import {bindTrackingReasons,trackingNote} from './shortage-reasons.mjs';
import {matchesInventoryScope} from './inventory-export.mjs?v=overviewCards1';
import {watchSupplierCatalog} from './catalog-events.mjs';
import {shortageProgress,normalizeShortage,normalizeSubstitution} from '../src/shortage.mjs?v=release20261120r1';
import {queueShortage} from './shortage-handoff.mjs?v=release20261120r1';
import {shortageStyle} from './shortage-style.mjs?v=shortageCards3';
import {shortageLabels as labels,shortageHistoryItem} from './shortage-history.mjs?v=round120261215d';
export function mountShortage({esc,ask}){
 const c=document.querySelector('#content');let alive=true,busy=false,readState='loading',readError='',state={records:[],substitutions:[],events:[],orders:[],receipts:[]},rows=[],tab='records',filter='',query='',alternativeSource=null,returnFilters=null;const selectedIds=new Set();
 let sourceOptions={sources:[],registry:[]},scope={};
 let weekStart='',today='',rateError='',readTime='',refreshing=false,version=0;
 const tabFilters=new Map();
 const key=r=>r.sheet+'|'+r.code,allocations=()=>state.events.filter(e=>e.allocation).map(e=>e.allocation),progress=r=>state.progress?.[r.id]??shortageProgress(r,allocations(),state.orders,state.receipts);
 const status=t=>{const e=c.querySelector('#sh-state');if(e)e.textContent=t;};
 function trackedMedicine(record){
  const match=rows.find(row=>row.name===record.sheet&&row.code===record.code&&row.drug===record.name&&!row.warning?.includes('編號'));
  return `<div class="sh-tracked" role="group" aria-label="藥品">藥品${medicineLabel(record,match?.bottles,esc)}</div>`;
 }
 const item=k=>{const r=rows.find(r=>r.name+'|'+r.code===k);if(!r)throw Error('請選擇有效品項');return {sheet:r.name,code:r.code,name:r.drug};};
 function editing(){
  return document.hidden||document.querySelector('dialog[open]')||c.querySelector('.sh-more[open]')?.open||
   c.querySelector('.shortage-filters .overview-picker[open]')?.open||document.activeElement?.matches('#sh-search:focus');
 }
 async function load({fresh=false,background=false}={}){
  if(!alive||busy||background&&(refreshing||editing()))return;
  const ticket=++version,previous=state;
  const stale=()=>!alive||ticket!==version||background&&(busy||previous!==state||editing());
  if(background)refreshing=true;
  else{busy=true;readState='loading';draw();}
  try{
   if(!background)await authorize();
   const [summary,snapshot,arrivals]=await Promise.all([
    runDirect('readShortage',{view:'summary'},null,{fresh}),
    runDirect('readOverviewCatalog',null,null,{fresh}),
    runDirect('readArrivals',null,null,{fresh:true}).catch(()=>null)
   ]);
   if(stale())return;
   const groups=arrivals?.revision&&Array.isArray(arrivals.groups)?arrivals.groups:null;
   const now=new Date();
   const inventory=shortageInventory(snapshot,groups,now);
   const nextOptions={sources:snapshot.sources,registry:snapshot.registry??snapshot.sources};
   readTime=now.toLocaleTimeString('zh-TW',{timeZone:'Asia/Taipei'});
   if(background&&readState==='ready'&&inventory.today===today&&!rateError&&groups&&
    JSON.stringify(nextOptions)===JSON.stringify(sourceOptions)&&JSON.stringify(summary)===JSON.stringify(state)&&JSON.stringify(inventory.rows)===JSON.stringify(rows)){
    const time=c.querySelector('#sh-state time');
    if(time)time.textContent=readTime;
    return;
   }
   ({rows,weekStart,today}=inventory);
   sourceOptions=nextOptions;
   state=summary;
   rateError=groups===null?'到貨資料讀取失敗，缺藥率與本週訂貨尚未核對。請按「重新讀取」。':'';
   readState='ready';
  }catch(e){if(stale())return;readState='error';readError=e.message;}finally{
   if(background)refreshing=false;else busy=false;
  }
  if(alive)draw();
 }
 async function save(kind,value,actor,retry=false){if(busy)return;if(!retry){try{if(kind==='record')value=normalizeShortage(value);if(kind==='substitution')value=normalizeSubstitution(value);}catch(e){status(e.message);return;}}const pendingKey='tcm-shortage-pending-v1';const old=JSON.parse(localStorage.getItem(pendingKey)||'null');if(old&&!retry){status('有一筆儲存結果待確認，請先按「重試待確認儲存」');return;}busy=true;const request=old||{operationId:'SE-'+crypto.randomUUID(),kind,value,...(actor?{actor}:{})};localStorage.setItem(pendingKey,JSON.stringify(request));try{status('正在儲存並讀回…');await runDirect('saveShortage',request);const check=await runDirect('readShortage');if(!check.events.some(e=>e.operationId===request.operationId))throw Error('尚未讀回此操作，請重新整理核對');localStorage.removeItem(pendingKey);state=check;draw();status('已儲存並讀回確認');}catch(e){if(/其他人已更新|此藥品已有|替代關係已存在|關聯數量超過|原交易已取消|找不到唯一|名稱不符|藥品編號或名稱已變動/.test(e.message))localStorage.removeItem(pendingKey);draw();status(e.message+'；請重新讀取核對，或重試同一筆待確認儲存');}finally{busy=false;}}
 const field=(name,label,value='',type='text',extra='')=>`<label>${label}<input name="${name}" type="${type}" value="${esc(value)}" ${extra}></label>`;
 const select=(name,label,options,value)=>`<label>${label}<select name="${name}">${options.map(([v,t])=>`<option value="${v}" ${v===value?'selected':''}>${t}</option>`).join('')}</select></label>`;
 const actor=()=>'<label>經手人<select name="actor" data-staff required><option value="">請選擇經手人</option></select></label>';
 // The roster consumes this once after loading, so later manual choices take precedence.
 function restoreSavedActor(form,entry){
  if(entry?.actor)form.elements.actor.dataset.restoreActor=entry.actor;
 }
 function bindSubstitutionRules(form){
  const {status,note,from,to}=form.elements;
  function validate(){
   note.required=status.value==='confirmed';
   note.setCustomValidity(note.required&&!note.value.trim()?'請填寫適用條件與限制':'');
   to.setCustomValidity(to.value&&to.value===from.value?'替代品項不得與缺藥品項相同':'');
  }
  form.addEventListener('change',validate);
  form.addEventListener('input',validate);
  validate();
 }
 function edit(record,initial){
  const r=record||{id:'SH-'+crypto.randomUUID(),revision:0,status:'pending',supply:'unknown',need:0,threshold:0,priority:'normal'};
  ask(`<form id="shortage-edit">
   <div class="shortage-edit-heading"><h3>${initial?(initial.arrival?'登記缺藥':'核對開封量'):record?'更新缺藥追蹤':'登記缺藥'}</h3><button type="button" class="secondary" data-close-shortage>關閉</button></div>
   <div class="grid">
   ${record?trackedMedicine(record):substitutionPicker('item','缺藥品項',esc)}${actor()}
   ${field('need','待補需求（瓶）',r.need,'number','min="0" max="1000000" step="1" required')}
   ${field('threshold','低庫存門檻（瓶）',r.threshold,'number','min="0" max="1000000" step="1" required')}
   ${select('status','開封量與缺藥狀態',Object.entries(labels).filter(([k])=>['pending','confirmed','sufficient','closed','cancelled','deferred'].includes(k)),r.status)}
   ${select('supply','廠商供貨',Object.entries(labels).filter(([k])=>['unknown','available','unavailable'].includes(k)),r.supply)}
   ${select('priority','處理優先順序',[['urgent','優先'],['normal','一般']],r.priority)}
   ${field('eta','預計到貨日',r.eta||'','date')}
   <fieldset class="full sh-reasons" hidden></fieldset>
   <label class="full sh-note"><span data-note-caption>備註（選填）</span>
    <textarea name="note" rows="2" maxlength="1000">${esc(r.note||'')}</textarea></label>
   </div></form>`,()=>{
   const f=new FormData(document.querySelector('#shortage-edit'));
   save('record',{
    ...r,...(record?{}:item(f.get('item'))),actor:f.get('actor'),
    need:Number(f.get('need')),threshold:Number(f.get('threshold')),priority:f.get('priority'),
    status:f.get('status'),supply:f.get('supply'),eta:f.get('eta'),
    note:trackingNote(f.get('status'),f.get('reason'),f.get('note'))
   });
  },'儲存追蹤');
  document.querySelector('[data-close-shortage]').onclick=()=>document.querySelector('#cancel').click();
  const form=document.querySelector('#shortage-edit');
  restoreSavedActor(form,record);
  if(!record)mountSubstitutionPicker(form.querySelector('[data-picker="item"]'),rows,initial,esc);
  bindTrackingReasons(form);
 }
 function substitute(r){r=r||{id:'SU-'+crypto.randomUUID(),revision:0,priority:1,status:'pending'};ask(`<form id="sub-edit"><h3>缺藥替代設定</h3><img class="shortage-alchemist" src="./web/assets/shortage-alchemist-pixel.png" alt="鍊金術師調配藥劑插圖"><div class="grid">${substitutionPicker('from','缺藥品項',esc)}${substitutionPicker('to','替代候選',esc)}${actor()}${select('status','確認狀態',[['pending','待專業確認'],['confirmed','已確認'],['disabled','停用']],r.status)}${field('priority','候選順序',r.priority,'number','min="1" max="100" required')}<label class="full">適用條件、限制與備註<textarea name="note" maxlength="1000">${esc(r.note||'')}</textarea></label></div><p>此候選僅供人工核對，由缺藥品項指向替代候選；處方與劑量由專業人員確認。</p></form>`,()=>{const f=new FormData(document.querySelector('#sub-edit'));save('substitution',{...r,from:item(f.get('from')),to:item(f.get('to')),priority:Number(f.get('priority')),status:f.get('status'),note:f.get('note'),actor:f.get('actor')});},'儲存替代設定');
  const form=document.querySelector('#sub-edit');
  restoreSavedActor(form,r);
  for(const side of ['from','to'])mountSubstitutionPicker(form.querySelector('[data-picker="'+side+'"]'),rows,r[side],esc);
  bindSubstitutionRules(form);
 }
 // Legacy deployments return full details even when a summary is requested.
 // Only history and manual allocation need the full transaction list.
 async function showDetail(record,show){
  if(busy)return;
  if(!state.progress){show(record,state);return;}
  busy=true;status('正在讀取追蹤明細…');
  try{
   const detail=await runDirect('readShortage');
   if(alive){status('');show(record,detail);}
  }catch(error){if(alive)status('明細讀取失敗：'+error.message+'。請再試一次。');}
  finally{busy=false;}
 }
 function link(r,kind,detail){const events=kind==='order'?detail.orders:detail.receipts,action=kind==='order'?'訂貨':'進貨',reversed=new Set(events.map(e=>e.draft?.reverses));const choices=events.filter(e=>e.draft?.action===action&&!reversed.has(e.draft.id)&&e.draft.lines.some(l=>l.sheet===r.sheet&&l.code===r.code));ask(`<form id="allocation-edit"><h3>關聯已確認${action}紀錄</h3><p>只關聯已入帳的交易，不會再次變更庫存。請確認這筆數量屬於本次補貨。</p><label>交易<select name="transactionId" required><option value="">請選擇</option>${choices.map(e=>`<option value="${esc(e.draft.id)}">${esc(e.draft.date+' '+e.draft.actor+' '+transactionLabel(e.draft,e.time)+' · '+e.draft.lines.find(l=>l.sheet===r.sheet&&l.code===r.code).quantity+'瓶')}</option>`).join('')}</select></label>${field('quantity','本次關聯瓶數','','number','min="1" max="1000000" required')}${actor()}</form>`,()=>{const f=new FormData(document.querySelector('#allocation-edit'));save('allocation',{shortageId:r.id,kind,transactionId:f.get('transactionId'),sheet:r.sheet,code:r.code,quantity:Number(f.get('quantity'))},f.get('actor'));},'確認關聯');}
 function history(r,detail){
  const logs=detail.events.filter(e=>e.targetId===r.id);
  const entries=logs.map(e=>{
   const {time,actor,action,note}=shortageHistoryItem(e);
   const raw=typeof e.request==='string'?e.request:JSON.stringify(e.request??{});
   return `<section><p><strong>${esc(action)}</strong><br>${esc(time)} · ${esc(actor)}</p>${note?'<p style="overflow-wrap:anywhere">'+esc(note)+'</p>':''}<details><summary>原始內容</summary><pre style="white-space:pre-wrap;overflow-wrap:anywhere">${esc(raw)}</pre></details></section>`;
  }).join('');
  const item=detail.records?.find(row=>row.id===r.id);
  const pair=detail.substitutions?.find(row=>row.id===r.id);
  const title=item?[item.name,item.code]:pair?[[pair.from?.name,pair.from?.code].join(' · ')+' → '+[pair.to?.name,pair.to?.code].join(' · ')]:[];
  ask(`<h3>追蹤歷程</h3><p class="sh-history-title">${[...title,'台北時間'].filter(Boolean).map(esc).join(' · ')}</p>${entries||'<p>尚無紀錄</p>'}`,()=>{},'關閉',null);
 }
 const closedSections=new Set();
 const metricNames={pending:'待確認缺藥',low:'低庫存待補',arrival:'已訂待到貨',unavailable:'廠商缺貨'};
 function draw(){
  if(!alive)return;
  const catalog=new Map(rows.filter(r=>r.code&&!r.warning?.includes('編號')).map(row=>[row.name+'|'+row.code,row]));
  const records=state.records.map(record=>{
   const row=catalog.get(key(record));
   return {record,row:row?.drug===record.name?row:undefined,p:progress(record),open:!['closed','cancelled'].includes(record.status)};
  });
  const openRows=new Set(records.filter(x=>x.open).map(x=>x.row));
  const openKeys=new Set(records.filter(x=>x.open).map(x=>key(x.record)));
  const implicit=rows.filter(row=>(row.bottles===0||delivery(row))&&!openRows.has(row))
   .map(row=>({row,open:true}));
  const inScope=({record,row})=>matches(record||{name:row.drug,code:row.code},record?.note,row);
  const scoped=()=>[...implicit,...records].filter(inScope);
  let entries=scoped();
  const count=k=>entries.filter(x=>shortageMetric(x,k)).length;
  const failed=k=>Boolean(rateError&&k!=='unavailable');
  const recordTab=tab==='records',ready=readState==='ready';
  const card=(k,title)=>{
   const enabled=ready&&!failed(k);
   return `<button type="button" aria-pressed="${filter===k}" data-filter="${k}"${enabled?'':' disabled'}>
    <img src="./web/assets/shortage-${k}.png?v=shortageCards3" width="64" height="64" alt="">
    <span class="sh-metric-copy"><span>${title}</span><span class="sh-metric-value"><strong>${enabled?count(k):readState==='loading'?'待讀取':'無法取得'}</strong>${enabled?'項':''}</span></span>
   </button>`;
  };
  const options=(entries,current)=>entries.map(([v,label])=>`<option value="${esc(v)}" ${current===v?'selected':''}>${esc(label)}</option>`).join('');
  c.innerHTML=`${shortageStyle}
   <div class="shortage-tabs"><button data-tab="records" aria-pressed="${recordTab}" class="${recordTab?'':'secondary'}">缺藥與補貨清單</button><button data-tab="substitutions" aria-pressed="${!recordTab}" class="${recordTab?'secondary':''}">替代候選</button></div>
   <p id="sh-state" role="status">${ready?'已同步 · <time>'+esc(readTime)+'</time>':''}</p>${localStorage.getItem('tcm-shortage-pending-v1')?'<button id="sh-retry">重試待確認儲存</button>':''}
   ${recordTab?`<div class="shortage-cards">${Object.entries(metricNames).map(([k,title])=>card(k,title)).join('')}</div>`:''}
   <section class="panel shortage-panel"><div class="panelhead"><h2>${recordTab?'缺藥與補貨清單':'替代候選'}</h2>
   <div class="actions"><button id="sh-new">＋${recordTab?'登記缺藥':'建立替代候選'}</button><button id="sh-reload" class="secondary">重新讀取</button></div></div>
   <div class="shortage-filters"><input id="sh-search" placeholder="搜尋藥名、編號或備註" value="${esc(query)}" aria-label="搜尋缺藥">
   <div id="sh-brand"><span id="sh-brand-label" hidden>廠商</span></div>
   <div id="sh-category"><span id="sh-category-label" hidden>類別</span></div>
   ${recordTab?`<select id="sh-filter" aria-label="處理進度">${options([['','全部待處理'],...Object.entries(metricNames),['closed','已結案／取消'],['all','全部紀錄']],filter)}</select>`:''}</div>
   ${recordTab&&ready&&rateError?'<p role="alert">'+esc(rateError)+'</p>':''}
   <div id="sh-list"></div>${recordTab?'<div class="sh-batch"><button id="sh-batch" disabled>將已選 0 項加入訂貨草稿</button><span id="sh-hidden" role="status"></span></div>':''}</section>`;
  const find=s=>c.querySelector(s),all=s=>Array.from(c.querySelectorAll(s));
  function goTab(dest){
   if(dest!==tab){
    if(!returnFilters)tabFilters.set(tab,{query,scope,filter});
    ({query,scope,filter}=dest==='records'&&returnFilters||tabFilters.get(dest)||{query:'',scope:{},filter:''});
   }else filter='';
   returnFilters=null;alternativeSource=null;tab=dest;draw();
  }
  all('[data-tab]').forEach(b=>b.onclick=()=>goTab(b.dataset.tab));
  all('[data-filter]').forEach(b=>b.onclick=()=>{filter=filter===b.dataset.filter?'':b.dataset.filter;draw();});
  if(find('#sh-retry'))find('#sh-retry').onclick=()=>save(null,null,null,true);
  find('#sh-new').onclick=()=>recordTab?edit():substitute();
  find('#sh-reload').onclick=()=>load({fresh:true});find('#sh-reload').disabled=readState==='loading';find('#sh-new').disabled=!ready;
  const canLinkNewTransaction=({record,open})=>open&&record.status!=='deferred';
  const canOrder=entry=>canLinkNewTransaction(entry)&&entry.p.toOrder>0;
  const orderableRecords=records.filter(canOrder);
  if(ready)for(const id of selectedIds)if(!orderableRecords.some(x=>x.record.id===id))selectedIds.delete(id);
  function updateBatch(){
   if(!recordTab)return;
   const visibleIds=new Set(all('[data-selected]').map(input=>input.dataset.selected));
   const hidden=[...selectedIds].filter(id=>!visibleIds.has(id)).length;
   find('#sh-batch').textContent='將已選 '+selectedIds.size+' 項加入訂貨草稿';
   find('#sh-batch').disabled=!ready||!selectedIds.size;
   find('#sh-hidden').textContent=hidden?'其中 '+hidden+' 項未顯示在目前清單':'';
  }
  function handoff(action,items){
   if(!alive||readState!=='ready')return;
   try{queueShortage(action,items);location.hash=action==='order'?'orders':'receive';}catch(e){status(e.message);}
  }
  if(recordTab)find('#sh-batch').onclick=()=>{
   const selected=orderableRecords.filter(x=>selectedIds.has(x.record.id)).map(({record,p})=>({...record,quantity:p.toOrder}));
   const operational=selected.filter(r=>!isOperationalOrderQa(r.sheet,r.code)),skipped=selected.length-operational.length;
   if(!selected.length)return status('請勾選有待補需求的品項');
   if(!operational.length)return status('驗收專用品項不會加入營運訂貨草稿');
   if(skipped)ask('<p>已排除 '+skipped+' 項驗收專用品項；只帶入其他營運品項。</p>',()=>handoff('order',operational),'只帶入營運品項');
   else handoff('order',operational);
  };
  const renderBrands=mountOverviewPicker(find('#sh-brand'),'廠商','家',pickerChanged,scope.brands);
  const renderCategories=mountOverviewPicker(find('#sh-category'),'類別','類',pickerChanged,scope.categories);
  function readScope(){
   const {sources,registry}=sourceOptions;
   const brands=renderBrands([...new Set(sources.map(s=>s.brand))]);
   const categoriesOf=groups=>[...new Set(groups.filter(s=>matchesInventoryScope(s,{brands})).map(s=>s.category))];
   const categories=renderCategories(categoriesOf(sources),categoriesOf(registry));
   scope={brands,categories};
  }
  function pickerChanged(){readScope();updateList();}
  find('#sh-search').oninput=e=>{query=e.target.value;alternativeSource=null;updateList();};
  if(recordTab)find('#sh-filter').oninput=e=>{filter=e.target.value;updateList();};
  function updateList(){
   if(recordTab&&ready){
    entries=scoped();
    for(const k of Object.keys(metricNames))if(!failed(k))find('[data-filter="'+k+'"] strong').textContent=count(k);
   }
   list();
  }
  function matches(it,note='',row=catalog.get(key(it))){
   return matchesInventoryScope(row??{},scope)&&`${it.name} ${it.code} ${note}`.toLowerCase().includes(query.trim().toLowerCase());
  }
  function section(id,title,statusHeading,html){
   return html?`<details class="shortage-section" data-section="${id}" ${closedSections.has(id)?'':'open'}><summary>${title}</summary>
    <table class="sh-medicine-table" aria-label="${title}">
     <colgroup><col><col class="sh-qty-col"><col class="sh-status-col"><col class="sh-action-col"></colgroup>
     <thead><tr><th scope="col">藥品</th><th scope="col" class="sh-qty">未拆封庫存</th><th scope="col">${statusHeading}</th><th scope="col">操作</th></tr></thead>
     <tbody>${html}</tbody>
    </table></details>`:'';
  }
  function orderInfo(row){
   if(!delivery(row))return '';
   const when=row.orderDate.replaceAll('-','/');
   const summary=when+' 訂 '+row.ordered+' 瓶，已到 '+row.received+' 瓶';
   return '<small>'+esc(summary)+'</small>'+(row.weeklyOrderDate&&row.weeklyOrderDate!==row.orderDate?
    '<small>本週訂貨 '+esc(row.weeklyOrderDate.replaceAll('-','/'))+'</small>':'');
  }
  function checkRow({row:r}){
   const k=r.name+'|'+r.code;
   const canTrack=catalog.get(k)===r&&!openKeys.has(k)&&['單方','複方','OTC'].includes(r.category);
   const reason=!r.code?'未填編號':r.warning?.includes('編號')?'編號重複':openKeys.has(k)?'追蹤藥名待核對':'類別待核對';
   const action=canTrack?`<button type="button" data-implicit="${esc(k)}">${delivery(r)?'登記追蹤':'核對開封量'}</button>`:
    `<small>${reason} · 第 ${r.row} 列</small><a href="#overview">到庫存總覽核對</a>`;
   return `<tr>
    <td class="sh-drug"><b class="sh-drug-name">${esc(r.drug)}</b><small>${esc(r.name+' · '+(r.code||'未填編號'))}</small></td>
    <td class="sh-qty"><span class="sh-mobile-label">未拆封 </span><b>${r.bottles==null?'待核對':esc(r.bottles)+' 瓶'}</b></td>
    <td><span class="sh-pending-tag">${esc(delivery(r)||'開封量待核對')}</span>${orderInfo(r)}</td>
    <td class="sh-row-actions">${action}</td>
   </tr>`;
  }
  function recordRow(entry){
   const {record:r,row,p,open}=entry,id=esc(r.id);
   const button=(action,label)=>`<button type="button" data-${action}="${id}">${label}</button>`;
   const order=canOrder(entry),waiting=open&&p.outstanding>0,receive=waiting&&canLinkNewTransaction(entry);
   const primary=(order?button('order','加入訂貨草稿'):'')+(receive?button('receive','登錄實際到貨'):'');
   const update=button('edit','更新追蹤');
   return `<tr><td class="sh-drug"><div class="sh-select-drug">
     <input type="checkbox" id="sh-select-${id}" data-selected="${id}" ${selectedIds.has(r.id)?'checked':''} ${order?'':'disabled'} aria-label="選取 ${esc(r.name)}">
     <div><label for="sh-select-${id}" class="sh-drug-name">${esc(r.name)}</label><small>${esc(r.sheet+' · '+r.code)}</small>${r.note?`<small>${esc(r.note)}</small>`:''}</div>
    </div></td>
    <td class="sh-qty"><span class="sh-mobile-label">未拆封 </span><b>${row?.bottles==null?'待核對':esc(row.bottles)+' 瓶'}</b></td>
    <td class="sh-followup">${open&&delivery(row)?'<strong>本筆 '+esc(delivery(row))+'</strong>'+orderInfo(row):''}<small>${esc(labels[r.status])} · ${esc(labels[r.supply])}</small>
     <small>${open?'需補':'原需補'} ${r.need}　已訂 ${p.ordered}　已到 ${p.received}</small>
     ${order?`<strong>尚需訂 ${p.toOrder} 瓶</strong>`:''}${waiting?`<strong>待到 ${p.outstanding} 瓶</strong>`:''}
     ${waiting&&!receive?'<small>要登錄到貨，請先按「更新追蹤」恢復追蹤。</small>':''}
     ${open&&r.eta?`<small>預計到貨 ${esc(r.eta)}</small>`:''}${p.invalidAllocations?'<small>關聯交易待核對，請查看歷程。</small>':''}
    </td>
    <td class="sh-row-actions">${primary||update}<details class="sh-more"><summary>更多操作</summary><div>${primary?update:''}${button('link-order','連結已有訂貨單')}${button('link-receipt','連結已有進貨單')}${button('alternatives','查看替代候選')}${button('history','查看歷程')}</div></details></td></tr>`;
  }
  function list(){
   const el=find('#sh-list');
   if(readState!=='ready'){el.innerHTML=readState==='loading'?'<p role="status">正在讀取正式資料…</p>':'<p role="alert">讀取失敗：'+esc(readError)+'。請按「重新讀取」。</p>';return;}
   if(!recordTab){
    const scope=alternativeSource?`<p class="notice">查看此缺藥品項的替代設定：${esc(alternativeSource.name)}（${esc(alternativeSource.sheet)} · ${esc(alternativeSource.code)}）</p>`:'';
    const back=returnFilters?'<button type="button" class="secondary" id="sh-back">返回補貨清單</button>':'';
    const candidates=state.substitutions.filter(r=>alternativeSource?key(r.from)===key(alternativeSource)&&matches(r.from,r.note):matches(r.from,r.note)||query&&matches(r.to,r.note)).sort((a,b)=>a.priority-b.priority);
    el.innerHTML=back+scope+'<div class="shortage-illustration" aria-hidden="true"><img class="shortage-alchemist" src="./web/assets/shortage-alchemist-pixel.png" alt=""></div>'+(candidates.map(r=>`<article class="shortage-row"><div class="sh-item"><b>${esc(r.from.name)} → ${esc(r.to.name)}</b><small>${esc(r.from.sheet)} · ${esc(r.from.code)} → ${esc(r.to.sheet)} · ${esc(r.to.code)}</small></div><div>候選順序 ${esc(r.priority)}<small>${esc({pending:'待專業確認',confirmed:'已確認',disabled:'停用'}[r.status])}</small></div><div>${esc(r.note)}</div><div class="sh-actions"><button data-sub="${esc(r.id)}">編輯候選</button><button class="secondary" data-history="${esc(r.id)}">查看歷程</button></div></article>`).join('')||(state.substitutions.length?'<p>沒有符合條件的替代設定。</p>':'<p>尚無替代設定。</p>'));
    if(returnFilters)find('#sh-back').onclick=()=>goTab('records');
    all('[data-sub]').forEach(b=>b.onclick=()=>substitute(state.substitutions.find(r=>r.id===b.dataset.sub)));
   }else{
    const result=entries.filter(x=>filter==='all'||(filter==='closed'?!x.open:filter?shortageMetric(x,filter):x.open));
    const visible=result.filter(x=>x.record).sort((a,b)=>Number(b.record.priority==='urgent')-Number(a.record.priority==='urgent'));
    const checks=result.filter(x=>!x.record);
    if(filter==='low'||filter==='arrival')checks.sort((a,b)=>b.row.rate-a.row.rate);
    const criterion={
     unavailable:'庫存總覽的未拆封庫存為 0 瓶。實際供貨狀況請向廠商確認。',
     low:'庫存總覽的缺藥率超過 30%，含本週已訂貨的品項。',
     arrival:'缺藥率超過 30%，且本週有有效訂單（'+weekStart.replaceAll('-','/')+' 至 '+today.replaceAll('-','/')+'）。'
    }[filter];
    const summary=criterion?'<p><strong>'+metricNames[filter]+' · 共 '+result.length+' 項</strong>　'+esc(criterion)+'</p>':'';
    const heading=criterion?'待核對 · '+checks.length+' 項':checks.some(x=>delivery(x.row))?'待核對缺藥與開封量':'待核對開封量';
    const tracking=criterion?'補貨追蹤 · '+visible.length+' 項':'補貨追蹤';
    const tables=section('check',heading,'核對事項',checks.map(checkRow).join(''))+
     section('tracked',tracking,'補貨進度',visible.map(recordRow).join(''));
    el.innerHTML=failed(filter)&&Object.hasOwn(metricNames,filter)?'<p>請重新讀取到貨資料。</p>':
     summary+(tables||'<p>沒有符合條件的紀錄。</p>');
    for(const d of all('[data-section]'))d.ontoggle=()=>{if(d.open)closedSections.delete(d.dataset.section);else closedSections.add(d.dataset.section);};
    all('[data-implicit]').forEach(b=>b.onclick=()=>edit(null,{...item(b.dataset.implicit),arrival:delivery(catalog.get(b.dataset.implicit))}));
    all('[data-edit]').forEach(b=>b.onclick=()=>edit(state.records.find(r=>r.id===b.dataset.edit)));
    for(const kind of ['order','receipt'])all('[data-link-'+kind+']').forEach(b=>b.onclick=()=>showDetail(state.records.find(r=>r.id===b.getAttribute('data-link-'+kind)),(record,detail)=>link(record,kind,detail)));
    all('[data-selected]').forEach(e=>e.onchange=()=>{if(e.checked)selectedIds.add(e.dataset.selected);else selectedIds.delete(e.dataset.selected);updateBatch();});
    for(const action of ['order','receive'])all('[data-'+action+']').forEach(b=>b.onclick=()=>{
     const entry=records.find(x=>x.record.id===b.getAttribute('data-'+action));
     if(!entry||!canLinkNewTransaction(entry))return status('請先核對缺藥狀態並恢復追蹤。');
     const {record,p}=entry;
     if(action==='order'&&isOperationalOrderQa(record.sheet,record.code))return status('驗收專用品項不會加入營運訂貨草稿');
     const quantity=action==='order'?p.toOrder:p.outstanding;
     if(quantity>0)handoff(action,[{...record,quantity}]);
    });
    all('[data-alternatives]').forEach(b=>b.onclick=()=>{
     alternativeSource=state.records.find(r=>r.id===b.dataset.alternatives);
     returnFilters={query,scope,filter};query=filter='';scope={};tab='substitutions';draw();
    });
    all('[data-filter]').forEach(b=>b.setAttribute('aria-pressed',String(filter===b.dataset.filter)));
    updateBatch();
   }
   all('[data-history]').forEach(b=>b.onclick=()=>showDetail({id:b.dataset.history},history));
  }
  pickerChanged();
 }
 function closeOtherPickers(event){
  for(const picker of c.querySelectorAll('.shortage-filters .overview-picker[open]')){
   if(!picker.contains(event.target))picker.open=false;
  }
 }
 // Only refresh while this screen is visible. Background reads may never
 // trigger a sign-in dialog, block a click or supersede an explicit reload.
 const refresh=()=>load({fresh:true,background:true});
 const onSync=()=>load({fresh:true,background:readState==='ready'});
 const win=globalThis.window;
 const stopWatching=win&&watchSupplierCatalog(refresh,win,refresh);
 const timer=win?.setInterval(refresh,60000);
 win?.addEventListener('erp-synced',onSync);
 document.addEventListener?.('click',closeOtherPickers);
 document.addEventListener?.('focusin',closeOtherPickers);
 document.addEventListener?.('visibilitychange',refresh);
 load();
 return()=>{
  alive=false;stopWatching?.();win?.clearInterval(timer);
  win?.removeEventListener('erp-synced',onSync);
  document.removeEventListener?.('click',closeOtherPickers);
  document.removeEventListener?.('focusin',closeOtherPickers);
  document.removeEventListener?.('visibilitychange',refresh);
 };
}
