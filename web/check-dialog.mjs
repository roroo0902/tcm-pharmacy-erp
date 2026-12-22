import {checkType,checksFor,checkLink,relatedRows} from './inventory-checks.mjs';
import {correctionPlan,matchesCorrection,remainingChecks,nextCheck} from './inventory-editor.mjs';

const paths={
 plus:'M5 12h14M12 5v14',minus:'M5 12h14',pen:'m4 15 11-11q1.5-1.5 3 0l2 2q1.4 1.5 0 3L9 20l-6 1zm9-9 5 5M4 15l5 5m4 1h8',
 send:'M6.5 18.5H6a4.5 4.5 0 0 1-.65-8.95A6.8 6.8 0 0 1 18.7 9a4.9 4.9 0 0 1-.2 9.75H17M12 21V10m-4.2 4.2L12 10l4.2 4.2',
 east:'M3 12h17m-6-6 6 6-6 6',info:'M12 11v5m0-9v.2',ok:'m8 12 2.5 2.5L16 9'
};
const art=k=>`<svg class="ic-icon" aria-hidden="true" viewBox="0 0 24 24">${['info','ok'].includes(k)?'<circle cx="12" cy="12" r="9"/>':''}<path d="${paths[k]}"/></svg>`;
const sheetIcon='<svg class="ic-icon" aria-hidden="true" viewBox="0 0 24 24"><path d="M5.5 2h9l5 5v13c0 1-1 2-2 2h-12c-1 0-2-1-2-2V4c0-1 1-2 2-2Z" fill="#32845e" stroke="none"/><path fill="#a2d7b9" stroke="none" d="M14 2v4q0 1.5 1.5 1.5h4Z"/><path stroke="#fff" stroke-width="1.25" d="M7 10h9v8H7zM7 14h9M11.5 10v8"/></svg>';

function source(row,key,esc,icon,paused,stale){
 const link=checkLink(row,key);
 if(!link||stale)return '';
 const cell=checkType(key).column+row.row;
 const label=`前往原表${icon('open')}`;
 const control=paused?
   `<span class="ic-open" role="status"><span class="ic-size" aria-hidden="true">${label}</span><span>同步中…</span></span>`:
   `<a class="ic-open" href="${esc(link)}" target="_blank" rel="noopener noreferrer" aria-label="前往原表 ${cell}">${label}</a>`;
 return `<div class="source-line"><div>${sheetIcon}<span>${esc(row.name)}</span><span class="dot">·</span><b>${paused?'…':cell}</b></div>${control}</div>`;
}
function hints(row,key,all,esc,icon,paused,stale,inline=false){
 const dup=key==='duplicate';
 const peers=dup?relatedRows(all,row):key==='code'?
   all.filter(x=>x.id!==row.id&&x.gid===row.gid&&x.drug===row.drug&&x.code):[];
 if(peers.length){
  const lines=peers.map(peer=>{
   const label=`查看 ${paused||stale?'…':'B'+peer.row}${icon('next')}`;
   const action=inline&&!dup?'':paused||stale?`<button type="button" class="ic-peer" disabled>${label}</button>`:
     dup?`<button type="button" class="ic-peer" data-check-peer="${esc(peer.id)}">${label}</button>`:
       `<a class="ic-peer" href="${esc(checkLink(peer,'code'))}" target="_blank" rel="noopener noreferrer">${label}</a>`;
   return `<div class="aside-top">${icon(dup?'duplicate':'negative')}<b>${dup?'相同編號':'同名品項'}</b><span>${esc(peer.drug)} · ${esc(peer.code)}</span>${action}</div>`;
  }).join('');
  return `<div class="hint-case ${dup?'dupe':'names'}">${lines}<p>${dup?'請先比對兩筆資料，再修改本筆編號。':'請先確認是否為同一品項，避免重複建檔。'}</p></div>`;
 }
 const text={missing:'請填實際未拆封瓶數，盤點為零請填 0。',negative:'請先核對進貨與耗損紀錄，再填入實際瓶數。',format:'只需填入數字，不必輸入「瓶」。',code:'請填入藥品編號，保留開頭的 0。',duplicate:'請先核對同分頁的編號。'}[key];
 return `<div class="hint-case">${key==='negative'?icon('negative'):art('info')}<p>${text}</p></div>`;
}

export function editorView(row,all,esc,icon,{stale=false,syncing=false,inline=false}={}){
 const keys=checksFor(row);
 const tag=k=>`<span class="state-tag ic-${k}">${icon(k)}${checkType(k).label}</span>`;
 const fields=keys.map(key=>{
  const quantity=checkType(key).column==='G',old=quantity?row.stockRaw:row.code;
  const before=old?esc(old)+(quantity&&Number.isFinite(row.bottles)?' 瓶':''):'未填';
  const label=quantity?'實際未拆封瓶數':key==='duplicate'?'更正藥品編號':'藥品編號';
  const props=`id="correct-${key}" data-correct="${key}" aria-describedby="hint-${key} error-${key}" type="text" autocomplete="off"`;
  const control=quantity?`<div class="stepper">
   <button type="button" data-step="-1" aria-label="減少一瓶">${art('minus')}</button>
   <input ${props} inputmode="numeric" placeholder="請輸入">
   <button type="button" data-step="1" aria-label="增加一瓶">${art('plus')}</button><span>瓶</span></div>`:
   `<div class="code-edit"><input ${props} placeholder="請輸入${key==='duplicate'?'新的':''}藥品編號" spellcheck="false">${art('pen')}</div>`;
  return `<div class="corrector ic-${key}">
   ${keys.length>1?tag(key):''}
   <div class="label-row"><label for="correct-${key}">${label}</label><div class="oldval">${quantity?'目前瓶數':'原編號'}<b>${before}</b></div></div>
   ${control}<div id="hint-${key}" class="ic-guidance">${hints(row,key,all,esc,icon,syncing,stale,inline)}</div>
   <div id="error-${key}" class="input-error" role="alert" hidden></div>
   ${inline?'':source(row,key,esc,icon,syncing,stale)}</div>`;
 }).join('');
 return {details:`<div class="inner">${stale?'<p class="ic-stale" role="status">請重新同步後再核對。</p>':''}<div class="who ic-identity">
  <span class="coin"><span class="ic-herb${row.category==='複方'?' ic-mix':''}" aria-hidden="true"></span></span>
  <div class="who-name"><h4>${esc(row.drug)}${row.code?'<small>'+esc(row.code)+'</small>':''}</h4><p>${esc(row.brand)} ／ ${esc(row.category)}</p></div>
  ${keys.length===1?tag(keys[0]):'<span class="multi-note">可分別補填</span>'}
 </div>${fields}</div>`,links:''};
}

function savedView(input,after,esc,icon,from,to,paused,stale,inline){
 const fields=input.changes.map(({key,value})=>{
  const qty=checkType(key).column==='G',old=qty?input.stockRaw:input.code;
  const before=old?esc(old)+(key==='negative'?' 瓶':''):'未填';
  return `<div class="delta"><div><span>修改前</span><b>${before}</b></div>${art('east')}<div><span>修改後</span><b>${esc(String(value))}${qty?' 瓶':''}</b></div></div>`;
 }).join('');
 const labels=input.changes.map(x=>checkType(x.key).column==='G'?'未拆封瓶數':'藥品編號').join('、');
 return `<div class="inner done">
  <div class="success-line"><img src="./web/assets/inventory-verified.png" alt=""><div><h4>已儲存並同步</h4><p>${esc(input.drug)} · ${labels}</p></div></div>
  <div class="outcome">${fields}<div class="verified">${art('ok')}原表已核對<span>待核對 <b>${from}</b> → <b>${to}</b> 筆</span></div></div>
  ${inline?'':input.changes.map(({key})=>source(after,key,esc,icon,paused,stale)).join('')}</div>`;
}

export function mountCheckDialog(root,esc,icon,signal,isSyncing,save,scope){
 const dialog=document.createElement('dialog');
 dialog.className='ic-dialog';
 dialog.setAttribute('aria-labelledby','ic-title');
 dialog.innerHTML=`<div class="ic-head">
   <h3 id="ic-title"><img src="./web/assets/inventory-card-warning.png" alt="">核對明細</h3>
   <div class="orn"><span></span></div><button type="button" class="ic-close" data-check-close aria-label="關閉視窗">${icon('close')}</button>
  </div><div class="ic-body"><div class="ic-details"></div>
  <div class="ic-feedback" role="status" aria-live="polite"></div>
  <div class="ending ic-actions"><button type="button" class="plain" data-check-close>取消</button>
  <button type="button" class="doit" data-check-save aria-live="polite" disabled></button></div></div>`;
 root.append(dialog);
 const find=s=>dialog.querySelector(s),details=find('.ic-details'),status=find('.ic-feedback');
 const submit=find('[data-check-save]'),cancel=find('.plain'),close=find('.ic-close');
 const lookup=id=>scope().all.find(r=>r.id===id);
 const stale=()=>scope().errors.has('catalog')||scope().errors.has(current.gid);
 const fields=()=>[...details.querySelectorAll('[data-correct]')];
 const values=()=>Object.fromEntries(fields().map(el=>[el.dataset.correct,el.value]));
 const drafts=new Map();
 let current,origin,queue,waiting=null,saving=false,done=null,problem='',changed=false;
 const signature=r=>r&&JSON.stringify([r.name,r.gid,r.row,r.drug,r.code,r.stockRaw,r.warning]);
 const currentList=()=>queue?queue():scope().list;
 const checkCount=()=>remainingChecks(queue?queue():scope().matching);
 const blocked=()=>!!(changed||problem||stale()||waiting||saving||!save);
 function validation(){
  const plan=correctionPlan(current,scope().all,values());
  for(const el of fields()){
   const key=el.dataset.correct,err=plan.errors[key]||'';
   const error=find('#error-'+key);
   error.hidden=!err;error.textContent=err;
   el.disabled=blocked();
   el.setAttribute('aria-invalid',String(!!err));
   for(const b of el.parentElement.querySelectorAll('[data-step]')){
    b.disabled=el.disabled||!!err||(b.dataset.step==='-1'?!(Number(el.value)>0):Number(el.value)>=1000000);
   }
  }
  submit.disabled=blocked()||(!queue&&isSyncing())||!plan.canSubmit;
  return plan;
 }
 function next(){
  return done&&nextCheck(done.list,currentList(),current.id);
 }
 // Replace only source links and related rows. Polling must not reset the input,
 // keyboard selection or either close button between pointer-down and pointer-up.
 function refreshDialog(){
  if(!current||signal.aborted)return;
  const row=lookup(current.id),pending=isSyncing()||saving;
  if(!saving&&!stale()&&!pending&&signature(row)!==signature(current))changed=true;
  // Only the overview stock queue can wait for a poll. Consume the intent
  // before any redraw, including the readback triggered by the write itself.
  const resume=!pending&&waiting;
  if(resume)waiting=null;
  close.disabled=cancel.disabled=saving;
  const noSource=stale()||changed||!!problem;
  const notice=problem||(changed?'品項已更新，請關閉後重新查看清單。':stale()?'這是上次的資料，請重新同步後再核對。':!save?'請登入 Google，才能修改原表。':'');
  status.textContent=notice;
  if(done){
   details.innerHTML=savedView(done.input,current,esc,icon,done.from,done.to,pending,noSource,!!queue);
   const candidate=next();
   submit.innerHTML=candidate?(candidate===current.id?'繼續核對本品項':'核對下一筆')+icon('next'):queue?'返回清單':'返回總覽';
   submit.disabled=!!candidate&&pending;
   return;
  }
  for(const field of fields()){
   const key=field.dataset.correct,group=field.closest('.corrector');
   const guidance=group.querySelector('.ic-guidance');
   const hint=hints(current,key,scope().all,esc,icon,pending,noSource,!!queue);
   if(guidance.dataset.state!==hint){guidance.innerHTML=hint;guidance.dataset.state=hint}
   const prev=group.querySelector('.source-line');
   const link=queue?'':source(current,key,esc,icon,pending,noSource);
   if(!link)prev?.remove();
   else if(!prev)group.insertAdjacentHTML('beforeend',link);
   else if(!!prev.querySelector('a')===pending)prev.outerHTML=link;
  }
  const label=saving?'核對原表中…':waiting?'同步後自動儲存…':queue&&pending?'同步後儲存':'儲存並同步';
  submit.dataset.waiting=String(!!waiting);
  if(submit.textContent!==label)submit.innerHTML=(waiting||saving?'':art('send'))+label;
  const plan=validation();
  if(resume&&dialog.open&&!blocked()){
   if(plan.canSubmit&&JSON.stringify(plan.input.changes)===JSON.stringify(resume.changes))writeCheck(resume);
   else status.textContent='輸入內容已變更，尚未儲存。請確認後再按儲存。';
  }
 }
 function show(row){
  if(!row?.warning)return;
  current={...row};waiting=null;done=null;changed=false;problem='';
  cancel.textContent='取消';
  details.innerHTML=editorView(current,scope().all,esc,icon,{syncing:isSyncing(),inline:!!queue}).details;
  const draft=drafts.get(signature(current));
  if(draft)for(const el of fields())el.value=draft[el.dataset.correct]||'';
  refreshDialog();
  dialog.scrollTop=0;
  if(!dialog.open)dialog.showModal();
  else close.focus({preventScroll:true});
 }
 function open(id,getQueue){
  queue=getQueue;
  drafts.clear();origin=id;show(lookup(id));
 }
 function submitCheck(){
  if(signal.aborted||blocked())return;
  const {canSubmit,input}=validation();
  if(!canSubmit)return;
  if(isSyncing()){
   if(queue){waiting=input;refreshDialog()}
   return;
  }
  return writeCheck(input);
 }
 async function writeCheck(input){
  const list=currentList(),from=checkCount();
  saving=true;refreshDialog();
  try{
   const ack=await save(input);
   if(signal.aborted)return;
   const row=lookup(current.id);
   if(stale()||!matchesCorrection(input,row)||!ack||
     !['gid','row','name','drug','code','stockRaw'].every(k=>row[k]===ack[k]))
    throw Error('尚未確認儲存結果，請重新同步後核對，勿重複提交。');
   current={...row};drafts.clear();
   done={input,from,to:checkCount(),list};cancel.textContent='關閉';
  }catch(error){
   problem=error.message||'同步失敗，請重新讀取後核對。';
  }finally{
   saving=false;
   if(!signal.aborted){
    refreshDialog();
    if(done){dialog.scrollTop=0;submit.focus({preventScroll:true})}
    else status.scrollIntoView({block:'nearest'});
   }
  }
 }

 dialog.addEventListener('input',e=>{if(e.target.matches('[data-correct]'))validation()});
 dialog.addEventListener('cancel',e=>{if(saving)e.preventDefault()});
 dialog.addEventListener('click',e=>{
  if(saving)return;
  if(e.target===dialog){
   const r=dialog.getBoundingClientRect();
   if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();
   return;
  }
  const b=e.target.closest('button');
  if(!b||b.disabled)return;
  if('checkClose' in b.dataset)dialog.close();
  else if(b.dataset.step){
   const el=b.parentElement.querySelector('input');
   el.value=String(Math.max(0,(Number(el.value)||0)+Number(b.dataset.step)));
   validation();
  }else if(b.dataset.checkPeer&&!isSyncing()&&!blocked()){
   drafts.set(signature(current),values());
   show(lookup(b.dataset.checkPeer));
  }else if(b===submit){
   if(!done)return submitCheck();
   const id=next();
   if(id)open(id,queue);else dialog.close();
  }
 });
 dialog.addEventListener('close',()=>{
  if(dialog.open)return;
  drafts.clear();current=null;waiting=null;done=null;
  if(queue){
   queue=null;
   const list=root.querySelector('.pq-dialog[open] .pq-list');
   if(list&&!list.contains(document.activeElement))list.closest('dialog').querySelector('[data-pq-q]').focus({preventScroll:true});
   return;
  }
  if(document.activeElement!==document.body&&!dialog.contains(document.activeElement))return;
  const old=root.querySelector(`[data-check-id="${origin}"]`);
  (old||root.querySelector('#cloud-detail-title'))?.focus({preventScroll:true});
 });
 signal.addEventListener('abort',()=>dialog.remove(),{once:true});
 return {open,refreshDialog};
}
