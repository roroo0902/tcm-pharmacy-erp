import {arrivalResult_} from '../src/arrival-summary.mjs';
import {arrivalIndex,arrivalPercent} from './arrival-fields.mjs';
import {arrivalQuantityPreview} from './arrival-history.mjs';
import {checksFor,checkType,checkTypes} from './inventory-checks.mjs';
import {pendingStyles} from './pending-styles.mjs';

// Match the overview's latest line, including when a new order supersedes
// an older one. Never turn an unconfirmed delivery into a zero.
export function arrivalQueue(groups){
 return [...arrivalIndex(groups)].map(([id,[entry]])=>{
  const {g,line}=entry,{status,rate}=arrivalResult_(entry);
  return {id,g,line,status,mode:rate!==null?'done':status==='待到貨'?'waiting':'pending',
   supplier:g.sheet,name:line.name,code:line.code,search:[g.date,g.id].join(' ')};
 });
}
export function inventoryQueue(rows){
 return rows.filter(row=>row.warning).map(row=>({id:row.id,row,issues:checksFor(row),
  supplier:row.name,name:row.drug,code:row.code,search:row.warning}));
}
export function filterQueue(entries,{mode,issue,supplier,q=''}={}){
 const keyword=q.trim().toLowerCase();
 return entries.filter(r=>(!mode||r.mode===mode)&&(!issue||r.issues?.includes(issue))&&(!supplier||r.supplier===supplier)&&
  (!keyword||[r.name,r.code,r.supplier,r.search].join(' ').toLowerCase().includes(keyword)));
}
export function arrivalDraft(entry,raw){
 return entry.line.edit?arrivalQuantityPreview(entry,raw):{error:'此筆需先核對訂單與進貨配對。'};
}

const glyph=path=>`<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;
const next=glyph('m9 6 6 6-6 6'),prev=glyph('m15 6-6 6 6 6');
const close=glyph('M6 6l12 12M6 18 18 6'),find=glyph('M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 6 6');
const pen=glyph('m4 16 12-12q1-1 2 0l2 2q1 1 0 2L8 20l-5 1zM14 6l4 4M13 20h8');
const check=glyph('m5 12 4 4L19 6');
const truck=glyph('M2 16V5h12v11H8m6-8h4l4 5v3h-2m-6 0h2M4 17a2 2 0 1 0 4 0 2 2 0 0 0-4 0Zm12 0a2 2 0 1 0 4 0 2 2 0 0 0-4 0Z');
const box=glyph('M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4m-9 4v10m-5-16 9 4');
export function pendingBar(overview){
 return `<style>${pendingStyles}</style>${overview?'<b class="pq-label">待處理<small>全藥庫</small></b>':''}
 <button type="button" class="pq-go" data-queue="arrival" aria-haspopup="dialog" disabled>${truck}<span>到貨核對</span><b>…</b>${next}</button>
 ${overview?`<button type="button" class="pq-go" data-queue="stock" aria-haspopup="dialog" disabled>${box}<span>庫存異常</span><b>…</b>${next}</button>`:''}`;
}
export function arrivalForm({g,line},esc){
 const canMatch=g.byItem||!g.autoOrder;
 const title=`<div class="pq-who"><div class="ah-icon${g.sheet.endsWith('複方')?' ah-formula':''}" aria-hidden="true"></div>
  <div><h4>${esc(line.name)}</h4><small>${esc(g.sheet)} · ${esc(line.code)}</small></div></div>
  <div class="pq-order"><span>訂貨日期 <b>${esc(g.date.replaceAll('-','/'))}</b></span><span>訂貨量 <b>${line.quantity} 瓶</b></span></div>`;
 if(!line.edit){
  const {rate,status}=arrivalResult_({g,line});
  const current=rate===null?status:`已收 ${line.received} 瓶 · ${status} ${arrivalPercent(rate)}`;
  return title+`<div class="pq-held"><b>${current}</b><p>${line.decisionId||line.automatic?'此筆已有配對紀錄。更正前，請先在進貨配對中重新開啟。':canMatch?'請核對此訂單的進貨配對後再確認。':'編號、品名或到貨紀錄需要核對，暫停直接修改。'}</p>
   <button type="button" class="pq-action" data-pq-match>${g.byItem?'進貨配對':'查看訂單明細'}${next}</button></div>`;
 }
 const {value,fallback,target}=line.edit;
 return title+`<div class="pq-field"><label for="pq-qty">累計到貨量</label><span>${value==null?'尚未手填':`原填 ${value} 瓶`}</span></div>
 <div class="pq-qty"><button type="button" data-pq-step="-1" aria-label="減少一瓶">−</button>
 <input id="pq-qty" data-pq-qty type="text" inputmode="numeric" autocomplete="off" aria-describedby="pq-note pq-message" placeholder="${esc(fallback??'未填')}" value="${esc(value??'')}"><span>瓶</span>
 <button type="button" data-pq-step="1" aria-label="增加一瓶">＋</button></div>
 <div class="pq-shortcuts"><button type="button" data-pq-set="${line.quantity}">全到 ${line.quantity} 瓶</button><button type="button" data-pq-set="0">未到 0 瓶</button><button type="button" data-pq-set="">清空</button></div>
 <div class="pq-result" aria-live="polite"><span>缺藥標記<b data-pq-status></b></span><span>缺藥量<b data-pq-short></b></span><span title="當筆缺藥率＝缺少瓶數 ÷ 訂購瓶數">缺藥率<b data-pq-rate></b></span></div>
 <p id="pq-note">${target==='M'?`進貨已入帳 ${esc(line.postedReceived??0)} 瓶，與手填量取較大值。<span data-pq-effective></span>`:value==null?'未確認請留白，確定沒收到才填 0。':'清空並儲存可取消手填量。'}核對不會變更庫存。</p>
 <p id="pq-message" role="status"></p>
 <button type="button" class="pq-action" data-pq-save disabled>${check}儲存到貨量</button>`;
}

const modes=[['pending','待核對'],['waiting','待到貨'],['done','已核對']];
const option=(value,text,esc)=>`<option value="${esc(value)}">${esc(text)}</option>`;
export function mountPending(root,bar,esc,{save,match,refresh}){
 const arrival=bar.querySelector('[data-queue="arrival"]'),stock=bar.querySelector('[data-queue="stock"]');
 const dialog=document.createElement('dialog');
 dialog.className='pq-dialog';
 dialog.setAttribute('aria-label','待處理');
 root.append(dialog);
 const el=s=>dialog.querySelector(s);
 let data,inventory,entries=[],filtered=[],snapshot,active,dirty=false,busy=false,held=false,isStock=false;
 let filters={};
 const isMobile=()=>window.matchMedia('(max-width: 730px)').matches;
 const discard=()=>!busy&&(!dirty||window.confirm('尚未儲存到貨量，確定放棄修改？'));
 function updateArrival(state,loading=false){
  data=state;
  arrival.disabled=!data||loading;
  arrival.querySelector('b').textContent=state?String(arrivalQueue(data.groups).filter(x=>x.mode==='pending').length):loading?'…':'—';
  if(!dialog.open||isStock||busy||loading||held||!snapshot||snapshot.revision===data?.revision)return;
  // Keep the exact draft visible, but never rebase a manual value implicitly.
  if(dirty)lock('到貨資料已變更，請重新讀取核對。');
  else if(data)openArrival({id:active?.id,filters,detail:dialog.classList.contains('pq-detail')});
  else lock('讀取未完成，請關閉並重新同步。');
 }
 function updateStock(scope,edit){
  if(!stock)return;
  const rows=inventoryQueue(scope.all);
  const unchanged=inventory&&inventory.partial===scope.partial&&rows.length===inventory.rows.length&&
   rows.every(({row:r},i)=>{
    const prev=inventory.rows[i].row;
    return r.id===prev.id&&r.code===prev.code&&r.drug===prev.drug&&r.name===prev.name&&r.warning===prev.warning&&r.stockRaw===prev.stockRaw;
   });
  inventory={rows,edit,partial:scope.partial};
  stock.disabled=!rows.length&&scope.partial;
  stock.querySelector('b').textContent=scope.partial?'…':String(rows.length);
  if(dialog.open&&isStock&&!unchanged){
   entries=rows;
   const scroll=el('.pq-list').scrollTop;
   renderList();
   el('.pq-list').scrollTop=scroll;
  }
 }
 function lock(message){
  held=true;
  for(const control of dialog.querySelectorAll('.pq-body input,.pq-body button,.pq-body select'))control.disabled=true;
  const messageBox=el('#pq-message')?.offsetWidth?el('#pq-message'):el('.pq-flash');
  messageBox.textContent=message;
  messageBox.classList.add('pq-error');
  const reload=el('[data-pq-reload]');
  reload.hidden=!data;
  reload.disabled=false;
  el('[data-pq-close]').disabled=false;
  if(messageBox.id)messageBox.scrollIntoView({block:'nearest'});
 }
 function shell(){
  dirty=busy=held=false;active=null;
  const title=isStock?'庫存異常':'到貨核對';
  const sheets=[...new Set(entries.map(r=>r.supplier))].sort((a,b)=>a.localeCompare(b,'zh-TW'));
  dialog.setAttribute('aria-label',title);
  dialog.classList.toggle('pq-stock',isStock);
  dialog.classList.remove('pq-detail','pq-busy');
  dialog.innerHTML=`<div class="pq-top"><h3>${isStock?box:truck}${title}</h3>
    <span>${isStock?'直接修正庫存或編號':'依各品項最新訂單核對'}</span>
    ${isStock?'':'<button type="button" data-pq-advanced>進貨配對</button>'}
    <button type="button" data-pq-close aria-label="關閉清單">${close}</button></div>
   <div class="pq-flash" role="status"></div>
   <div class="pq-body">
    <div class="pq-browser">
     ${isStock?'':'<div class="pq-modes" role="group" aria-label="核對狀態"></div>'}
     <div class="pq-tools"><label>${find}<input type="search" data-pq-q placeholder="藥名、編號${isStock?'':'或日期'}" aria-label="搜尋待處理品項"></label>
     <select data-pq-supplier aria-label="篩選廠商與類別"><option value="">全部廠商</option>${sheets.map(s=>option(s,s,esc)).join('')}</select>
     ${isStock?`<select data-pq-issue aria-label="篩選異常"><option value="">全部異常</option>${checkTypes.map(t=>option(t.key,t.label,esc)).join('')}</select>`:''}</div>
     <div class="pq-caption"><span data-pq-count></span><span>${isStock?'點選品項即可修正':'點選品項填寫到貨量'}</span></div>
     <div class="pq-list" role="group" aria-label="待處理品項"></div>
    </div>
    ${isStock?'':`<div class="pq-editor"><button type="button" data-pq-back>${prev}返回清單</button><div class="pq-form"></div></div>`}
   </div><button type="button" data-pq-reload hidden>重新讀取</button>`;
  el('[data-pq-q]').value=filters.q||'';
  el('[data-pq-supplier]').value=filters.supplier||'';
  if(!el('[data-pq-supplier]').value)filters.supplier='';
  if(isStock)el('[data-pq-issue]').value=filters.issue||'';
  if(!dialog.open)dialog.showModal();
  dialog.scrollTop=0;
 }
 function openInventory(){
  if(!inventory||busy)return;
  isStock=true;filters={};entries=inventory.rows;shell();renderList();
 }
 function openArrival(options={}){
  if(!data||busy)return;
  const {id,filters:previous,message}=options;
  snapshot=data;isStock=false;entries=arrivalQueue(snapshot.groups);
  const target=id&&entries.find(x=>x.id===id);
  filters={mode:target?.mode||entries.find(x=>x.mode==='pending')?.mode||entries.find(x=>x.mode==='waiting')?.mode||'done',...previous};
  shell();renderList(target?.id);
  if(message)el('.pq-flash').textContent=message;
  if(id&&active?.id===id){
   if(options.detail)dialog.classList.add('pq-detail');
   el('[aria-current="true"]')?.scrollIntoView({block:'nearest'});
  }
 }
 function renderList(id){
  if(isStock)el('.pq-flash').textContent=inventory.partial?'部分資料尚未同步，請先核對資料狀態。':'';
  else el('.pq-modes').innerHTML=modes.map(([k,label])=>
    `<button type="button" data-pq-mode="${k}" aria-pressed="${filters.mode===k}">${label} <b>${entries.filter(x=>x.mode===k).length}</b></button>`).join('');
  filtered=filterQueue(entries,filters);
  el('[data-pq-count]').textContent='共 '+filtered.length+' 項';
  const list=el('.pq-list');
  list.innerHTML=filtered.map((r,i)=>{
   const label=isStock?r.issues.map(k=>`<span class="pq-issue pq-${k}">${checkType(k).label}</span>`).join(''):
    `<small>${esc(r.g.date.replaceAll('-','/'))}</small><b>${r.mode==='done'?esc(r.status):'訂 '+r.line.quantity+' 瓶'}</b>`;
   return `<button type="button" data-pq-row="${i}"${isStock?' aria-haspopup="dialog"':''}>
     <span class="pq-name"><b>${esc(r.name)}</b><small>${esc(r.supplier)} · ${esc(r.code||'無編號')}</small></span>
     <span class="pq-meta">${label}</span>
     ${isStock?`<span class="pq-edit">${pen}修改</span>`:next}</button>`;
  }).join('')||'<div class="pq-empty">沒有符合條件的品項</div>';
  list.scrollTop=0;
  if(!isStock)select(filtered.find(r=>r.id===id)||filtered[0]);
 }
 function select(entry,detail=false){
  active=entry;dirty=false;
  for(const b of dialog.querySelectorAll('[data-pq-row]'))b.setAttribute('aria-current',String(filtered[Number(b.dataset.pqRow)]===entry));
  const form=el('.pq-form');
  form.innerHTML=entry?arrivalForm(entry,esc):'<div class="pq-empty">請切換核對狀態或調整搜尋條件</div>';
  dialog.classList.toggle('pq-detail',detail);
  el('.pq-editor').scrollTop=0;
  if(el('[data-pq-qty]'))preview();
 }
 function preview(){
  const input=el('[data-pq-qty]'),p=arrivalDraft(active,input.value);
  const set=(key,v)=>el('[data-pq-'+key+']').textContent=v;
  set('status',p.status);set('short',p.short==null?'—':p.short+' 瓶');set('rate',p.rate==null?'—':arrivalPercent(p.rate));
  const result=el('.pq-result');
  result.dataset.tone=p.rate==null?'neutral':p.rate?'short':'full';
  const effective=el('[data-pq-effective]');
  if(effective)effective.textContent=p.effective==null?'清空可恢復自動比對。':'目前採計 '+p.effective+' 瓶。';
  const warning=p.item?.value>active.line.quantity;
  const message=p.error||(warning?'超過訂貨量，請再確認。':p.item?.value==='clear'?'將取消手填的到貨量。':p.item?'預覽中，尚未儲存。':'');
  input.setAttribute('aria-invalid',String(!!p.error));
  el('#pq-message').textContent=message;el('#pq-message').classList.toggle('pq-error',!!p.error||warning);
  el('[data-pq-save]').disabled=!p.item||busy||held;
  for(const b of dialog.querySelectorAll('[data-pq-step]')){
   const n=Number(input.value||active.line.edit.fallback||0)+Number(b.dataset.pqStep);
   b.disabled=!!p.error||n<0||n>999999999999999||busy||held;
  }
  dirty=!!(p.item||p.error);
  return p.item;
 }

 async function submit(){
  const item=preview();
  if(!item||busy||held)return;
  if(snapshot.revision!==data?.revision)return lock('到貨資料已變更，請重新讀取核對。');
  const {name,code,supplier,id,line}=active;
  if(item.value>line.quantity&&!window.confirm('填入的到貨量超過訂購的 '+line.quantity+' 瓶，確定儲存？'))return;
  const offset=el('.pq-list').scrollTop,pos=filtered.indexOf(active);
  busy=true;dialog.classList.add('pq-busy');
  for(const control of dialog.querySelectorAll('button,input,select'))control.disabled=true;
  el('#pq-message').textContent='正在儲存並讀回核對…';
  try{
   const result=await save(snapshot,[item]);
   if(!dialog.isConnected||!result)return;
   const {fresh,verified}=result;
   busy=false;
   const confirmed=arrivalQueue(fresh.groups).find(x=>x.id===id);
   const rate=confirmed?arrivalResult_(confirmed).rate:null;
   const outcome=rate===null?'待核對':'實收 '+confirmed.line.received+'／'+line.quantity+' 瓶 · 缺藥率 '+arrivalPercent(rate);
   const notice=verified.includes('勿重送')?verified:'已儲存並核對';
   const message=notice+'　'+supplier+' · '+name+' '+code+'　'+outcome+'，庫存不變。';
   const available=filterQueue(arrivalQueue(fresh.groups),filters);
   const selectId=available.find(x=>x.id===id)?.id||available[Math.min(pos,available.length-1)]?.id;
   openArrival({id:selectId,filters,message});
   el('.pq-list').scrollTop=offset;
   if(!isMobile())el('[aria-current="true"]')?.scrollIntoView({block:'nearest'});
  }catch(e){
   dirty=false;busy=false;
   lock(e.message||'尚未確認結果，請重讀，勿重複提交。');
  }finally{busy=false;dialog.classList.remove('pq-busy');}
 }
 function changeFilters(){
  const q=el('[data-pq-q]'),supplier=el('[data-pq-supplier]'),issue=el('[data-pq-issue]');
  if(!discard()){
   q.value=filters.q||'';supplier.value=filters.supplier||'';
   return;
  }
  filters={...filters,q:q.value,supplier:supplier.value,issue:issue?.value};
  el('.pq-flash').textContent='';
  renderList();
 }
 async function reload(){
  if(!discard())return;
  busy=true;
  el('[data-pq-reload]').disabled=true;
  const detail=dialog.classList.contains('pq-detail');
  const fresh=await refresh();
  busy=false;
  if(!dialog.isConnected)return;
  if(fresh)openArrival({id:active?.id,filters,detail});
  else lock('讀取未完成，請關閉並重新同步。');
 }
 dialog.addEventListener('cancel',e=>{if(!discard())e.preventDefault();});
 dialog.addEventListener('input',e=>{
  if(busy||held||e.isComposing)return;
  if(e.target.matches('[data-pq-qty]'))preview();
  if(e.target.matches('[data-pq-q]'))changeFilters();
 });
 dialog.addEventListener('change',e=>{
  if(!busy&&!held&&e.target.matches('select'))changeFilters();
 });
 dialog.addEventListener('click',e=>{
  const b=e.target.closest('button');
  if(!b||busy||b.disabled)return;
  const d=b.dataset;
  if('pqClose' in d){if(discard())dialog.close();return;}
  if('pqReload' in d)return reload();
  if(held)return;
  if('pqRow' in d){
   const entry=filtered[Number(d.pqRow)];
   if(isStock)return inventory.edit(entry.row.id,()=>filterQueue(inventory.rows,filters).map(x=>x.row));
   if(active!==entry&&!discard())return;
   if(active!==entry)select(entry,true);
   else dialog.classList.add('pq-detail');
   if(isMobile())el('[data-pq-back]').focus({preventScroll:true});
  }else if('pqMode' in d){
   if(filters.mode===d.pqMode||!discard())return;
   filters.mode=d.pqMode;el('.pq-flash').textContent='';renderList();
   el('[aria-pressed="true"]').focus({preventScroll:true});
  }else if('pqBack' in d){
   if(!discard())return;
   select(active);el('[aria-current="true"]')?.focus({preventScroll:true});
  }else if('pqSet' in d||'pqStep' in d){
   const input=el('[data-pq-qty]');
   input.value=d.pqSet??String(Number(input.value||active.line.edit.fallback||0)+Number(d.pqStep));
   preview();
  }else if('pqSave' in d)return submit();
  else if('pqMatch' in d||'pqAdvanced' in d){
   if(!discard())return;
   dialog.close();match('pqMatch' in d?active:null);
  }
 });
 arrival.onclick=()=>openArrival();
 if(stock)stock.onclick=openInventory;
 return {updateArrival,updateStock,openArrival,stop(){dialog.remove();}};
}
