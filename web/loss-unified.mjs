const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function assertLossCompletion(draft,states,completed){
 if(!Array.isArray(states)||states.length!==draft.completionSheets.length||draft.completionSheets.some(sheet=>states.filter(s=>s.sheet===sheet&&s.date===draft.date&&!s.error&&(!completed||s.eligibleComplete)).length!==1))throw Error(completed?'耗損完成狀態尚未核對一致，請查詢原操作；不要另建重送':'雲端尚未提供完整的完成預覽，停止入帳，請重新載入最新版');
}
// A zero delta alone cannot prove the reviewed write: another correction can
// return to the same total with a different revision or a different stock.
export function assertLossReadback(draft,preview,check){
 const changed=()=>{throw Error('入帳後資料又有變動，請重新核對累計與庫存，不要另建重送');};
 if(!Array.isArray(check?.lines)||check.lines.length!==draft.lines.length||preview.lines.length!==check.lines.length)changed();
 const grid=check.grid;
 if(grid&&(grid.date!==draft.date||!Array.isArray(grid.loss)))changed();
 const items=grid&&new Map(grid.loss.map(r=>[JSON.stringify([r.sheet,r.row]),r]));
 if(items&&items.size!==grid.loss.length)changed();
 // Match each reviewed item once, independently of the display and response order.
 const key=line=>JSON.stringify([line?.sheet,line?.code]);
 const byItem=lines=>new Map(lines.map(line=>[key(line),line]));
 const proposed=byItem(preview.lines),posted=byItem(check.lines);
 for(const item of draft.lines){
  const id=JSON.stringify([item.sheet,item.code.trim()]);
  const a=proposed.get(id),b=posted.get(id);
  proposed.delete(id);posted.delete(id);
  if(!a||!b||a.sheet!==item.sheet||a.code!==item.code.trim()||a.name!==item.name.trim()||a.total!==item.total||
   ['sheet','sheetId','row','code','name','key','total'].some(k=>a[k]!==b[k])||
   !Number.isInteger(a.revision)||b.revision!==a.revision+(a.delta===0?0:1)||b.before!==item.total||b.delta!==0||
   !Number.isInteger(a.stockAfter)||b.stock!==a.stockAfter||b.stockAfter!==a.stockAfter)changed();
  if(items){
   const actual=items.get(JSON.stringify([b.sheet,b.row+1]));
   if(!actual||actual.error||actual.pendingFormula||actual.code!==b.code||actual.name!==b.name||actual.posted!==b.total||actual.stock!==b.stock)changed();
  }
 }
 if(draft.completionSheets){
  assertLossCompletion(draft,check.completion,true);
  for(const state of preview.completion){
   if(!state.afterFingerprint||check.completion.find(s=>s.sheet===state.sheet)?.fingerprint!==state.afterFingerprint)changed();
   if(grid&&(!grid.completion?.[state.sheet]?.eligibleComplete||grid.completion[state.sheet].fingerprint!==state.afterFingerprint))changed();
  }
 }
}
export function lossCompletionPreview(draft,states,completed=false){
 if(!draft.completionSheets)return '';
 return '<section class="loss-completion-preview"><h3>'+ (completed?'正常品項完成狀態':'一併確認正常品項登錄')+'</h3><p>範圍為目前分類及本次有填數量的分類，包含搜尋未顯示的品項。未填且尚無紀錄的正常品項視為零耗損；已有累計保留原值，待核對品項不當作零。</p><ul>'+states.map(s=>'<li><strong>'+esc(s.sheet)+'：正常 '+esc(s.eligibleCount)+' 項'+(completed?'已完成':'')+'</strong>；未填且尚無紀錄 '+esc(s.blankZeroCount)+' 項；保留原累計 '+esc(s.retainedCount)+' 項；待核對 '+esc(s.pendingCount)+' 項'+(s.pendingCount?'<details><summary>查看保留的待核對品項</summary><ul>'+s.pendingItems.map(p=>'<li>'+esc(p.code)+' '+esc(p.name)+'：'+esc(p.reason)+'</li>').join('')+'</ul></details>':'')+'</li>').join('')+'</ul><p>耗損差額與完成狀態一次儲存；相同累計不會重複扣庫存。</p></section>';
}
