import {bindArrivalEditor} from './arrival-editor.mjs';
import {arrivalHistory,arrivalHistoryStyles,columnDetail,arrivalQuantitiesMatch} from './arrival-history.mjs';
import {mountPending,pendingBar} from './pending-review.mjs';
import {arrivalResult_} from '../src/arrival-summary.mjs';
import {arrivalPercent,arrivalCell,arrivalDefaults,arrivalFields,arrivalIndex,arrivalSource,arrivalQuantityWarning} from './arrival-fields.mjs';
import {showLegacyArrivals} from './legacy-arrivals.mjs';
import {runDirect} from './direct-sync.mjs?v=release20261120r1';
import {markCatalogWrite} from './catalog-events.mjs';

// K/L may already have changed even if the server reply was interrupted.
async function writeArrivals(operation,input){
 try{return await runDirect(operation,input,undefined,{fresh:true});}
 finally{markCatalogWrite();}
}

export function mountArrivals(root,anchor,esc,{rows,redraw,scope,review=false,photo=false,editable=false}={}){
 let index=null,data,applied=[],seq=0,alive=true,saving=false,failed=false;
 const bar=document.createElement('div'),dialog=document.createElement('dialog');
 bar.className=redraw?'ar-bar pq-overview':'ar-bar';dialog.className='ar-dialog';
 dialog.setAttribute('aria-label','訂貨與到貨核對');
 bar.innerHTML=`<style>
 .ar-bar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:8px 0;color:#4b6277;font-size:13px}
 .ar-bar button{padding:5px 11px;min-height:33px}
 #content button.ar-cell{--ar-ink:#384d63;--ar-wash:#f1f4f7;--ar-edge:#b5c5cd;display:inline-block;vertical-align:middle;max-width:100%;width:auto;min-width:36px;min-height:32px;padding:4px 7px;background:var(--ar-wash);color:var(--ar-ink);border:1px solid var(--ar-edge);border-radius:6px;font:inherit;font-size:clamp(12px,.92em,15px);line-height:1.3;font-weight:600;white-space:normal;box-shadow:none;text-shadow:none;cursor:pointer}
 #content button.ar-none{--ar-ink:#97291e;--ar-wash:#fff0e9;--ar-edge:#e6afa0}
 #content button.ar-part{--ar-ink:#824406;--ar-wash:#fff1d2;--ar-edge:#e0bd76}
 #content button.ar-wait{--ar-ink:#1f507b;--ar-wash:#e9f3ff;--ar-edge:#9cbedc}
 #content button.ar-full{--ar-ink:#165b44;--ar-wash:#edf8ef;--ar-edge:#93c7b0}
 #content button.ar-cell:hover,#content button.ar-cell:focus-visible{border-color:currentColor;outline:2px solid var(--ar-edge);outline-offset:1px;transform:none}
 #content .ar-dialog .ah-targets{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:5px}
 #content .ar-dialog .ah-open{font-size:13px;display:inline-flex;align-items:center;gap:4px;min-height:32px;padding:2px 8px;color:#1a5277;border:1px solid #acc4d2;border-radius:5px;background:white;text-decoration:none;white-space:nowrap}
 #content .ar-dialog .ah-open:hover{border-color:#1a5277;text-decoration:underline}
 #content .ar-dialog [data-save-qty]:enabled{background:#1e4564;color:#fff;border:1px solid #132f48}
 @media(max-width:620px){#content button.ar-cell{padding:5px 7px;min-height:36px;font-size:14px}}
 .ar-dialog{box-sizing:border-box;width:min(650px,95vw);max-height:88dvh;overflow:auto;background:#fffaf0;color:#173553;border:4px double #b18a45;padding:clamp(12px,3vw,24px);border-radius:8px;overflow-wrap:anywhere}
 .ar-dialog::backdrop{background:#0b223b96}
 #content .ar-dialog :is(h3,label,label span){color:#173553!important;text-shadow:none!important}
 #content .ar-dialog h3{margin:0 0 10px;font-size:1.12rem}
 #content .ar-dialog [data-save]{color:#172f48;background:#eed396;border:1px solid #b18539}.ar-dialog p{margin:9px 0;line-height:1.6}
 .ar-dialog select{width:100%;max-width:100%;font-size:14px}
 .ar-dialog .ar-row{padding:10px 4px;border-bottom:1px solid #e4d4af;display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap}
 .ar-dialog .ar-row label{display:flex;gap:6px;align-items:center;justify-content:space-between;width:100%;font-size:13px}
 .ar-dialog .ar-row input{width:76px;min-height:36px;padding:4px;text-align:center}
 .ar-dialog footer{display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap;background:#fffaf0;padding:12px 0;position:sticky;bottom:-12px}
 .ar-dialog small{display:block;color:#546574}.ar-dialog strong{color:#994711}
 .ar-bar button[hidden]{display:none!important}
 ${arrivalHistoryStyles}
 </style>${pendingBar(!!redraw)}<span role="status"></span><button type="button" class="secondary" data-refresh-arrivals>${review?'到貨明細':'更新缺藥率'}</button>`;
 anchor.after(bar);root.append(dialog);
 const info=bar.querySelector('[role=status]'),button=bar.querySelector('[data-refresh-arrivals]');
 const pending=mountPending(root,bar,esc,{save:saveQuantities,refresh,match:entry=>{
  if(entry&&!entry.g.byItem)choose(entry.g);
  else oldOrders(entry);
 }});
 function apply(list){
  applied=list;
  for(const r of list)Object.assign(r,failed?{stockout:'讀取失敗',shortage:'',arrivalKey:'',rate:null}:arrivalFields(index,r));
  return list;
 }
 function paint(){
  if(rows){
   const map=new Map(apply(rows()).map(r=>[r.id,r]));
   for(const el of root.querySelectorAll('[data-arrival-cell]')){
    const row=map.get(el.dataset.arrivalCell);
    if(row)el.innerHTML=arrivalCell(row,esc);
   }
  }
  redraw?.();
 }
 async function refresh(open=false,check=null,rebuild=false){
  if(!alive||saving==='quantities'&&!check)return;
  const ticket=++seq;
  info.textContent='正在比對訂貨及進貨…';button.disabled=true;
  pending.updateArrival(data,true);
  try{
   const state=rebuild?await writeArrivals('syncArrivals',null):await runDirect('readArrivals',null,undefined,{fresh:true});
   if(!alive||ticket!==seq)return;
   if(!state?.revision||!Array.isArray(state.groups))throw Error('請重新整理網頁');
   if(check?.kind==='legacy'){
    for(const x of check.items){
     const l=state.groups.find(g=>g.key===x.key)?.lines.find(line=>line.code===x.code);
     if(!l||l.decisionId!==check.operationId||!!l.confirmed!==(x.mode!=='reopen')||l.received!==(x.paper??x.used.reduce((n,p)=>n+p[1],0)))throw Error('舊單核對結果待確認，請重新讀取');
    }
   }else if(check&&check.kind!=='quantities'&&!state.groups.some(g=>g.key===check.key&&g.revision===check.operationId&&g.closed===(check.kind==='close')&&
    (check.kind!=='missing'||g.noDelivery||g.autoReceived)))throw Error('到貨狀態待確認，請重新讀取');
   failed=false;data=state;index=arrivalIndex(state.groups);paint();
   const notice={close:'已結單並更新缺藥率。',open:state.groups.some(g=>g.key===check?.key&&g.autoOrder)?'已取消手動標記並重新計算。':'已重新開啟，可修正配對。',missing:'已記錄整批未到。後續進貨會自動重算。'};
   info.textContent=check?.kind==='legacy'?'已更新並讀回 '+check.items.length+' 項舊單，庫存未變動。':
    check?.kind==='quantities'?'正在核對到貨量…':check?notice[check.kind]:redraw?'':editable?'點缺藥標記也能逐筆核對，庫存不變。':'新單進貨入帳後自動更新 K、L 欄。核對到貨量不會增加庫存。';
   if(open)choose();
   return state;
  }catch(e){
   if(alive&&seq===ticket){data=null;index=null;failed=true;paint();info.textContent='到貨核對未完成，請重讀。'+e.message;}
  }finally{if(alive&&seq===ticket){button.disabled=false;pending.updateArrival(data);}}
 }
 function show(content,label='訂貨與到貨核對'){
  dialog.setAttribute('aria-label',label);
  dialog.oncancel=null;
  dialog.innerHTML=content+'<footer><button type="button" class="secondary" data-back>關閉</button></footer>';
  dialog.querySelector('[data-back]').onclick=()=>dialog.close();
  if(!dialog.open)dialog.showModal();
  dialog.scrollTop=0;
 }
 const ident=id=>esc(id.slice(-8));
 function describe(g,line){
  const {status,rate}=arrivalResult_({g,line});
  return rate===null?status:status+' '+arrivalPercent(rate);
 }
 function history(event){
  const b=event.target.closest?.('[data-arrival-history]');if(!b||!index)return;
  showHistory(b.dataset.arrivalHistory,b.dataset.arrivalName);
 }
 function showHistory(key,name,message=''){
  const list=index?.get(key)?.filter(x=>x.line.name===name).slice(0,10);
  if(!list?.length)return;
  const snapshot=data,canEdit=editable&&list.some(x=>x.line.edit);
  const offset=dialog.querySelector('.ah-scroll')?.scrollTop||0;
  show(arrivalHistory(list,esc,canEdit),name+' · 訂貨與到貨紀錄');
  if(!canEdit){
   if(editable)dialog.querySelector('.ah-title').insertAdjacentHTML('afterend','<div class="ah-guide">這些紀錄目前僅供查閱。已結單或配對待確認的項目，請至進貨登錄核對。</div>');
   return;
  }
  const matches=applied.filter(x=>x.arrivalKey===key&&x.drug===name);
  const url=matches.length===1?arrivalSource(list[0],matches[0],snapshot.manualUrl):'';
  if(url)dialog.querySelector('.ah-targets').insertAdjacentHTML('beforeend',
    `<a class="ah-open" href="${esc(url)}" target="_blank" rel="noopener noreferrer">前往原表 ${esc(url.split('&range=')[1])} ↗</a>`);
  bindArrivalEditor(dialog,list,async items=>{
   const saved=await saveQuantities(snapshot,items);
   if(saved)showHistory(key,name,saved.verified);
  },message);
  if(message){
   dialog.querySelector('.ah-scroll').scrollTop=offset;
   dialog.querySelector('[data-back]').focus({preventScroll:true});
  }
 }
 async function saveQuantities(snapshot,items){
   if(saving)throw Error('另一筆正在儲存，請稍後重新核對。');
   const input={kind:'quantities',revision:snapshot.revision,operationId:'AR-'+crypto.randomUUID(),items};
   saving='quantities';button.disabled=true;seq++;
   info.textContent='正在儲存到貨量並重新核對…';
   try{
    let problem='';
    try{await writeArrivals('saveArrival',input);}
    catch(e){problem=e.message;}
    if(!alive)return;
    const fresh=await refresh(false,input);
    if(!alive)return;
    if(!fresh||!arrivalQuantitiesMatch(fresh.groups,items)){
     const warning=arrivalQuantityWarning(problem,!!fresh);
     info.textContent=warning;
     throw Error(warning);
    }
    const verified=problem?'已讀回相同到貨量，請勿重送。':'已儲存並核對 '+items.length+' 筆。';
    info.textContent=verified+'庫存未變動。';
    return {fresh,verified};
   }finally{saving=false;if(alive)button.disabled=false;}
 }
 async function submit(state,decision){
  if(saving)return;
  const input={...decision,revision:state.revision,operationId:'AR-'+crypto.randomUUID()};
  saving=true;button.disabled=true;pending.updateArrival(data,true);
  dialog.close();info.textContent='正在儲存並讀回到貨狀態…';
  try{
   await writeArrivals('saveArrival',input);
   if(alive)await refresh(false,input);
  }catch(e){if(alive){await refresh();info.textContent='請重新核對結單狀態，勿重複提交。'+e.message;}}
  finally{saving=false;if(alive){button.disabled=false;pending.updateArrival(data);}}
 }
 function oldOrders(focus){
  const state=data;
  showLegacyArrivals({dialog,state,show,esc,focus,correct:id=>pending.openArrival({id,detail:true}),submit:decision=>submit(state,decision)});
 }
 function choose(focus){
  const state=data,filter=focus?[focus.sheet]:scope?.()||[],available=state.groups.filter(g=>!filter.length||filter.includes(g.sheet));
  const all=available.filter(g=>!g.byItem);
  const pending=all.filter(g=>!g.closed&&!g.autoOrder),closed=all.filter(g=>g.closed&&!g.autoOrder),automatic=all.filter(g=>g.autoOrder);
  const tag=g=>g.noDelivery&&!g.autoReceived?'整批未到':g.closed?'已結單':g.review||g.lines.some(l=>l.review)?'待核對':g.autoReceived?
   (g.lines.every(l=>l.received>=l.quantity)?'到齊':'尚未到齊'):g.lines.some(l=>l.columnReceived===0)?'有品項未到':g.autoOrder?'待到貨':'待確認';
  const option=g=>'<option value="'+state.groups.indexOf(g)+'">'+esc(g.date)+' '+esc(g.sheet)+' · '+ident(g.id)+' · '+g.lines.length+' 項（'+tag(g)+'）</option>';
  const section=(label,items)=>items.length?'<optgroup label="'+label+'">'+items.map(option).join('')+'</optgroup>':'';
  show('<h3>到貨明細 · '+esc(filter.join('、')||'所有廠商')+'</h3>'+(!all.length?'<p>目前沒有新訂單。新單進貨入帳後會自動更新缺藥率。歷史訂單可查看「到貨核對」。</p>':
   '<select aria-label="選擇訂貨單"><option value="">選擇訂貨單</option>'+section('新單自動比對',automatic)+section('待確認',pending)+section('已結單',closed)+'</select><div data-detail></div>'));
  if(!all.length)return;
  const select=dialog.querySelector('select'),detail=dialog.querySelector('[data-detail]'),footer=dialog.querySelector('footer');
  function render(){
   footer.querySelector('[data-save]')?.remove();
   const g=state.groups[select.value];detail.innerHTML='';if(!g)return;
   if(g.autoOrder){
    const reset=g.noDelivery||g.closed||g.review;
    const mismatch=g.lines.some(l=>l.review);
    const help=g.lines.some(l=>l.columnInvalid)?'請檢查原表 M 欄的整瓶數、藥名與編號。':
     mismatch?'有編號相同但藥名不同的紀錄，請先檢查交易紀錄。':
     g.noDelivery&&!g.autoReceived?'已標記整批未到。後續有進貨會自動重算。':
     g.lines.some(l=>Number.isSafeInteger(l.columnReceived))?'M 欄是整張訂單的累計實收，與網站進貨取較大值，不重複相加。清空 M 欄可恢復網站結果。':
     g.autoReceived?'已依實收自動計算。分批到貨會累加，超收算到齊。':
     '尚未比對到進貨。正常等貨請留在待到貨，確定這批全沒送才標記。';
    detail.innerHTML='<p>'+esc(g.date)+'　'+esc(g.sheet)+' · '+ident(g.id)+'</p><p>'+help+'</p>'+
     g.lines.map(l=>'<div class="ar-row"><span><b>'+esc(l.code)+'　'+esc(l.name)+'</b><small>訂 '+l.quantity+' 瓶'+(l.confirmed?' · 實收 '+l.received+' 瓶':'')+'</small>'+(columnDetail(l)?'<small>'+esc(columnDetail(l))+'</small>':'')+'</span><strong>'+describe(g,l)+'</strong>'+
      l.choices.map(c=>'<small>進貨 '+esc(c.date)+' · '+ident(c.id)+'　'+c.quantity+' 瓶</small>').join('')+'</div>').join('');
    if(!reset&&(g.autoReceived||mismatch))return;
    const mark=document.createElement('button');
    mark.type='button';mark.dataset.save='1';mark.className='secondary';
    mark.textContent=reset?'取消手動標記':'標記整批未到';
    mark.onclick=()=>{
     if(saving||!window.confirm(g.sheet+' '+g.date+'（'+g.lines.length+' 項）'+(reset?'將恢復自動計算，確認取消標記？':'全部未收到？這些品項將顯示缺藥 100%，庫存不變。')))return;
     return submit(state,{key:g.key,kind:reset?'open':'missing',used:[]});
    };
    footer.append(mark);return;
   }
   const done=g.closed,kind=done?'open':'close';
   const save=document.createElement('button');save.type='button';save.dataset.save='1';save.textContent=done?'重新開啟':'本次到貨完成';footer.append(save);
   detail.innerHTML='<p>'+esc(g.date)+'　'+esc(g.sheet)+' · '+ident(g.id)+'</p>'+
    (done?'<p>重新開啟後可修正配對，這次暫不列入缺藥率。</p>':'<p>僅比對已入帳的進貨。分批到貨請等最後一批。<strong>結單時，未配對的品項視為缺藥。</strong></p>')+
    g.lines.map((l,i)=>{
     const defaults=arrivalDefaults(l);
     return `<div class="ar-row"><b>${esc(l.code)}　${esc(l.name)}</b><span>訂 ${l.quantity} 瓶 · <strong data-count></strong></span>`+
      l.choices.map((c,j)=>done?'<small>進貨 '+esc(c.date)+' · '+ident(c.id)+'　'+c.quantity+' 瓶</small>':
       `<label><span>${esc(c.date)} · ${ident(c.id)}（可配 ${c.quantity}）${c.ambiguous?'<strong>多筆可能，請核對</strong>':''}</span><input type="number" min="0" max="${c.quantity}" step="1" required inputmode="numeric" value="${defaults[j]}" aria-label="${esc(l.name)} 配對瓶數"></label>`).join('')+'</div>';
    }).join('')+'<p role="status"></p>';
   const note=detail.querySelector('[role="status"]');
   function totals(){
    let invalid=false,short=0,used=[];
    detail.querySelectorAll('.ar-row').forEach((el,i)=>{
     const l=g.lines[i];let n=done?l.received:0;
     el.querySelectorAll('input').forEach((box,j)=>{
      if(!box.validity.valid)invalid=true;
      const qty=Number(box.value);n+=qty;
      if(qty)used.push([l.code,l.choices[j].id,qty]);
     });
     if(n>l.quantity)invalid=true;
     if(n<l.quantity)short++;
     el.querySelector('[data-count]').textContent='到 '+n+' 瓶 · '+(n>l.quantity?'超過訂量':describe({closed:true},{quantity:l.quantity,received:n}));
    });
    note.textContent=invalid?'請核對配對數量，不可超過訂量或進貨量。':g.lines.length+' 項，'+short+' 項未到齊。結單不會再次入庫。';
    save.disabled=invalid;
    return used;
   }
   detail.oninput=totals;totals();
   save.onclick=async()=>{
    if(saving)return;
    const used=totals();if(save.disabled)return;
    if(!done&&(g.legacy||g.review||used.length===0||g.lines.some(l=>l.choices.some(c=>c.ambiguous)))&&!window.confirm('請確認配對內容。未分配的品項將視為未到貨，確定結單？'))return;
    return submit(state,{kind,used,key:g.key});
   };
  }
  select.onchange=render;
  const recent=pending.filter(g=>!g.legacy&&!g.review);
  const first=focus||automatic[0]||(recent.length===1?recent[0]:null);
  if(first){select.value=String(state.groups.indexOf(first));render();}
 }
 const sync=()=>{if(!saving)refresh();};
 button.onclick=()=>refresh(review,null,!review);
 root.addEventListener('click',history);
 window.addEventListener('erp-synced',sync);
 if(photo)info.textContent='AI 進貨入帳後自動更新新單的缺藥狀態和缺藥率。';
 else if(!redraw)refresh();
 return {apply,refresh,updateStock:pending.updateStock,stop(){alive=false;seq++;pending.stop();dialog.close();dialog.remove();root.removeEventListener('click',history);window.removeEventListener('erp-synced',sync);}};
}
