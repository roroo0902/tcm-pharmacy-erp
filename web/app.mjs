import {resumeOrderOutput} from './order-print.mjs';
import {mountOrderBackup} from './order-backup.mjs';
import {restoreNavigationIcons} from './navigation-icons.mjs';
import {activateNavigation,wireSkipLink} from './workspace-navigation.mjs';
import {mountReleasePolish} from './release-polish.mjs?v=loss20261126';
import {isProcessing} from './processing-screen.mjs';
import {pageScope,allowLeave} from './page-safety.mjs?v=lossForm20261128';
import {mountShortage} from './shortage.mjs?v=shortageCards3';
import {mountOrderGrid} from './order-grid.mjs?v=orderLabel20261128';
import {installStaffSelectors} from './staff.mjs?v=allstaff20261030';
import {setupDirect} from './direct-sync.mjs?v=release20261120r1';
import {mountGoogleEntry,restoreGooglePage,selectedHostedPage} from './google-entry.mjs?v=readspeed20261127';
import {installPageReads,clearPageReads} from './initial-reads.mjs';
import {mountReceiptGrid} from './receive-grid.mjs?v=receiptLabel20261128';
import {mountCloudEntry,mountCloudHistory} from './cloud-entry.mjs?v=orderLabel20261128';
import {mountPhotoReceive} from './photo-receive.mjs?v=photoCatalogInline20261212';
import {updateQuestTheme} from './quest-theme.mjs?v=ryan20261103';
import {mountLoss} from './loss.mjs?v=lossLayout20261128';
import {mountReceive} from './receive.mjs?v=compact20261030';
import {mountOrders} from './orders.mjs?v=release20261120r1';
import {mountSheets} from './sheets.mjs?v=overviewCards1';
import {mountCatalog} from './catalog.mjs?v=potions2';
import {today,empty,validate,addItem,addEntry,loadLegacy} from './store.mjs?v=20261027';
const KEY='tcm-pharmacy-local-v1', $=s=>document.querySelector(s), esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let data,ledger,pending,locked=false,ready=false;
const fmt=n=>Number(n).toLocaleString('zh-TW',{maximumFractionDigits:2});
let cloudCleanup=()=>{};const scope=pageScope();let renderedHash='';
const titles={shortage:'缺藥管理系統',orderPlanning:'批次訂貨規劃',orders:'廠商訂貨',overview:'庫存總覽',receive:'進貨登錄',photoReceive:'AI 拍照進貨',loss:'每日耗損',history:'交易紀錄',items:'藥品建檔',backup:'備份與還原'};
// Older Apps Script shells still contain the retired navigation entry.
document.querySelectorAll('nav a[href="#cloud"]').forEach(a=>a.remove());
const itemNav=document.querySelector('nav a[href="#items"]');if(itemNav){itemNav.querySelector('span').textContent='藥品建檔';if(!document.querySelector('nav a[href="#shortage"]'))itemNav.insertAdjacentHTML('afterend','<a href="#shortage"><span>缺藥管理系統</span></a>');}
// Match the icon slot used by every other navigation entry, including older hosted shells.
const shortageNav=document.querySelector('nav a[href="#shortage"]');if(shortageNav&&!shortageNav.querySelector('svg'))shortageNav.insertAdjacentHTML('afterbegin','<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 3 2 21h20L12 3Zm0 6v6m0 3v1"/></svg>');
if (shortageNav) {
 shortageNav.insertAdjacentHTML('afterend', '<a href="https://docs.google.com/spreadsheets/d/1Q0yW2aFRC-Vmhd6EVqNbcsOwHLDwVwT8f1hzmm_cRuo/edit" target="_blank" rel="noopener noreferrer"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M3 8h18v13H3zM2 3h20v5H2zM9 12h6"/></svg><span>庫存專區</span></a>');
}
restoreNavigationIcons();
wireSkipLink($('.skip-link'), $('#content'));
const route=()=>Object.hasOwn(titles,location.hash.slice(1))?location.hash.slice(1):'overview';
function message(text,error=false){$('#message').textContent=text;$('#message').className=error?'error':'';}
function read(){const raw=localStorage.getItem(KEY);data=raw?JSON.parse(raw):empty();ledger=validate(data);}
async function mutate(fn,{replace=false}={}){if(locked)return;locked=true;try{if(!navigator.locks)throw Error('請使用新版 Chrome 或 Edge，以避免多分頁同時入帳衝突');await navigator.locks.request(KEY,async()=>{if(!replace)read();const next=fn(data);validate(next);localStorage.setItem(KEY,JSON.stringify(next));data=next;ledger=validate(data);});render();message('已儲存在此瀏覽器。請定期匯出備份。');}catch(e){message(e.message,true);}finally{locked=false;}}
function stock(i){return ledger.balance(i.id);}function badge(i){const n=stock(i);return `<span class="pill ${n===0?'out':n<=i.safety?'warn':''}">${n===0?'無庫存':n<=i.safety?'低庫存':'庫存正常'}</span>`;}
function rows(items){return items.map(i=>`<tr data-category="${esc(i.category)}"><td><b>${esc(i.name)}</b><div class="muted">${esc(i.code||'未填編號')}</div></td><td>${esc(i.brand)}</td><td>${esc(i.category)}</td><td class="num"><b>${fmt(stock(i))}</b> 瓶</td><td class="num">${fmt(i.safety)}</td><td>${badge(i)}</td></tr>`).join('');}
const emptyHtml='<div class="empty"><strong>從第一筆藥品開始</strong>先建立藥品與實際盤點瓶數，就能登錄進貨和耗損。<br><a href="#items">前往藥品建檔 →</a></div>';
function table(items){return `<div class="tablewrap"><table><thead><tr><th>藥品名稱／編號</th><th>廠牌</th><th>類別</th><th class="num">目前瓶數</th><th class="num">安全瓶數</th><th>狀態</th></tr></thead><tbody id="stockrows">${rows(items)}</tbody></table></div>`;}
function render(){scope.invalidate();pending=null;if($('#confirm').open)$('#confirm').close();cloudCleanup();cloudCleanup=()=>{};const ask=scope.wrap(showAsk);renderedHash=location.hash;const r=route();updateQuestTheme(r);$('#title').textContent=titles[r];$('#today').textContent=today();const nav=document.querySelector('nav');
 activateNavigation(nav,r);
 const active=nav.querySelector('a.active');
 if(active && nav.scrollWidth>nav.clientWidth){
  const box=nav.getBoundingClientRect(),tab=active.getBoundingClientRect();
  if(tab.left<box.left || tab.right>box.right)nav.scrollLeft+=tab.left-box.left-(box.width-tab.width)/2;
 }
 const c=$('#content');
 if(r==='overview'){cloudCleanup=mountSheets({esc,fmt});return;}
 if(r==='shortage'){cloudCleanup=mountShortage({esc,ask});return;}
 if(r==='receive'){cloudCleanup=mountReceiptGrid({esc,fmt,ask});return;}
 if(r==='photoReceive'){cloudCleanup=mountPhotoReceive({esc,fmt,ask});return;}
 if(r==='orders'){cloudCleanup=mountOrderGrid({esc,fmt,ask});return;}
 if(['items'].includes(r)){cloudCleanup=mountCloudEntry({esc,route:r,ask});return;}
 if(r==='history'){cloudCleanup=mountCloudHistory({esc,ask});return;}
 if(r==='orderPlanning'){cloudCleanup=mountOrders({esc,fmt,ask});return;}

 if(r==='cloud')cloudCleanup=mountSheets({esc,fmt});
 if(r==='orders')cloudCleanup=mountOrders({esc,fmt,ask});
 if(r==='overview') {const entries=data.entries.filter(e=>e.date===today()&&!e.reverses);c.innerHTML=`<div class="cards">${[['藥品品項',data.items.length,'項已建帳'],['目前總瓶數',data.items.reduce((s,i)=>s+stock(i),0),'瓶'],['今日進貨',entries.filter(e=>e.type==='進貨').reduce((s,e)=>s+e.bottles,0),'瓶 · 原始登錄量'],['低庫存品項',data.items.filter(i=>stock(i)<=i.safety).length,'項需留意']].map(([t,n,u])=>`<div class="card"><small>${t}</small><strong>${fmt(n)}</strong><em>${u}</em></div>`).join('')}</div><section class="panel"><div class="panelhead"><h2>藥庫現況</h2><div class="toolbar"><input id="search" aria-label="搜尋藥品" placeholder="搜尋藥名、廠牌、編號"><select id="filter" aria-label="庫存狀態"><option value="all">全部庫存</option><option value="low">低庫存</option></select></div></div>${data.items.length?table(data.items):emptyHtml}</section>`;const filter=()=>{if(!$('#stockrows'))return;const q=$('#search').value.toLowerCase();$('#stockrows').innerHTML=rows(data.items.filter(i=>[i.name,i.brand,i.code].join(' ').toLowerCase().includes(q)&&($('#filter').value!=='low'||stock(i)<=i.safety)));};$('#search').oninput=filter;$('#filter').onchange=filter;}
 if(r==='receive')cloudCleanup=mountReceive({esc,fmt,ask,mutate,data,message});
 if(r==='loss')cloudCleanup=mountLoss({esc,fmt,ask,mutate,data,message});
 if(r==='items'){c.innerHTML=`<div class="layout"><section class="panel"><h2>建立藥品與期初庫存</h2><form id="item-form"><div class="grid"><label>藥品名稱<input name="name" required maxlength="120"></label><label>廠牌<input name="brand" required maxlength="80"></label><label>類別<select name="category"><option>單方</option><option>複方</option><option>OTC</option><option>其他</option></select></label><label>藥品編號<input name="code" maxlength="60"></label><label>實際盤點日<input type="date" name="openingDate" value="${today()}" max="${today()}" required></label><label>期初瓶數<input type="number" name="openingBottles" min="0" step="0.01" required placeholder="請填實際盤點量"></label><label>安全庫存（瓶）<input type="number" name="safety" min="0" step="0.01" value="0" required></label></div><div class="actions"><button>建立藥品</button></div></form></section><section class="panel"><h2>先盤點，再開始記帳</h2><p class="muted">請填入實際確認的瓶數。先前 Excel 的瓶數是歷史快照，不會自動當成今天的庫存。<br><br>同廠牌、類別及編號／藥名重複時，系統會阻止重複建帳。不同規格請在名稱與編號中清楚區分。</p><div class="preview">已建立 <strong>${data.items.length}</strong> 項藥品</div></section></div>`;$('#item-form').onsubmit=e=>{e.preventDefault();const f=new FormData(e.target),item=Object.fromEntries(f);for(const k of ['name','brand','code'])item[k]=item[k].trim();item.id=crypto.randomUUID();item.openingBottles=Number(item.openingBottles);item.safety=Number(item.safety);mutate(d=>{if(d.items.some(i=>i.brand===item.brand&&i.category===item.category&&((item.code&&i.code===item.code)||i.name===item.name)))throw Error('同廠牌與類別已有此編號或藥名');return addItem(d,item);});};}
 if(r==='items')mountCatalog({data,esc,fmt,ask,mutate,message});
 if(r==='history'){c.innerHTML=`<section class="panel"><div class="panelhead"><h2>進出庫流水</h2><span class="muted">${data.entries.length} 筆 · 原始交易保留，沖銷另記一筆</span></div><div class="tablewrap"><table><thead><tr><th>日期</th><th>藥品</th><th>類型</th><th class="num">瓶數</th><th>經手人</th><th>備註</th><th>更正</th></tr></thead><tbody>${[...data.entries].reverse().map(e=>`<tr><td>${esc(e.date)}</td><td>${esc(data.items.find(i=>i.id===e.itemId)?.name)}</td><td><span class="pill ${e.type==='耗損'?'warn':''}">${esc(e.type)}</span></td><td class="num">${fmt(e.bottles)}</td><td>${esc(e.actor)}</td><td>${esc(e.note)}</td><td>${e.reverses?'沖銷單':data.entries.some(x=>x.reverses===e.id)?'已沖銷':`<button class="secondary small" data-reverse="${esc(e.id)}">沖銷</button>`}</td></tr>`).join('')}</tbody></table>${!data.entries.length?'<div class="empty">尚無交易。完成進貨或耗損登錄後，紀錄會顯示於此。</div>':''}</div></section>`;document.querySelectorAll('[data-reverse]').forEach(b=>b.onclick=()=>{ask('<p>沖銷會新增一筆反向交易，保留原紀錄。</p><label>經手人<select id="reverse-actor" data-staff required disabled><option value="">正在讀取員工名冊…</option></select></label><br><label>更正原因<input id="reverse-reason" maxlength="500"></label>',async()=>{const actor=$('#reverse-actor').value.trim(),note=$('#reverse-reason').value.trim();if(!actor||!note){message('沖銷經手人及原因必填',true);return;}await mutate(d=>{const original=d.entries.find(e=>e.id===b.dataset.reverse);return addEntry(d,{id:crypto.randomUUID(),itemId:original.itemId,date:today(),type:'沖銷',bottles:original.bottles,actor,note,reverses:original.id});});});});}
 if(r==='backup'){c.innerHTML=`<section class="panel"><h2>把資料留一份在手邊</h2><div class="backupbox"><h3>匯出舊本機備份</h3><p class="muted">包含此瀏覽器原有名冊、期初瓶數及試用交易；不包含正式 Google 帳務。備份檔包含藥庫資料，請自行妥善保存。</p><button id="export">下載 JSON 備份 ↓</button></div><div class="backupbox"><h3>還原舊本機備份</h3><p class="muted">僅接受本系統匯出的 JSON。還原只取代此瀏覽器舊帳，不修改 Google Sheet，請先匯出目前備份。</p><input type="file" id="restore" accept=".json,application/json" aria-label="選擇備份檔"></div><p class="muted">儲存位置：此網站 × 此瀏覽器。不同電腦、不同瀏覽器與無痕視窗各自獨立。正式庫存與交易在 Google Sheet，請由工作表的下載與版本記錄備份。</p></section>`;$('#export').onclick=()=>{try{const raw=localStorage.getItem(KEY);const blob=new Blob([raw??JSON.stringify(empty(),null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`藥庫備份_${today()}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);message('已產生備份檔，請確認瀏覽器下載完成。');}catch(e){message(e.message,true);}};$('#restore').onchange=async e=>{try{const input=e.target,file=input.files[0];input.value='';if(!file)return;if(file.size>10000000)throw Error('備份檔不可超過10MB');const restored=JSON.parse(await file.text());validate(restored);ask(`<p>將以備份中的 <b>${restored.items.length} 項已建帳藥品、${restored.catalog?.length??0} 筆名冊、${restored.entries.length} 筆交易</b>取代目前資料。</p><p>請確認已下載目前資料的備份。</p>`,()=>mutate(()=>restored,{replace:true}),'確認還原','取消');}catch(e){message(e.message,true);}};mountOrderBackup(c,ask,message);}
}
function showAsk(html,action,label='確認入帳',cancelLabel='返回修改',onReturn){
 const dialog=$('#confirm'),back=$('#cancel');
 $('#receipt-review-discard')?.remove?.();$('#commit').disabled=false;$('#commit').textContent=label;back.hidden=!cancelLabel;back.textContent=cancelLabel||'';
 // Some deployed shells style every action as inline-flex, even hidden buttons.
 if(back.hidden)back.style?.setProperty('display','none','important');
 else back.style?.removeProperty('display');
 const result=label==='完成'||label==='返回核對'||(label==='返回修改'&&cancelLabel===null);
 $('#confirm h2').textContent=result?'同步結果':label==='確認還原'?'確認還原':label==='關閉'&&cancelLabel===null?'查看明細':'確認登錄';
 pending=action;$('#confirm-detail').innerHTML=html;
 const form=$('#confirm form');if(form)form.onsubmit=e=>e.preventDefault();
 const returnToForm=()=>{pending=null;dialog.close();return onReturn?.();};
 back.onclick=returnToForm;
 dialog.oncancel=onReturn?event=>{event.preventDefault();returnToForm();}:null;
 dialog.showModal();
}
$('#commit').onclick=async()=>{const form=$('#confirm form');if(form&&!form.reportValidity())return;const action=pending;pending=null;$('#confirm').close();if(action)await action();};
window.addEventListener('hashchange',()=>{
 // The hosted entry can set the hash just before start() renders this page.
 if(!ready||location.hash===renderedHash)return;
 if(isProcessing()||!allowLeave(cloudCleanup,window.confirm.bind(window))){
  history.replaceState(null,'',location.pathname+location.search+renderedHash);
  return;
 }
 message('');
 render();
});
window.addEventListener('beforeunload',e=>{if(cloudCleanup.hasUnsavedChanges?.()){e.preventDefault();e.returnValue='';}});window.addEventListener('storage',e=>{if(e.key===KEY&&ready&&!isProcessing()&&!cloudCleanup.hasUnsavedChanges?.()){try{read();render();message('已載入其他分頁的最新資料');}catch(err){message(err.message,true);}}});
async function start(){
 mountReleasePolish();
 const page=globalThis.google?.script?.run && installPageReads(document.getElementById('erp-page-start'));
 let orderRequest;
 if(page&&selectedHostedPage(location))clearPageReads();
 else if(page&&Object.hasOwn(titles,page))location.hash=page;
 else {clearPageReads();orderRequest=await restoreGooglePage(globalThis.google,location);}
 const setEntryConnected=mountGoogleEntry();setupDirect(setEntryConnected);installStaffSelectors();
 const loaded=loadLegacy(()=>localStorage,KEY);data=loaded.data;ledger=loaded.ledger;ready=true;
 try{render();}finally{setTimeout(clearPageReads,0);}
 if(orderRequest)resumeOrderOutput(orderRequest);
 if(loaded.error)message('舊本機資料無法讀取，已保留原資料；雲端功能仍可使用。請由備份頁保留原始資料後再處理。',true);
}
start().catch(e=>message(e.message,true));
