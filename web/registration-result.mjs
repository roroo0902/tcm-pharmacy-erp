const escape=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const lineText=l=>escape(l.sheet)+'｜'+escape(l.name)+' '+escape(l.code)+' · 期初 '+escape(l.quantity)+' 瓶';

export function registrationResult(p,hiddenId='',parked=[]){
 const blocked=!!p&&!p.verified;
 const saved=parked.length?`<section aria-label="暫存的建檔草稿"><h3>暫存的建檔草稿（${parked.length}）</h3><ul>${parked.map(d=>`<li>${d.lines.map(lineText).join('、')} · ${escape(d.date)} <button type="button" class="secondary" data-restore-registration="${escape(d.id)}" ${blocked?'disabled':''}>取回草稿</button></li>`).join('')}</ul>${blocked?'<p>處理目前的建檔後即可取回。</p>':''}</section>`:'';
 const empty='<h3>最近建帳結果</h3><p>目前沒有待確認的建帳操作。</p>';
 if(!p||p.verified&&(hiddenId===p.id||p.action!=='建檔'))return empty+saved;
 if(p.action!=='建檔')return '<h3>其他操作尚待確認</h3><p>其他頁面有一筆操作尚未確認完成，請先查詢結果，避免重複送出。</p><button id="entry-check" type="button">查詢待確認操作</button><a href="#history">查看交易紀錄</a>'+saved;
 const lines=(p.lines||[]).map(l=>`<li>${lineText(l)}</li>`).join('');
 const actions=p.verified?'<button id="entry-hide" type="button" class="secondary">隱藏此提示</button>':
  '<button id="entry-check" type="button">查詢同步結果</button><button id="entry-resume" type="button">'+(p.inventoryPosted?'核對並補齊對應分頁':'重新確認這筆操作')+'</button>'+
  (p.registrationSubmitted?'':'<button id="entry-edit" type="button" class="secondary">修改尚未入帳內容</button><button id="entry-park" type="button" class="secondary">暫存這筆，另建新藥品</button>');
 const hint=p.verified?'工作表已核對；可在訂貨、進貨及每日耗損頁重新讀取品項。':
  p.inventoryPosted?'庫存已入帳，訂貨與列印分頁待核對。請沿用原編號補齊，不會重複增加庫存。':
  p.registrationSubmitted?'這筆已送出。請先查詢同步結果，未完成時沿用原交易重新核對。':'請先查詢同步結果。可沿用原交易重新預覽，或暫存後繼續建立其他藥品。';
 return `<h3>${p.verified?'藥品建帳完成':'這筆建帳尚未確認完成'}</h3><p>${hint}</p><ul>${lines}</ul><details><summary>查看交易明細</summary><p>日期：${escape(p.date)} · 經手人：${escape(p.actor)}</p><p>交易編號：${escape(p.id)}</p>${p.note?`<p>備註：${escape(p.note)}</p>`:''}</details><div class="actions">${actions}</div>${saved}`;
}
