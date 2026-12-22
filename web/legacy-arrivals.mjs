import {arrivalLegacyRows_,arrivalLegacyDecision_,arrivalResult_} from '../src/arrival-summary.mjs';
import {arrivalPercent} from './arrival-fields.mjs';

const style=`<style>
 #content .ar-dialog:has(.ar-old){width:min(760px,96vw);max-width:96vw;max-height:94dvh;padding:16px}
 #content .ar-old{color:#173553;line-height:1.5}
 #content .ar-old h3{margin:0;font-size:19px}
 #content .ar-old :is(p,small,label,span,b){color:#294762;text-shadow:none}
 #content .ar-old small{font-size:13px;line-height:1.5}
 #content .ar-old p{font-size:14px;margin:6px 0 10px}
 #content .ar-old a{font-size:14px;color:#115781;text-decoration:underline;text-underline-offset:3px}
 #content .ar-old .ar-sheet{display:inline-block;padding:4px 0;font-weight:bold}
 #content .ar-old .ar-entry:has(input:disabled) label{cursor:default}
 #content .ar-old .ar-tools{display:flex;align-items:center;flex-wrap:wrap;gap:7px;padding:7px 0}
 #content .ar-old .ar-tools :is(input,select){flex:1 1 145px;width:auto;min-width:0;margin:0;font-size:15px}
 #content .ar-old :is(input,select){background:white;color:#153453;border:1px solid #a1a998;border-radius:6px;padding:6px;min-height:35px}
 #content .ar-old button{font-size:14px;min-height:36px;padding:6px 10px;white-space:normal}
 #content .ar-old .ar-list{max-height:clamp(150px,calc(94dvh - 254px),54dvh);overflow:auto;overscroll-behavior:contain;border-block:1px solid #cbbd9d;background:#fffefa}
 #content .ar-old .ar-entry{display:grid;grid-template-columns:minmax(190px,1fr) minmax(210px,1fr);align-items:center;gap:5px 12px;padding:10px;border-bottom:1px solid #e1d8c2}
 #content .ar-old .ar-entry:has(input:checked){background:#e9f5ec}
 #content .ar-old label{display:flex;flex-direction:row;align-items:center;gap:8px;margin:0;line-height:1.45;font-size:14px;cursor:pointer}
 #content .ar-old label b{font-size:16px;display:block}
 #content .ar-old label input[type=checkbox]{flex:0 0 20px;min-height:20px;height:20px;width:20px;margin:0;accent-color:#15624d}
 #content .ar-old .ar-amount{display:flex;justify-content:space-between;padding:3px 0}
 #content .ar-old .ar-amount input{flex:0 0 76px;text-align:center;width:76px;font-size:16px}
 #content .ar-old .ar-result{color:#1b624c;font-size:14px;font-weight:bold}
 #content .ar-old .ar-preview{max-height:52dvh;overflow:auto;background:#fffefa;padding:8px}
 #content .ar-old .ar-preview p{border-bottom:1px solid #e1d8c2;padding:7px 0}
 #content .ar-dialog [hidden]{display:none!important}
 #content .ar-dialog:has(.ar-old) footer{bottom:-16px;margin:0;padding:10px 0 2px}
 #content .ar-dialog:has(.ar-old) footer button{font-size:14px;min-height:38px;padding:7px 11px}
 @media(max-width:560px){
  #content .ar-dialog:has(.ar-old){padding:10px;max-height:94dvh}
  #content .ar-old .ar-entry{grid-template-columns:1fr;padding:9px}
  #content .ar-old .ar-list{max-height:40dvh}
  #content .ar-old .ar-tools{gap:5px}
  #content .ar-old .ar-tools :is(input,select){flex-basis:120px}
 }
</style>`;

export function legacyReason({line,ambiguous,total,exact}){
 if(line.sheetConfirmed)return '已在試算表核對';
 if(line.confirmed)return line.automatic?'自動配對':line.paper?'依舊單核對':'人工配對';
 if(line.review)return '進貨已沖銷，請重核';
 if(!line.choices.length)return '查無訂貨後的進貨';
 if(ambiguous)return '可能對應多筆訂單';
 if(exact)return '數量相符';
 if(total>line.quantity)return '進貨超過訂量';
 return total<line.quantity?'進貨不足，請確認是否送完':'請確認配對';
}

export function legacyDraft(entry,values){
 const {line}=entry;
 if(line.confirmed)return arrivalLegacyDecision_(entry,'reopen');
 if(values.length!==Math.max(1,line.choices.length)||values.some(v=>!/^\d+$/.test(v)))throw Error('請填實收瓶數，未到才填 0');
 if(!line.choices.length)return arrivalLegacyDecision_(entry,'confirm',[],Number(values[0]));
 const used=values.map((v,i)=>[line.choices[i].id,Number(v)]).filter(([,n])=>n!==0);
 return arrivalLegacyDecision_(entry,'confirm',used);
}

function resultText(received,quantity){
 const {status,rate}=arrivalResult_({g:{closed:true},line:{quantity,received}});
 return status+' '+arrivalPercent(rate);
}
const amount=d=>d.paper??d.used.reduce((sum,[,n])=>sum+n,0);
const rank=r=>r.exact?0:r.line.choices.length?1:2;

export function showLegacyArrivals({dialog,state,show,esc,submit,filter=[],focus,correct}){
 const rows=arrivalLegacyRows_(state.groups).filter(r=>!filter.length||filter.includes(r.g.sheet))
  .sort((a,b)=>rank(a)-rank(b)||a.g.sheet.localeCompare(b.g.sheet,'zh-TW')||b.g.date.localeCompare(a.g.date)||a.line.code.localeCompare(b.line.code));
 const pending=rows.filter(r=>!r.line.confirmed);
 const exact=pending.filter(r=>r.exact);
 const sheets=[...new Set(rows.map(r=>r.g.sheet))];
 const ref=(g,l)=>esc(g.sheet)+' · '+esc(l.code)+' · '+esc(g.date)+' · '+esc(g.id.slice(-8));
 function entryHtml(r,i){
  const {g,line:l,ambiguous,total}=r;
  const what=esc(l.name)+'（'+esc(l.code)+'）';
  const input=(text,value,max,title)=>'<label class="ar-amount"><small>'+text+'</small><input type="number" inputmode="numeric" step="1" min="0" max="'+max+'" value="'+value+'" placeholder="待核" aria-label="'+what+' '+title+'"></label>';
  const details=l.confirmed?'<span class="ar-result">實收 '+l.received+' 瓶 · '+resultText(l.received,l.quantity)+'</span>':
   !l.choices.length?input('舊單實收（瓶）','',l.quantity,'舊單實收瓶數'):
    l.choices.map(c=>input(esc(c.date.slice(5))+' · '+esc(c.id.slice(-8))+'<br>進貨 '+c.quantity+' 瓶，配給本單',ambiguous||total>l.quantity?'':c.quantity,Math.min(c.quantity,l.quantity),esc(c.date)+' 配對瓶數')).join('');
  const sum=!l.confirmed&&l.choices.length>1?'<small>'+l.choices.length+' 筆進貨共 '+total+' 瓶</small>':'';
  const edit=l.sheetConfirmed&&l.edit?'<button type="button" class="secondary" data-correct-amount="'+i+'">更正到貨量</button>':'';
  return '<div class="ar-entry" data-i="'+i+'"><label><input type="checkbox" '+(l.sheetConfirmed?'disabled ':'')+'aria-label="選擇 '+what+'"><span><b>'+esc(l.name)+'　訂 '+l.quantity+' 瓶</b><small>'+ref(g,l)+'</small>'+sum+'<small>'+(l.sheetConfirmed?'已手填到貨量':legacyReason(r))+'</small></span></label><div>'+details+edit+'<div class="ar-result" data-result></div></div></div>';
 }
 show(style+'<section class="ar-old"><div data-edit><h3>舊單核對 · 進貨配對</h3>'+
  '<div class="ar-tools"><select aria-label="核對狀態" data-mode><option value="pending">待核對 '+pending.length+' 項</option><option value="done">已核對 '+(rows.length-pending.length)+' 項</option></select>'+
  '<select aria-label="篩選廠商" data-supplier><option value="">全部廠商</option>'+sheets.map(s=>'<option>'+esc(s)+'</option>').join('')+'</select>'+
   '<input type="search" placeholder="藥名、編號或日期" aria-label="搜尋舊單" data-search></div>'+
  '<p data-guide></p><div class="ar-list">'+rows.map(entryHtml).join('')+'<p data-empty hidden>沒有符合的品項。</p></div>'+
  '<div class="ar-tools"><small role="status" data-count></small><button type="button" class="secondary" data-exact hidden></button></div></div>'+
  '<div data-preview hidden></div></section>');
 const find=s=>dialog.querySelector(s),edit=find('[data-edit]'),preview=find('[data-preview]');
 const mode=find('[data-mode]'),supplier=find('[data-supplier]'),query=find('[data-search]'),guide=find('[data-guide]'),counter=find('[data-count]'),fast=find('[data-exact]');
 const footer=find('footer'),back=find('[data-back]'),save=document.createElement('button');
 save.type='button';save.dataset.save='1';footer.append(save);
 let plan=null,visibleExact=[],selected=[];
 const entries=[...dialog.querySelectorAll('.ar-entry')].map((el,i)=>({
  el,r:rows[i],box:el.querySelector('input[type=checkbox]'),result:el.querySelector('[data-result]'),inputs:[...el.querySelectorAll('input[type=number]')]
 }));
 function update(){
  let visible=0,invalid=0;selected=[];visibleExact=[];
  const done=mode.value==='done',q=query.value.toLowerCase().trim();
  guide.textContent=done?'已配對的品項可勾選後重新開啟。手填的到貨量可直接更正或清空。':
   '只會儲存勾選的品項。確定未收到才填 0，配對不會增加庫存。';
  for(const item of entries){
   const {el,r,box,result,inputs}=item,{g,line:l}=r;
   el.hidden=!!l.confirmed!==done||!!(supplier.value&&supplier.value!==g.sheet)||![l.name,l.code,g.sheet,g.date,g.id.slice(-8)].join(' ').toLowerCase().includes(q);
   if(el.hidden)continue;
   visible++;
   if(r.exact)visibleExact.push(item);
   if(!box.checked){result.textContent='';continue;}
   selected.push(item);
   try{
    item.decision=legacyDraft(r,inputs.map(input=>input.value));
    result.textContent=done?'將重新開啟':resultText(amount(item.decision),l.quantity);
   }catch(e){invalid++;item.decision=null;result.textContent=e.message;}
  }
  find('[data-empty]').hidden=visible>0;
  const hidden=entries.filter(x=>x.box.checked&&x.el.hidden).length;
  counter.textContent='顯示 '+visible+' 項 · 勾選 '+selected.length+' 項'+(invalid?' · '+invalid+' 項需修正':'')+(hidden?' · 另有 '+hidden+' 項被篩選隱藏':'');
  fast.hidden=!exact.length||!visibleExact.length||!!selected.length||!!hidden;
  fast.textContent='自動配對相符的 '+visibleExact.length+' 項';
  save.textContent=(done?'重新開啟':'核對勾選')+'（'+selected.length+'）';
  save.disabled=!selected.length||!!invalid||!!hidden||selected.length>100;
  if(hidden)counter.textContent+='，請先清除篩選';
 }
 function review(items,auto){
  plan=items.map(({r,decision})=>({r,decision:auto?arrivalLegacyDecision_(r,'exact'):decision}));
  if(!plan.length||plan.some(p=>!p.decision)){plan=null;return;}
  const reopen=mode.value==='done';
  preview.innerHTML='<h3>'+(reopen?'重新開啟':auto?'自動配對':'確認實收')+' · '+plan.length+' 項</h3>'+
   '<p>'+(reopen?'將取消這些品項的配對，缺藥率暫時留白。':'只更新這些品項的核對紀錄與缺藥率。未選的品項維持原狀。')+'不會變更庫存。</p>'+
   '<div class="ar-preview">'+plan.map(({r:{g,line:l},decision:d})=>{
    const n=amount(d);
    return '<p><b>'+esc(l.name)+'</b>　'+(reopen?'重新開啟':'訂 '+l.quantity+'／收 '+n+' 瓶　<strong>'+resultText(n,l.quantity)+'</strong>')+
     '<small>'+ref(g,l)+(d.paper!==null?' · 依舊單人工核對':'')+'</small></p>';
   }).join('')+'</div>';
  edit.hidden=true;preview.hidden=false;back.textContent='返回修改';save.textContent=reopen?'確認重新開啟':'確認儲存';save.disabled=false;dialog.scrollTop=0;
 }
 for(const {box,inputs} of entries){
  box.onchange=update;
  for(const input of inputs)input.oninput=()=>{box.checked=true;update();};
 }
 const filterRows=()=>{update();find('.ar-list').scrollTop=0;};
 if(focus){
  mode.value=focus.line.confirmed?'done':'pending';
  supplier.value=focus.g.sheet;query.value=focus.line.code;
 }
 for(const b of dialog.querySelectorAll('[data-correct-amount]'))b.onclick=()=>{
  if(entries.some(x=>x.box.checked)&&!window.confirm('尚有未儲存的配對，確定放棄並更正到貨量？'))return;
  const {g,line}=rows[Number(b.dataset.correctAmount)];
  dialog.close();correct(JSON.stringify([g.sheet,line.code]));
 };
 supplier.onchange=filterRows;query.oninput=filterRows;mode.onchange=filterRows;
 fast.onclick=()=>review(visibleExact,true);
 back.onclick=()=>{
  if(plan){plan=null;edit.hidden=false;preview.hidden=true;back.textContent='關閉';update();}
  else if(!entries.some(x=>x.box.checked)||window.confirm('尚有未儲存的核對項目，確定離開？'))dialog.close();
 };
 dialog.oncancel=event=>{event.preventDefault();back.onclick();};
 save.onclick=()=>{
  if(!plan)return review(selected,false);
  save.disabled=true;back.disabled=true;
  return submit({kind:'legacy',items:plan.map(p=>p.decision)});
 };
 update();
}
