import {categoryFilter,categoryStyles} from './category-scope.mjs';
import {stockFilterStyles,filterHeading,sign} from './stock-filters.mjs';
import {orderLabel,transactionLabel} from '../src/order-label.mjs';
import {orderCancelFields,bindOrderCancelReason} from './order-cancel-reason.mjs?v=round120261215c';
import {registrationKey,preserveLegacyRegistration,parkedRegistrations,parkRegistration,restoreRegistration,saveRegistration,reserveRegistration,registrationLock,checkRegistration,finishRegistration} from './registration-pending.mjs';
import {bindOrderPrint} from './order-print.mjs';
import {exportHistory} from './history-export.mjs?v=release20261120r1';
import {historyEntries,renderHistory,filterHistoryEntries} from './history-display.mjs?v=release20261120r1';
import {registrationResult} from './registration-result.mjs';
import {loadSupplierCatalog} from './supplier-catalog.mjs?v=googlesync20261114';
import {itemRegistration,customSupplier} from './item-registration.mjs';
import {notifySupplierCatalogChanged,watchSupplierCatalog} from './catalog-events.mjs';
import {findPostedTransaction} from '../src/pending-transaction.mjs';
import {directEnabled,directReview,directLog,directHistory,runDirect} from './direct-sync.mjs?v=release20261120r1';
import {SHEET_ID,csvRows} from './sheets-data.mjs?v=compact20261030';
import {cloudDraft} from '../src/cloud-transaction.mjs?v=compact20261030';
import {LOSS_ENDPOINT} from './loss-cloud.mjs';
const KEY='tcm-cloud-pending-v1',HIDDEN_RESULT='tcm-registration-hidden-result-v1';
export const ORDER_SHEET='1YcO7XRhN4T8wrL6wn-jD45lqif--rYQF4HCuBE-Nju8';
export function mountCloudEntry({esc,route,ask}){
 const c=document.querySelector('#content');let alive=true,rows=[],sources=[],source=null,brand='',category='',loading=false,generation=0,other=false,selected='',pending,reuseId='',basket=[];const abort=new AbortController();
 const action={items:'建檔',receive:'進貨',orders:'訂貨'}[route],today=new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Taipei'});
 const KEY=action==='建檔'?registrationKey:'tcm-cloud-pending-v1';
 const registration=action==='建檔';
 let editSnapshot='';
 const title=registration?'新增藥品資料':action+'同步到 Google Sheet';
 const instructions=registration?'先選擇廠商與類別，再填寫藥品編號、名稱及實際盤點的期初瓶數。核對後即可建立藥品資料。':action==='訂貨'?'確認量同步至各廠商分頁「本周訂貨量」，同品項以最新確認量為準；取消回復上一筆有效確認量或原值。訂單待發送・未入庫，不增加庫存。':'正式資料儲存在庫存工作表，確認後回到庫存總覽即可同步查詢。';
 const filterCategories=categoryFilter('entry',()=> { selected=''; draw(); });
 c.innerHTML=`${stockFilterStyles}${categoryStyles}${action==='建檔'?'<style>#item-registration-panel{text-align:left}#item-registration-panel label,#item-registration-panel input,#item-registration-panel select{text-align:left}#item-registration-panel select{text-align-last:left}#item-registration-panel .actions,#item-registration-panel .staff-controls{justify-content:flex-start}#item-registration-panel #entry-pending ul{list-style:none;padding-inline-start:0}#item-registration-panel #entry-pending{overflow-wrap:anywhere}body:has(#item-registration-panel) .direct-review-table th,body:has(#item-registration-panel) .direct-review-table td{text-align:center;vertical-align:middle}</style>':''}<section class="panel" ${action==='建檔'?'id="item-registration-panel"':''}>${registration?`<h2 class="section-plaque"><img src="./web/assets/item-registration-ledger.webp" width="38" height="33" alt="">${title}</h2>`:`<h2>${title}</h2>`}<p>${instructions}</p>${action==='訂貨'?'<p><a href="#orderPlanning">批次訂貨、建議量與舊草稿 →</a></p>':''}<p id="entry-status" role="status">${registration?'正在讀取廠商分類與藥品名冊…':'正在讀取共用廠商與品項…'}</p>${filterHeading('廠商','entry-brand-label')}<div id="entry-brands" class="order-tabs stock-filter-tabs" role="group" aria-labelledby="entry-brand-label"></div>${action==='建檔'?'<label id="entry-custom-label" hidden>廠商名稱<input id="entry-custom-brand" form="cloud-entry" maxlength="60" placeholder="請輸入廠商名稱" disabled></label>':''}${filterHeading('類別','entry-category-label')}<div id="entry-categories" class="category-field" role="group" aria-labelledby="entry-category-label"></div><p id="entry-source" class="muted"></p><form id="cloud-entry"><div class="grid"><label>日期<input id="entry-date" type="date" value="${today}" max="${today}" required></label><label>經手人<select id="entry-actor" data-staff required disabled><option value="">正在讀取員工名冊…</option></select></label>${action==='建檔'?'<label>藥品編號<input id="entry-code" required maxlength="60"></label><label>藥品名稱<input id="entry-name" required maxlength="120"></label>':'<label>搜尋藥名或編號<input id="entry-search"></label><label>選擇藥品<select id="entry-item" required></select></label>'}<label>${action==='建檔'?'實際盤點期初瓶數':action+'瓶數'}<input id="entry-quantity" type="number" min="${action==='建檔'?0:1}" step="1" required></label><label>備註<input id="entry-note" maxlength="500"></label></div><div class="actions"><button id="entry-submit" disabled>送往 Google 預覽確認</button><button id="entry-refresh" type="button" class="secondary">重新讀取品項</button></div></form><div id="entry-pending"></div><p>送出後仍須在 Google 頁面按「確認同步」。只有工作表讀回成功才表示完成。若連線中斷，使用下方同一交易重開，不要另建一筆。</p></section>`;
 const $=s=>c.querySelector(s);
 if(action==='進貨'){
  $('#entry-item').required=false;$('#entry-quantity').required=false;
  $('#entry-submit').insertAdjacentHTML('beforebegin','<button type="button" id="entry-add" class="secondary">加入進貨清單</button>');
  $('#cloud-entry').insertAdjacentHTML('beforeend','<section aria-label="本次進貨清單"><h3>本次進貨清單</h3><p>可跨廠牌加入多項，再一次預覽整批入帳。相同品項會合併瓶數。</p><div id="entry-basket"></div></section>');
  $('#entry-add').onclick=()=>{try{const r=rows.find(r=>r.id===$('#entry-item').value);if(!r)throw Error('請選擇藥品');const q=Number($('#entry-quantity').value);if(!Number.isInteger(q)||q<1||q>1000000)throw Error('進貨瓶數須為正整數');const old=basket.find(x=>x.sheet===r.name&&x.code===r.code&&x.name===r.drug);if(old){if(old.quantity+q>1000000)throw Error('合計數量過大');old.quantity+=q;}else basket.push({sheet:r.name,code:r.code,name:r.drug,quantity:q});drawBasket();$('#entry-quantity').value='';$('#entry-status').textContent='已加入清單，尚未入帳。';}catch(e){$('#entry-status').textContent=e.message;}};
 }
 function drawBasket(){if(action!=='進貨')return;$('#entry-basket').innerHTML=basket.map((x,i)=>'<div class="basket-row"><span>'+esc(x.sheet)+' '+esc(x.code)+' '+esc(x.name)+'</span><label>瓶數<input type="number" min="1" step="1" max="1000000" data-basket-qty="'+i+'" value="'+x.quantity+'"></label><button type="button" class="secondary" data-basket-remove="'+i+'">移除</button></div>').join('')||'<p>清單尚無品項，可加入多項，或直接預覽目前選擇的一項。</p>';c.querySelectorAll('[data-basket-qty]').forEach(el=>el.oninput=()=>basket[Number(el.dataset.basketQty)].quantity=Number(el.value));c.querySelectorAll('[data-basket-remove]').forEach(el=>el.onclick=()=>{basket.splice(Number(el.dataset.basketRemove),1);drawBasket();});}
 drawBasket();
 function draw(){if(!alive)return;const selection=filterCategories(sources,brand,other);
 if(other){
  category=selection.category;
  source=null;
  if(category){
   try{source=customSupplier($('#entry-custom-brand').value,category,sources);}catch{source=null;}
  }
 }else{
  ({brand,category,source}=selection);
 }
 if(action==='建檔'){$('#entry-custom-label').hidden=!other;$('#entry-custom-label').style.display=other?'block':'none';$('#entry-custom-brand').disabled=!other;$('#entry-custom-brand').required=other;$('#entry-submit').disabled=loading||!source;}
 $('#entry-brands').innerHTML=selection.brands.map(b=>sign(b,other?null:brand,'brand',esc)).join('')+(action==='建檔'?sign('自訂廠商',other?'自訂廠商':null,'other',esc):'');

 $('#entry-source').textContent=source?`將寫入：${source.name} · 已有 ${rows.filter(r=>r.name===source.name).length} 項藥品；建帳後訂貨、進貨、每日耗損同步更新。` :(!other&&selection.active.length>1||other&&!category)?'請只勾選一個類別，確認藥品寫入位置。':other?'請填寫廠商名稱；確認入帳時會建立新廠商分類。':'尚未讀到可用廠商分類';
 if(action==='建檔')return;const q=$('#entry-search').value.toLowerCase();const list=rows.filter(r=>r.name===source?.name&&[r.code,r.drug].join(' ').toLowerCase().includes(q));$('#entry-item').innerHTML='<option value="">請選擇藥品</option>'+list.map(r=>`<option value="${esc(r.id)}" ${r.id===selected?'selected':''}>${esc(r.code)} ${esc(r.drug)} · ${r.bottles===null?'庫存待核對':r.bottles+'瓶'}</option>`).join('');}
 const report=text=>{if(alive)$('#entry-status').textContent=text;};
 preserveLegacyRegistration(localStorage)?.then(moved=>{if(moved&&alive)showPending();},e=>report(e.message));
 const registrationForm=()=>JSON.stringify([source?.name,other,category,...['date','actor','custom-brand','code','name','quantity','note'].map(id=>$('#entry-'+id).value)]);
 const readRegistrationLog=async()=>{
  if(directEnabled())return csvRows(await (await directLog('inventory',{fresh:true})).text());
  const response=await fetch(`https://docs.google.com/spreadsheets/d/${SHEET_ID}/export?format=csv&gid=904291001&range=A1:I5000`,{cache:'no-store',credentials:'omit',signal:abort.signal});
  if(!response.ok||!response.headers.get('content-type')?.includes('text/csv'))throw Error('尚未讀到交易紀錄，請先完成 Google 確認。');
  return csvRows(await response.text());
 };
 async function checkEntry(raw){
  report('正在讀回建檔交易紀錄…');
  try{
   const message=await checkRegistration(localStorage,raw,{
    read:readRegistrationLog,preview:d=>runDirect('preview',d),active:()=>alive
   });
   if(!alive)return;
   showPending();
   report(message);
  }catch(e){if(alive){showPending();report(e.message);}}
 }
 function send(d,ownedForm){
  if(directEnabled()){
   let expected=localStorage.getItem(KEY);
   if(registration&&JSON.stringify(d)!==expected){showPending();report('建檔狀態已變動，請重新核對。');return;}
   const options=registration?{
    ...(d.inventoryPosted?{requirePosted:true,reviewLabel:'核對並補齊對應分頁',reviewIntro:()=>'<p>此筆庫存已入帳。確認只核對原交易並補齊訂貨與列印分頁。</p>'}:{}),
    beforeCommit:()=>registrationLock(()=>{
    if(!alive)throw Error('本頁已離開，請重新核對。');
    expected=reserveRegistration(localStorage,expected);
    showPending();
   })}:{};
   const draft=registration?cloudDraft(d):d;
   return directReview(draft,ask,async({time}={})=>{
    if(registration)await registrationLock(()=>finishRegistration(localStorage,expected,draft,time));
    else if(localStorage.getItem(KEY)===expected)localStorage.setItem(KEY,JSON.stringify({...draft,verified:true,orderTime:time}));
    reuseId='';
    if(alive){
     basket=[];drawBasket();
     if(registration){
      if(ownedForm===registrationForm()){
       for(const id of ['#entry-code','#entry-name','#entry-quantity','#entry-note'])$(id).value='';
      }
      notifySupplierCatalogChanged();
     }
     showPending();await load();
    }
   },report,options);
  }
  const f=document.createElement('form');f.method='POST';f.action=LOSS_ENDPOINT;f.target='_blank';const i=document.createElement('input');i.type='hidden';i.name='payload';i.value=JSON.stringify(d);f.append(i);document.body.append(f);f.submit();f.remove();$('#entry-status').textContent='已開啟 Google 確認頁，尚未視為入帳。';}
 function showPending(){const raw=localStorage.getItem(KEY);pending=raw?JSON.parse(raw):null;if(action==='建檔'){
 let parked=[];
 try{parked=parkedRegistrations(localStorage);}catch(e){report(e.message);}
 $('#entry-pending').innerHTML=registrationResult(pending,localStorage.getItem(HIDDEN_RESULT),parked);
 const park=$('#entry-park');
 if(park){
  park.hidden=!directEnabled();
  park.onclick=()=>ask('<h3>暫存這筆建檔？</h3><p>會先查詢工作表，查無此筆入帳才會將原草稿留在這台瀏覽器，之後可取回。上方已填內容會保留。請先確認其他裝置沒有正在送出此筆。</p>',async()=>{
   park.disabled=true;
   try{
    report('正在核對原建檔是否已入帳…');
    const records=await readRegistrationLog();
    if(!alive)return;
    await registrationLock(()=>{if(alive)parkRegistration(localStorage,raw,records);});
    if(!alive)return;
    reuseId='';showPending();
    report('已暫存原草稿。可以另建新藥品，或按「取回草稿」繼續原交易。');
   }catch(e){if(alive){showPending();report(e.message);}}
  },'確認暫存','返回');
 }
 for(const button of c.querySelectorAll('[data-restore-registration]'))button.onclick=async()=>{
  try{
   await registrationLock(()=>{if(alive)restoreRegistration(localStorage,button.dataset.restoreRegistration);});
   if(!alive)return;
   reuseId='';showPending();
   report('已取回原交易。按「修改尚未入帳內容」可將草稿帶回表單。');
  }catch(e){if(alive){showPending();report(e.message);}}
 };
 if($('#entry-check'))$('#entry-check').onclick=pending?.action==='建檔'?()=>checkEntry(raw):checkPending;
 if($('#entry-resume'))$('#entry-resume').onclick=()=>send(pending);
 if($('#entry-hide'))$('#entry-hide').onclick=()=>{localStorage.setItem(HIDDEN_RESULT,pending.id);showPending();};
 if($('#entry-edit')){
  $('#entry-edit').disabled=!sources.length;
  $('#entry-edit').onclick=()=>{
   const line=pending.lines?.[0];
   if(pending.lines?.length!==1){$('#entry-status').textContent='多品項建帳請以原交易重新確認。';return;}
   const existing=sources.find(s=>s.name===line.sheet);
   const match=/^(.+)(單方|複方|OTC)$/.exec(line.sheet);
   if(!existing&&!match){$('#entry-status').textContent='無法辨識草稿中的廠商分類，請核對原交易。';return;}
   brand=existing?.brand??match[1];
   category=existing?.category??match[2];
   other=!existing;filterCategories.restore(category);
   $('#entry-custom-brand').value=other?brand:'';
   draw();
   $('#entry-date').value=pending.date;
   $('#entry-code').value=line.code;
   $('#entry-name').value=line.name;
   $('#entry-quantity').value=line.quantity;
   $('#entry-note').value=pending.note??'';
   const actor=$('#entry-actor');
   if(actor.disabled)actor.dataset.restoreActor=pending.actor;
   else actor.value=pending.actor;
   reuseId=pending.id;
   editSnapshot=raw;
   $('#entry-status').textContent='已帶入原建帳資料，請核對後重新預覽。';
   $('#entry-code').focus();
  };
 }
 return;
 }$('#entry-pending').innerHTML=pending?`<h3>${pending.verified?'上次已核對交易':'上次待核對交易'}</h3><p>${esc(pending.action)} · ${esc(transactionLabel(pending,pending.orderTime))} · ${esc(pending.lines.map(l=>l.code+' '+l.quantity+'瓶').join('；'))}</p>${!pending.verified&&pending.action===action?'<button id="entry-edit" type="button">修改未入帳內容（沿用編號）</button>':''}<button id="entry-check" type="button">讀回工作表核對結果</button><button id="entry-resume" type="button">${directEnabled()?'以同一交易重新核對':'以同一交易編號重新開啟 Google'}</button>`:'';if(pending){$('#entry-resume').onclick=()=>send(pending);$('#entry-check').onclick=checkPending;if($('#entry-edit'))$('#entry-edit').onclick=()=>{reuseId=pending.id;$('#entry-status').textContent='請修改上方表單；送出將沿用同一筆交易。若原單已入帳，Google會拒絕不同內容。';};}}
 async function checkPending(){if(!pending)return;const d=cloudDraft(pending),id=['訂貨','取消訂貨'].includes(d.action)?ORDER_SHEET:SHEET_ID,gid=['訂貨','取消訂貨'].includes(d.action)?904291002:904291001;try{const r=directEnabled()?await directLog(['訂貨','取消訂貨'].includes(d.action)?'orders':'inventory'):await fetch(`https://docs.google.com/spreadsheets/d/${id}/export?format=csv&gid=${gid}&range=A1:I5000`,{cache:'no-store',credentials:'omit',signal:abort.signal});if(!r.ok||!r.headers.get('content-type')?.includes('text/csv'))throw Error('尚未讀到交易紀錄，請先完成 Google 確認');const found=findPostedTransaction(csvRows(await r.text()).slice(1),d);if(!found)throw Error(pending.action===action?'尚未查到這筆操作，請按「重新確認這筆操作」再次預覽；尚未確認完成。':'尚未查到這筆操作，請回原操作頁重新確認；尚未確認完成。');const event=JSON.parse(found[1]),posted=event.draft,time=event.time||found[8],changed=JSON.stringify(posted)!==JSON.stringify(d);if(!alive)return;const latest=JSON.parse(localStorage.getItem(KEY)||'null');if(latest?.id===d.id)localStorage.setItem(KEY,JSON.stringify({...posted,verified:true,orderTime:time}));reuseId='';showPending();if(action==='建檔'){if(posted.action==='建檔')notifySupplierCatalogChanged();$('#entry-status').textContent=posted.action!=='建檔'?'已確認先前操作結果，可以繼續建帳。':changed?'工作表已有原建帳資料；本機修改未入帳，請查看下方建帳結果。':'建帳結果已從工作表核對完成，可以建立下一筆。';return;}$('#entry-status').textContent=posted.id!==d.id?'工作表已確認原訂單取消，已採用雲端取消紀錄：'+transactionLabel(posted,time)+'。可以建立下一筆。':changed?'工作表已有原單；本機修改沒有入帳。請核對：'+posted.action+' '+posted.lines.map(l=>l.code+' '+l.quantity+'瓶').join('；'):'工作表讀回核對成功：'+transactionLabel(posted,time)+'。可以建立下一筆。';}catch(e){if(alive)$('#entry-status').textContent=e.message;}}
 async function load({fresh=false}={}){if(!alive)return;const ticket=++generation;loading=true;$('#entry-submit').disabled=true;try{const data=await loadSupplierCatalog({fresh});if(!alive||ticket!==generation)return;sources=data.sources;rows=data.rows;draw();if(registration&&$('#entry-edit'))$('#entry-edit').disabled=false;$('#entry-status').textContent=registration?`藥品名冊已載入，共 ${sources.length} 個廠商分類、${rows.length} 項已建檔藥品。`:`已讀取 ${sources.length} 個廠商分類、${rows.length} 項雲端藥品。未送出內容保留。`;}catch(e){if(alive&&ticket===generation)$('#entry-status').textContent=e.message;}finally{if(alive&&ticket===generation){loading=false;$('#entry-submit').disabled=!source;}}}
 if(action==='建檔')$('#entry-custom-brand').oninput=draw;
 $('#entry-brands').onclick=e=>{if(e.target.closest('[data-other]')){other=true;draw();$('#entry-custom-brand').focus();return;}const b=e.target.closest('[data-brand]');if(b){other=false;brand=b.dataset.brand;selected='';draw();}};
 if(action!=='建檔'){$('#entry-search').oninput=draw;$('#entry-item').onchange=()=>selected=$('#entry-item').value;}
 $('#entry-refresh').onclick=()=>load({fresh:true});
 $('#cloud-entry').onsubmit=async e=>{e.preventDefault();if(loading)return;try{if(action==='建檔'&&!source)throw Error('請確認廠商並選擇唯一類別');if(action==='進貨'&&basket.length&&$('#entry-quantity').value!=='')throw Error('目前輸入的瓶數尚未加入清單，請先加入或清空');const prior=JSON.parse(localStorage.getItem(KEY)||'null');if(prior&&!prior.verified&&reuseId!==prior.id)throw Error('上一筆尚未核對，請先查詢同步結果，避免重複入帳');const r=rows.find(r=>r.id===$('#entry-item')?.value);const line=action==='建檔'?itemRegistration(other?customSupplier($('#entry-custom-brand').value,category,sources):source,$('#entry-code').value,$('#entry-name').value,$('#entry-quantity').value,rows):{sheet:source?.name,code:r?.code,name:r?.drug,quantity:Number($('#entry-quantity').value)};const d=cloudDraft({kind:'tcm-cloud',version:1,id:reuseId||'ERP-'+crypto.randomUUID(),action,date:$('#entry-date').value,actor:$('#entry-actor').value,note:$('#entry-note').value,lines:action==='進貨'&&basket.length?basket:[line]});if(registration){
   const editId=reuseId,snapshot=editSnapshot,ownedForm=registrationForm();
   await registrationLock(()=>{if(alive)saveRegistration(localStorage,d,editId,snapshot);});
   if(!alive)return;
   if(editId)editSnapshot=JSON.stringify(d);
   showPending();return send(d,ownedForm);
  }else localStorage.setItem(KEY,JSON.stringify(d));
  showPending();send(d);}catch(err){$('#entry-status').textContent=err.message;}};
 if(directEnabled()){$('#entry-submit').textContent='確認並預覽';const info=c.querySelector('#entry-pending + p');if(info)info.textContent='核對視窗按確認入帳後直接同步 Google Sheets。登入過期請重新連線；失敗時沿用原交易編號。';}const stopCatalogWatch=watchSupplierCatalog(load);draw();showPending();window.addEventListener('erp-synced',load);load();return()=>{alive=false;filterCategories.dispose();generation++;stopCatalogWatch();window.removeEventListener('erp-synced',load);abort.abort();};
}
export function mountCloudHistory({esc,ask}){
 const c=document.querySelector('#content'),abort=new AbortController();let alive=true,historyLoading=false,loadGeneration=0,showTests=false,drawHistory;
 c.innerHTML=stockFilterStyles+'<style>.history-readable td{vertical-align:top;white-space:normal;min-width:90px}#content .history-readable .history-product{min-width:180px}#content .history-readable .history-supplier{min-width:100px}#content .history-readable .history-product,#content .history-readable .history-supplier{text-align:center;vertical-align:middle}#content .history-readable .history-quantity{min-width:130px}#content .history-readable th,#content .history-readable td{text-align:center;vertical-align:middle}#content .history-readable details{margin-inline:auto}#content .history-readable details ul{padding-left:0;list-style-position:inside}@media(max-width:760px){#content .history-readable th,#content .history-readable td{padding:10px 8px}#content .history-readable .history-product{min-width:140px}#content .history-readable .history-supplier{min-width:90px}}.history-readable details{min-width:140px;max-width:400px;overflow-wrap:anywhere}.history-readable summary{cursor:pointer;color:#17568a}.history-readable details p{margin:10px 0}.history-filters{display:flex;gap:16px;flex-wrap:wrap;margin:18px 0}.history-filters select{min-width:180px}.history-filters label{flex:1 1 180px;min-width:0}.history-filters input{width:100%}.history-filters{align-items:end}</style><section class="panel"><h2 class="section-plaque"><img src="./web/assets/magic-ledger.svg" alt="" width="38" height="33">交易紀錄</h2><p>進貨沖銷保留原始紀錄；耗損以當日累計更正。舊瀏覽器試用帳保留在備份頁。</p><p>訂貨只登記訂量，進貨才增加庫存；耗損以當日累計差額扣除或加回。測試紀錄已隱藏，原始紀錄仍保留。是否已取消或沖銷請看「結果」。</p><button id="history-refresh">重新讀取交易紀錄</button> <button type="button" id="history-tests" class="secondary" aria-pressed="false">處理已隱藏的測試交易</button> <button id="history-export" type="button" class="secondary" disabled>匯出目前篩選結果</button><p id="history-export-status" role="status"></p><div class="history-filters"><label>交易類型<select id="history-type"><option>全部</option><option>訂貨</option><option>進貨</option><option>耗損</option><option>建帳</option><option>沖銷</option><option>其他</option></select></label><label>開始日期<input id="history-from" type="date"></label><label>結束日期<input id="history-to" type="date"></label><label>藥品／編號<input id="history-drug" type="search" placeholder="搜尋藥名或編號"></label><label>經手人搜尋<input id="history-actor" type="search" placeholder="輸入全部或部分姓名"></label><button type="button" class="secondary" id="history-reset">清除篩選</button></div><p class="muted">日期區間包含起訖日，留白不限日期；各項條件會一起套用。</p><div id="history-errors" role="status"></div><p id="history-action-status" role="status"></p><div id="history-list" role="status">讀取中…</div></section>';
 const actionStatus=c.querySelector('#history-action-status');
 function beginHistoryReversal(event){
  const status=text=>{if(alive)actionStatus.textContent=text;};
  const readRaw=()=>localStorage.getItem(KEY);
  const ensureSaved=saved=>{
   if(!alive||readRaw()!==saved)throw Error('交易狀態已變更，請先核對目前待確認交易');
  };
  let saved;
  try{
   saved=readRaw();
   if(saved!==null){
    let record;
    try{record=JSON.parse(saved);}catch{throw Error('待確認交易內容無法讀取，請手動核對原交易後再繼續。');}
    if(record?.verified!==true)throw Error('上一筆交易尚未核對，請先返回該操作頁確認原交易結果。');
   }
   status('');
  }catch(e){status(e.message);return;}
  const isOrder=event.draft.action==='訂貨';
  let readReason;
  const actorField='<label>經手人<select id="cloud-reverse-actor" data-staff required disabled><option value="">正在讀取員工名冊…</option></select></label>';
  const fields=isOrder?'<h3>取消本筆訂貨</h3><p>訂單編號：'+esc(orderLabel(event.time))+'</p><p>原交易會保留，取消不異動庫存。</p>'+orderCancelFields(actorField):
   '<form>'+actorField+'<label>原因<input id="cloud-reverse-note" required maxlength="500" pattern=".*\\S.*"></label></form>';
  ask(fields,async()=>{
   try{
    ensureSaved(saved);
    const d=cloudDraft({...event.draft,id:'ERP-'+crypto.randomUUID(),action:isOrder?'取消訂貨':'沖銷',reverses:event.draft.id,date:new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Taipei'}),actor:document.querySelector('#cloud-reverse-actor').value,note:isOrder?readReason():document.querySelector('#cloud-reverse-note').value});
    let pendingRaw;
    const persist=reviewed=>{
     ensureSaved(saved);
     pendingRaw=JSON.stringify(reviewed);
     localStorage.setItem(KEY,pendingRaw);
    };
    if(directEnabled())return await directReview(d,ask,async({time,history}={})=>{
     if(pendingRaw!==undefined&&readRaw()===pendingRaw)localStorage.setItem(KEY,JSON.stringify({...JSON.parse(pendingRaw),verified:true,orderTime:time}));
     if(alive)await load(history);
    },status,{
     refreshView:'history',refreshOwner:load,beforeCommit:persist,
     onCloudConflict:async release=>{
      const released=await release(pendingRaw,saved);
      if(alive)await load();
      if(released)return '請重新選取原交易，核對最新資料再預覽。';
     }
    });
    // Legacy handoff keeps this ID resumable when the user confirms on the external page.
    const f=document.createElement('form');f.method='POST';f.target='_blank';f.action=LOSS_ENDPOINT;
    const i=document.createElement('input');i.type='hidden';i.name='payload';i.value=JSON.stringify(d);
    f.append(i);document.body.append(f);try{persist(d);f.submit();}finally{f.remove();}
   }catch(e){status(e.message);}
  },directEnabled()?'預覽雲端異動':'送往 Google 確認');
  if(isOrder)readReason=bindOrderCancelReason();
 }
 const readFilters=()=>({type:c.querySelector('#history-type').value,test:showTests?'測試':'非測試',from:c.querySelector('#history-from').value,to:c.querySelector('#history-to').value,drug:c.querySelector('#history-drug').value,actor:c.querySelector('#history-actor').value});
 async function load(snapshot){const request=++loadGeneration;historyLoading=true;c.querySelector('#history-export').disabled=true;c.querySelector('#history-export-status').textContent='正在讀取紀錄，完成後即可匯出。';const out=c.querySelector('#history-list');out.textContent='讀取中…';const sources=[{id:SHEET_ID,gid:904291001,title:'建檔／進貨'},{id:ORDER_SHEET,gid:904291002,title:'訂貨'},{id:SHEET_ID,gid:918000103,title:'耗損'}];
 const history=directEnabled()?await directHistory(snapshot):null;
 if(!alive||request!==loadGeneration)return;
 const result=await Promise.all(sources.map(async s=>{try{
  const log=s.title==='訂貨'?'orders':s.title==='耗損'?'loss':'inventory';
  if(history)return {s,rows:history[log].slice(1)};
  const r=directEnabled()?await directLog(log,{fresh:true}):await fetch(`https://docs.google.com/spreadsheets/d/${s.id}/export?format=csv&gid=${s.gid}&range=A1:N5000`,{cache:'no-store',credentials:'omit',signal:abort.signal});if(!r.ok||!r.headers.get('content-type')?.includes('text/csv'))throw Error('尚未建立紀錄或讀取失敗');const rows=csvRows(await r.text());return {s,rows:rows.slice(1)};}catch(e){return {s,error:e.message};}}));if(!alive||request!==loadGeneration)return;historyLoading=false;const entries=historyEntries(result),incomplete=result.some(x=>x.error);c.querySelector('#history-errors').innerHTML=result.filter(x=>x.error).map(x=>'<p>'+esc(x.s.title)+'：'+esc(x.error)+'；此來源尚未完整讀取。</p>').join('');
 function draw(){const filters=readFilters();out.innerHTML=renderHistory(entries,filters);bindOrderPrint(out,{onCancelOrder:id=>{
  const entry=entries.find(e=>e.id===id&&e.action==='訂貨'&&e.valid&&!e.reversed);
  if(!alive||!entry){actionStatus.textContent='請重新讀取交易紀錄，核對本筆訂單。';return;}
  beginHistoryReversal(entry.event);
 }});let count=0;try{count=filterHistoryEntries(entries,filters).length;}catch{}c.querySelector('#history-export').disabled=showTests||historyLoading||incomplete||count===0;c.querySelector('#history-export-status').textContent=showTests?'測試交易管理：可展開明細取消訂貨或沖銷進貨。':incomplete?'部分來源尚未完整讀取，請重新讀取成功後再匯出。':historyLoading?'正在讀取紀錄，完成後即可匯出。':count?'下載 Excel，內容與目前篩選結果一致。':'目前無可匯出的結果，請檢查篩選條件。';c.querySelectorAll('[data-reverse]').forEach(button=>button.onclick=()=>{const r=result.flatMap(x=>x.rows||[]).find(r=>r[0]===button.dataset.reverse);if(r){const event=JSON.parse(r[1]);beginHistoryReversal({...event,time:event.time||r[8]});}});}drawHistory=draw;draw();c.querySelector('#history-export').onclick=()=>{if(showTests||historyLoading||incomplete)return;try{const file=exportHistory(entries,readFilters()),blob=new Blob([file.bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=file.filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);c.querySelector('#history-export-status').textContent='已產生 '+file.count+' 筆交易的 Excel，請確認瀏覽器下載完成。';}catch(e){c.querySelector('#history-export-status').textContent=e.message;}};c.querySelector('#history-type').onchange=draw;for(const id of ['from','to','drug','actor'])c.querySelector('#history-'+id).oninput=draw;c.querySelector('#history-reset').onclick=()=>{c.querySelector('#history-type').value='全部';for(const id of ['from','to','drug','actor'])c.querySelector('#history-'+id).value='';draw();};}
 c.querySelector('#history-tests').onclick=e=>{
  showTests=!showTests;e.currentTarget.setAttribute('aria-pressed',String(showTests));
  e.currentTarget.textContent=showTests?'返回一般交易紀錄':'處理已隱藏的測試交易';
  if(!historyLoading)drawHistory?.();
 };
 const sync=event=>{if(event.detail?.refreshed!==load)load();};
 c.querySelector('#history-refresh').onclick=()=>load();window.addEventListener('erp-synced',sync);load();return()=>{alive=false;window.removeEventListener('erp-synced',sync);abort.abort();};
}
