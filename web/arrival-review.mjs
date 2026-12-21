import {arrivalResult_,arrivalLegacyRows_} from '../src/arrival-summary.mjs';
import {arrivalPercent,arrivalCell,arrivalDefaults,arrivalFields,arrivalIndex} from './arrival-fields.mjs';
import {showLegacyArrivals} from './legacy-arrivals.mjs';
import {runDirect} from './direct-sync.mjs?v=release20261120r1';
import {markCatalogWrite} from './catalog-events.mjs';

// K/L may already have changed even if the server reply was interrupted.
async function writeArrivals(operation,input){
 try{return await runDirect(operation,input,undefined,{fresh:true});}
 finally{markCatalogWrite();}
}

export function mountArrivals(root,anchor,esc,{rows,redraw,scope,review=false,photo=false}={}){
 let index=null,data,seq=0,alive=true,saving=false,failed=false;
 const bar=document.createElement('div'),dialog=document.createElement('dialog');
 bar.className='ar-bar';dialog.className='ar-dialog';
 dialog.setAttribute('aria-label','訂貨與到貨核對');
 bar.innerHTML=`<style>
 .ar-bar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:8px 0;color:#4b6277;font-size:13px}
 .ar-bar button{padding:5px 11px;min-height:33px}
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
 </style><span role="status"></span><button type="button" class="secondary">${review?'核對到貨／結單':'更新缺藥率'}</button>${review?'<button type="button" class="secondary" data-legacy hidden>舊單核對</button>':''}`;
 anchor.after(bar);root.append(dialog);
 const info=bar.querySelector('span'),button=bar.querySelector('button');
 const legacy=review?bar.querySelector('[data-legacy]'):null;
 function apply(list){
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
  if(!alive)return;
  const ticket=++seq;
  info.textContent='正在比對訂貨及進貨…';button.disabled=true;
  if(legacy)legacy.disabled=true;
  try{
   const state=rebuild?await writeArrivals('syncArrivals',null):await runDirect('readArrivals',null,undefined,{fresh:true});
   if(!alive||ticket!==seq)return;
   if(!state?.revision||!Array.isArray(state.groups))throw Error('請重新整理網頁');
   if(check?.kind==='legacy'){
    for(const x of check.items){
     const l=state.groups.find(g=>g.key===x.key)?.lines.find(line=>line.code===x.code);
     if(!l||l.decisionId!==check.operationId||!!l.confirmed!==(x.mode!=='reopen')||l.received!==(x.paper??x.used.reduce((n,p)=>n+p[1],0)))throw Error('舊單核對結果待確認，請重新讀取');
    }
   }else if(check&&!state.groups.some(g=>g.key===check.key&&g.revision===check.operationId&&g.closed===(check.kind==='close')))throw Error('結單結果待確認，請重新核對');
   failed=false;data=state;index=arrivalIndex(state.groups);paint();
   if(legacy){
    const old=arrivalLegacyRows_(state.groups);
    legacy.hidden=!old.length;
    legacy.textContent='舊單核對（待核 '+old.filter(x=>!x.line.confirmed).length+' 項）';
   }
   info.textContent=check?.kind==='legacy'?'已更新並讀回 '+check.items.length+' 項舊單，庫存未變動。':check?(check.kind==='close'?'已結單並更新缺藥率。':'已重新開啟，缺藥率暫時留白。'):review?'最後一批入帳後，再核對到貨。':'當筆缺藥率＝缺少瓶數 ÷ 訂購瓶數。點比例可查明細。';
   if(open==='legacy')oldOrders();
   else if(open)choose();
  }catch(e){
   if(alive&&seq===ticket){data=null;index=null;failed=true;paint();info.textContent='到貨核對未完成，請重讀。'+e.message;}
  }finally{if(alive&&seq===ticket){button.disabled=false;if(legacy)legacy.disabled=false;}}
 }
 function show(content){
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
  const list=index.get(b.dataset.arrivalHistory)?.filter(x=>x.line.name===b.dataset.arrivalName);
  if(!list?.length)return;
  show('<h3>'+esc(b.dataset.arrivalName)+' · 訂貨與到貨紀錄</h3><p>'+esc(list[0].g.sheet)+' ／ '+esc(list[0].line.code)+' · 依最新有效訂單顯示。分批到貨合併計算，結單前不計缺藥率。</p>'+
   list.map(({g,line})=>{
    const done=g.closed||line.confirmed;
    const origin=line.confirmed?(line.sheetConfirmed?' · 舊單實收 E'+line.sheetRow:line.automatic?' · 自動配對':line.paper?' · 依舊單核對':' · 人工配對'):'';
    return `<div class="ar-row"><span>${esc(g.date)} · ${ident(g.id)}<small>訂 ${line.quantity} 瓶 · ${done?'到 '+line.received+' 瓶'+origin:'尚未結單'}</small></span><b>${describe(g,line)}</b>${done?line.choices.map(c=>'<small>進貨 '+esc(c.date)+' · '+ident(c.id)+'　'+c.quantity+' 瓶</small>').join(''):''}</div>`;
   }).join(''));
 }
 async function submit(state,decision){
  if(saving)return;
  const input={...decision,revision:state.revision,operationId:'AR-'+crypto.randomUUID()};
  saving=true;button.disabled=true;if(legacy)legacy.disabled=true;
  dialog.close();info.textContent='正在儲存並核對結單…';
  try{
   await writeArrivals('saveArrival',input);
   if(alive)await refresh(false,input);
  }catch(e){if(alive){await refresh();info.textContent='請重新核對結單狀態，勿重複提交。'+e.message;}}
  finally{saving=false;if(alive){button.disabled=false;if(legacy)legacy.disabled=false;}}
 }
 function oldOrders(filter=[]){
  const state=data;
  showLegacyArrivals({dialog,state,show,esc,filter,submit:decision=>submit(state,decision)});
 }
 function choose(){
  const state=data,filter=scope?.()||[],available=state.groups.filter(g=>!filter.length||filter.includes(g.sheet));
  const all=available.filter(g=>!g.byItem);
  if(scope&&!filter.length){show('<h3>核對到貨</h3><p>請先選擇廠商，再核對該廠商的到貨紀錄。</p>');return;}
  if(!all.length&&available.length)return oldOrders(filter);
  const pending=all.filter(g=>!g.closed),closed=all.filter(g=>g.closed);
  const option=g=>'<option value="'+state.groups.indexOf(g)+'">'+esc(g.date)+' '+esc(g.sheet)+' · '+ident(g.id)+' · '+g.lines.length+' 項'+(g.closed?'（已結單）':g.legacy||g.review?'（待核對）':'')+'</option>';
  show('<h3>核對到貨 · '+esc(filter.join('、')||'所有廠商')+'</h3>'+(!all.length?'<p>這個分類沒有可核對的有效訂貨單。</p>':
   '<select aria-label="選擇訂貨單"><option value="">選擇訂貨單</option><optgroup label="待確認">'+pending.map(option).join('')+'</optgroup><optgroup label="已結單">'+closed.map(option).join('')+'</optgroup></select><div data-detail></div>'));
  if(!all.length)return;
  const select=dialog.querySelector('select'),detail=dialog.querySelector('[data-detail]'),footer=dialog.querySelector('footer');
  function render(){
   footer.querySelector('[data-save]')?.remove();
   const g=state.groups[select.value];detail.innerHTML='';if(!g)return;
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
  if(recent.length===1){select.value=String(state.groups.indexOf(recent[0]));render();}
 }
 const sync=()=>{if(!saving&&!photo)refresh();};
 if(legacy)legacy.onclick=()=>refresh('legacy');
 button.onclick=()=>refresh(review,null,!review);
 root.addEventListener('click',history);
 window.addEventListener('erp-synced',sync);
 if(photo)info.textContent='AI 進貨入帳後即可核對到貨。';
 else if(!redraw)refresh();
 return {apply,refresh,stop(){alive=false;seq++;dialog.close();dialog.remove();root.removeEventListener('click',history);window.removeEventListener('erp-synced',sync);}};
}
