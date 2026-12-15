function orderLabel(time) {
  // Legacy sheet timestamps without an offset were recorded in Taipei local time.
  let value = time;
  if (typeof time === 'string') {
    const local = time.trim().match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?$/);
    if (local) {
      const [,year,month,day,hour,minute,second='00'] = local;
      value = year + '-' + month.padStart(2,'0') + '-' + day.padStart(2,'0') + 'T' + hour.padStart(2,'0') + ':' + minute + ':' + second + '+08:00';
    } else if (!/T.*(?:Z|[+-]\d{2}:?\d{2})$/i.test(time.trim())) {
      return '訂貨登入-時間未記錄';
    }
  }
  const date = value ? new Date(value) : null;
  if (!date || !Number.isFinite(date.getTime())) return '訂貨登入-時間未記錄';
  return '訂貨登入-' + date.toLocaleString('sv-SE', {
    timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
  });
}

function transactionLabel(draft, time) {
  return ['訂貨', '取消訂貨'].includes(draft.action) ? orderLabel(time) : draft.id;
}

const pdfEscape=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function orderPdfName_(p){return `${p.brand}_訂藥_${orderLabel(p.time)}${p.merged?"_合併更新版":""}.pdf`.replace(/[\\/:*?"<>|\r\n]/g,'_');}
function orderPdfHtml_(p){
 const pages=[];for(let c=0;c<p.values[0].length;c+=6){const cols=Math.min(6,p.values[0].length-c);pages.push(`<section><h1>${pdfEscape(p.brand)}訂購清單</h1><p>訂貨日期：${pdfEscape(p.date)}　經手人：${pdfEscape(p.actor)}　單位：瓶</p>${p.merged?`<p><strong>更新版，取代前版，請勿重複下單</strong><br>來源訂單：${p.sources.map(s=>pdfEscape(orderLabel(s.time))).join("；")}</p>`:""}<table><colgroup>${Array.from({length:cols},(_,i)=>`<col style="width:${i%2?25/(cols/2):75/(cols/2)}%">`).join('')}</colgroup><thead><tr>${p.values[1].slice(c,c+cols).map(x=>`<th>${pdfEscape(x).replaceAll('\n','<br>')}</th>`).join('')}</tr></thead><tbody>${p.values.slice(2).map(r=>`<tr>${r.slice(c,c+cols).map(x=>`<td>${pdfEscape(x)||'&nbsp;'}</td>`).join('')}</tr>`).join('')}</tbody></table><footer>本廠牌共 ${p.count} 項 · 訂單編號：${pdfEscape(orderLabel(p.time))}<br>${p.edited?"本 PDF 依草稿修訂；正式訂量與庫存未變更。":"僅為訂藥清單，尚未入庫。"}</footer></section>`);}
 return `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><style>@page{size:A4 portrait;margin:12mm}body{font-family:'Noto Sans CJK TC','Microsoft JhengHei',sans-serif;color:#172c43;font-size:11px;margin:0}section{page-break-after:always}section:last-child{page-break-after:auto}h1{font-size:20px;text-align:center;margin:0 0 10px}p{text-align:center;margin:0 0 12px}table{border-collapse:collapse;width:100%;table-layout:fixed}thead{display:table-header-group}th,td{border:1px solid #777;text-align:center;vertical-align:middle;padding:5px 3px;overflow-wrap:anywhere;word-wrap:break-word}th{background:#f0f0ed}tr{page-break-inside:avoid}footer{font-size:9px;color:#555;margin-top:12px;overflow-wrap:anywhere}</style></head><body>${pages.join('')}</body></html>`;
}
function orderMailRoster_(values){
 if(values[0]?.[0]!=='員工姓名'||String(values[0]?.[1]||'').trim().toLowerCase()!=='email')throw Error('員工名冊 B1/C1 必須是員工姓名/email');
 return values.slice(1).map((r,i)=>({row:i+2,name:String(r[0]??'').trim(),email:String(r[1]??'').trim()})).filter(r=>r.name).map(r=>({...r,valid:/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(r.email)}));
}

// PDF-only revisions. This module never creates inventory or order transactions.
function orderPdfSeed_(plans){
 return {rows:plans.flatMap(p=>p.items.map(l=>({key:l.sheet+'|'+(l.code||'name:'+l.name),brand:p.brand,category:l.sheet.slice(p.brand.length),code:l.code,name:l.name,quantity:l.quantity,manual:false,...(l.manual?{orderManual:true}:{}),...(l.parts?{parts:l.parts}:{} )}))),brands:[...new Set([...plans.map(p=>p.brand),'科達','天明','富田'])]};
}
function reviseOrderPdf_(plans,draft){
 const seed=orderPdfSeed_(plans);if(!draft||!Array.isArray(draft.rows)||draft.rows.length>1000)throw Error('PDF 草稿格式不符或超過 1000 列');
 const originals=new Map(seed.rows.map(r=>[r.key,r])),used=new Set(),names=new Set(),rows=[];
 for(const input of draft.rows){
  if(!input||typeof input!=='object')throw Error('PDF 品項格式不符');
  let row;
  if(input.manual===true){const name=String(input.name??'').trim();if(!name&&(input.quantity===''||input.quantity===null||input.quantity===undefined))continue;
   if(!name||name.length>120||/[\r\n\u0000-\u001f]/.test(name))throw Error('手動品項請填入 1 至 120 字的藥品名稱');
   if(!seed.brands.includes(input.brand)||!['單方','複方','OTC'].includes(input.category))throw Error(name+'：請選擇廠牌與單方／複方／OTC');
   row={brand:input.brand,category:input.category,code:'',name,manual:true};
  }else{const original=originals.get(input.key);if(!original||used.has(input.key))throw Error('原訂單品項無法核對或重複');used.add(input.key);row={...original};}
  const quantity=typeof input.quantity==='number'?input.quantity:(typeof input.quantity==='string'&&input.quantity.trim()!==''?Number(input.quantity):NaN);
  if(!Number.isInteger(quantity)||quantity<1||quantity>1000000)throw Error(row.name+'：數量須為 1 至 1000000 的整數；不寄送請按移除');
  const nameKey=[row.brand,row.category,row.name.normalize('NFKC').replace(/\s/g,'')].join('|');if(names.has(nameKey))throw Error(row.brand+' '+row.name+' 重複，請合併數量');names.add(nameKey);rows.push({...row,quantity});
 }
 if(!rows.length)throw Error('至少保留一項藥品才能產生 PDF');
 return seed.brands.flatMap(brand=>{const items=rows.filter(r=>r.brand===brand);if(!items.length)return [];const columns=[];
  for(const category of ['單方','複方','OTC']){const list=items.filter(r=>r.category===category);for(let i=0;i<list.length;i+=22){const chunk=list.slice(i,i+22);columns.push(['',category+'・藥品名稱',...chunk.map(r=>(r.manual||r.orderManual?'[手動新增] ':'')+r.name)],['',plans[0].date.slice(5).replace('-','/')+'\n訂量',...chunk.map(r=>r.quantity)]);}}
  const values=Array.from({length:24},(_,i)=>columns.map(c=>c[i]??''));return [{...plans[0],brand,title:brand+'訂單列印版',count:items.length,values,items,edited:true}];
 });
}

// Both inputs have already passed confirmedPrintPlan, including cancellation checks.
function mergeOrderPdfPlans_(current,previous){
 const lines=new Map();
 for(const [index,plans] of [previous,current].entries())for(const p of plans)for(const l of p.items){
  const key=l.sheet+'|'+(l.code||'name:'+l.name),old=lines.get(key);
  if(old&&old.name!==l.name)throw Error(l.code+'：兩筆訂單藥名不一致，請先核對');
  const row=old||{...l,quantity:0,parts:{previous:0,current:0}};
  row.quantity+=l.quantity;row.parts[index?'current':'previous']+=l.quantity;
  if(!Number.isSafeInteger(row.quantity)||row.quantity>1000000)throw Error(l.name+'：合計數量超過上限');
  lines.set(key,row);
 }
 const groups=new Map();for(const l of lines.values()){const brand=l.sheet.replace(/(單方|複方|OTC)$/,'');if(!groups.has(brand))groups.set(brand,[]);groups.get(brand).push(l);}
 const sources=[{id:previous[0].id,date:previous[0].date,actor:previous[0].actor},{id:current[0].id,date:current[0].date,actor:current[0].actor}];
 const base=[...groups].map(([brand,items])=>({...current[0],brand,items,merged:true,sources}));
 const rebuilt=reviseOrderPdf_(base,{rows:orderPdfSeed_(base).rows});
 return rebuilt.map(p=>({...p,items:linesFor(p.brand),merged:true,sources}));
 function linesFor(brand){return groups.get(brand);}
}

function orderDeliveryAuth_(){loss3Actor_();const email=Session.getActiveUser().getEmail().toLowerCase(),allowed=(PropertiesService.getScriptProperties().getProperty('ERP_ALLOWED_EMAILS')||'').split(',').map(s=>s.trim().toLowerCase());if(!email||!allowed.includes(email))throw Error('此帳號尚未獲准使用藥庫站內同步');}
function orderDeliveryEvents_(){
 const log=SpreadsheetApp.openById(ERP.orders).getSheetByName(ERP.orderLog);if(!log||log.getRange(1,1).getValue()!=='交易編號'||log.getLastRow()<2||log.getLastRow()>10000)throw Error('訂貨紀錄無法核對');
 return log.getRange(2,1,log.getLastRow()-1,9).getValues().filter(r=>r[0]||r[1]).map(r=>{const e=JSON.parse(r[1]);if(e?.draft?.id!==r[0])throw Error('訂貨紀錄編號不一致');if(!e.time&&r[8])e.time=r[8] instanceof Date?r[8].toISOString():String(r[8]);return e;});
}
function orderDeliveryPlans_(id,events){events=events||orderDeliveryEvents_();return confirmedPrintPlan_(events,id).map(p=>({...p,items:events.find(e=>e.draft.id===id).draft.lines.filter(l=>l.sheet===p.brand+'單方'||l.sheet===p.brand+'複方'||l.sheet===p.brand+'OTC')}));}
// Attach labels only for output so historical draft and mail hashes keep their identity.
function orderOutputTimes_(plans,events){
 const times=new Map(events.map(e=>[e.draft.id,e.time]));
 return plans.map(p=>({...p,time:times.get(p.id),
  ...(p.sources?{sources:p.sources.map(s=>({...s,time:times.get(s.id)}))}:{})}));
}
function orderOutputBase_(id,mergeIds,events=orderDeliveryEvents_()){
 if(mergeIds===undefined)mergeIds=[];if(!Array.isArray(mergeIds)||mergeIds.length>1||mergeIds.some(x=>typeof x!=='string'||x===id))throw Error('請選擇一筆不同的先前訂單');
 const current=orderDeliveryPlans_(id,events);if(!mergeIds.length)return current;
 const currentIndex=events.findIndex(e=>e.draft.id===id),previousIndex=events.findIndex(e=>e.draft.id===mergeIds[0]);
 if(previousIndex<0||previousIndex>=currentIndex)throw Error('只能選擇本筆之前已確認的訂單');
 return mergeOrderPdfPlans_(current,orderDeliveryPlans_(mergeIds[0],events));
}
// Read-only output paths may use the stored log. Dispatch still reads its
// original sources while holding the send lock.
function orderOutputEvents_(){
 if(typeof erpOrderHistoryRows_==='function'){
  let rows;
  try{rows=erpOrderHistoryRows_();}catch{/* Fall back to a fresh typed read. */}
  if(rows){
   if(rows.length<2||rows.length>10000||rows[0]?.[0]!=='交易編號')throw Error('訂貨紀錄無法核對');
   return rows.slice(1).filter(r=>r[0]||r[1]).map(r=>{const e=JSON.parse(r[1]);if(e?.draft?.id!==r[0])throw Error('訂貨紀錄編號不一致');if(!e.time&&r[8])e.time=r[8] instanceof Date?r[8].toISOString():String(r[8]);return e;});
  }
 }
 return orderDeliveryEvents_();
}
function orderOutputRoster_(){
 if(typeof Sheets!=='undefined'&&Sheets.Spreadsheets?.Values?.get){
  let data;
  try{data=Sheets.Spreadsheets.Values.get(ERP.inventory,"'員工名冊'!B:C",{valueRenderOption:'FORMATTED_VALUE'});}
  catch{/* Fall back without caching addresses. */}
  if(data?.values){
   if(data.values.length>10000)throw Error('員工名冊無法讀取');
   return orderMailRoster_(data.values);
  }
 }
 return orderDeliveryRoster_();
}
function orderMailHistory_(id,plans,roster,props){
 if(props['order-mail-sent-'+id])return 'sent';
 if(!Object.keys(props).some(key=>key.startsWith('order-mail-v1-')))return;
 // Legacy keys contain both recipient and document digests. Hash each
 // document once per invocation, preserving the original key format.
 const hashes=[plans,reviseOrderPdf_(plans,{rows:orderPdfSeed_(plans).rows})].map(p=>loss3Hash_(p));
 const addresses=new Set(roster.filter(s=>s.valid).map(s=>s.email.toLowerCase()));
 let state;
 for(const email of addresses)for(const hash of hashes)for(const test of [false,true]){
  const raw=props[orderMailKey_({id,email,hash,test})];
  if(!raw)continue;
  if(JSON.parse(raw).state==='sent')return 'sent';
  state='uncertain';
 }
 return state;
}
function orderWasSent_(id,plans,roster,props){
 return orderMailHistory_(id,plans,roster,props)==='sent';
}
function erpOrderOutputOptions(id){
 orderDeliveryAuth_();const events=orderOutputEvents_();orderDeliveryPlans_(id,events);const index=events.findIndex(e=>e.draft.id===id);
 const roster=orderOutputRoster_(),props=PropertiesService.getScriptProperties().getProperties(),orders=[];for(let i=index-1;i>=0&&orders.length<30;i--){const d=events[i].draft;if(d.action!=='訂貨'||/測試|驗收|test/i.test(d.note||''))continue;try{const plans=orderDeliveryPlans_(d.id,events);orders.push({id:d.id,time:events[i].time,date:d.date,actor:d.actor,count:d.lines.length,brands:plans.map(p=>p.brand),sent:orderWasSent_(d.id,plans,roster,props)});}catch{}}
 return {orders};
}
function erpOrderPdfEditSource(input){orderDeliveryAuth_();const id=typeof input==='string'?input:input.id,mergeIds=typeof input==='string'?[]:input.mergeIds||[],events=orderOutputEvents_(),plans=orderOutputBase_(id,mergeIds,events);return {id,mergeIds,date:plans[0].date,actor:plans[0].actor,merged:!!plans[0].merged,sources:orderOutputTimes_(plans,events)[0].sources||[],sourceHash:loss3Hash_(plans),...orderPdfSeed_(plans)};}
function orderDeliveryRevised_(id,draft,events){const base=orderOutputBase_(id,draft?.mergeIds,events);if(!draft)return base;if(draft.sourceHash!==loss3Hash_(base))throw Error('原訂單已變更，請重新載入並核對 PDF 草稿');return reviseOrderPdf_(base,draft);}
function orderDeliveryRoster_(){const sh=SpreadsheetApp.openById(ERP.inventory).getSheetByName('員工名冊');if(!sh||sh.getLastRow()>10000)throw Error('員工名冊無法讀取');return orderMailRoster_(sh.getRange(1,2,Math.max(1,sh.getLastRow()),2).getDisplayValues());}
function erpOrderPdfStaff(){orderDeliveryAuth_();return {staff:orderOutputRoster_()};}
function orderDeliveryFiles_(plans){let size=0;return plans.map(p=>{const blob=HtmlService.createHtmlOutput(orderPdfHtml_(p)).getAs('application/pdf').setName(orderPdfName_(p));const bytes=blob.getBytes();size+=bytes.length;if(size>8*1024*1024)throw Error('PDF 附件總大小超過 8 MB，請分批訂單處理');return {p,blob,bytes};});}
function erpOrderPdfDownload(input){orderDeliveryAuth_();const id=typeof input==='string'?input:input?.id,events=orderOutputEvents_(),plans=orderOutputTimes_(orderDeliveryRevised_(id,typeof input==='object'?input.draft:null,events),events);return {id,files:orderDeliveryFiles_(plans).map(({p,blob,bytes})=>({brand:p.brand,count:p.count,name:blob.getName(),mime:'application/pdf',base64:Utilities.base64Encode(bytes)}))};}
function orderDeliverySnapshot_(id,row,test,draft=null){
 const events=orderDeliveryEvents_(),base=orderDeliveryRevised_(id,draft,events),plans=orderOutputTimes_(base,events),staff=orderDeliveryRoster_().find(s=>s.row===Number(row));if(!staff||!staff.valid)throw Error('所選員工沒有有效的 C 欄 email，請先更新名冊');
 const files=plans.map(p=>({name:orderPdfName_(p),count:p.count,brand:p.brand}));return {id,draft,row:staff.row,name:staff.name,email:staff.email,test:!!test,hash:loss3Hash_(base),files,subject:(test?'【功能測試・請勿重複下單】':'')+(plans[0].merged?'【更新版・取代前版・請勿重複下單】':'')+'訂藥 PDF｜'+plans[0].date+'｜'+plans.map(p=>p.brand).join('、'),plans};
}
function orderMailKey_(s){return 'order-mail-v1-'+loss3Hash_({id:s.id,email:s.email.toLowerCase(),hash:s.hash,test:s.test});}
function erpOrderPdfMailPreview(input){
 orderDeliveryAuth_();
 const s=orderDeliverySnapshot_(input?.id,input?.row,input?.test,input?.draft||null),token=Utilities.getUuid();
 CacheService.getUserCache().put('order-mail-preview-v2-'+token,JSON.stringify(s),600);
 const props=PropertiesService.getScriptProperties(),old=props.getProperty(orderMailKey_(s));
 const sources=s.plans[0].sources||[{id:s.id}];
 const previousState=sources.some(source=>['sending','uncertain'].includes(props.getProperty('order-mail-state-'+source.id)))
  ?'uncertain':old?JSON.parse(old).state:null;
 const {plans,...publicPreview}=s;
 let mailEnabled=false;try{MailApp.getRemainingDailyQuota();mailEnabled=true;}catch{}
 return {...publicPreview,token,mailEnabled,state:'ready',previousState};
}
function erpOrderPdfMailSend(token){
 orderDeliveryAuth_();if(typeof token!=='string'||token.length>100)throw Error('寄送預覽已失效');
 const lock=LockService.getScriptLock();if(!lock.tryLock(30000))throw Error('其他作業處理中，尚未寄送');
 try{
  const cache=CacheService.getUserCache(),attemptKey='order-mail-preview-v2-'+token;
  const raw=cache.get(attemptKey);if(!raw)throw Error('寄送預覽已過期，請重新核對收件人');
  const preview=JSON.parse(raw);
  if(preview.state==='sent')return {state:'sent',duplicate:true,time:preview.time,message:'此確認已交付 Google 寄送。'};
  if(preview.state)throw Error('這次寄送結果待確認，請先查收信件；如需重寄，請重新預覽並確認。');
  const s=orderDeliverySnapshot_(preview.id,preview.row,preview.test,preview.draft);
  if(JSON.stringify(s)!==raw)throw Error('訂單或員工 email 已變動，請重新預覽，尚未寄送');
  if(MailApp.getRemainingDailyQuota()<1)throw Error('今日寄信額度不足，尚未寄送');
  const files=orderDeliveryFiles_(s.plans),time=new Date().toISOString();
  const props=PropertiesService.getScriptProperties(),key=orderMailKey_(s),sources=s.plans[0].sources||[{id:s.id}];
  // Replace the preview under the lock. An evicted entry cannot authorize another send.
  cache.put(attemptKey,JSON.stringify({state:'sending',time}),600);
  props.setProperty(key,JSON.stringify({state:'sending',time}));
  for(const source of sources)props.setProperty('order-mail-state-'+source.id,'sending');
  try{MailApp.sendEmail({to:s.email,subject:s.subject,body:(s.plans[0].merged?'更新版，取代前版，請勿重複下單。來源訂單：'+s.plans[0].sources.map(x=>orderLabel(x.time)).join('、')+'\n\n':'')+s.name+' 您好：\n\n附件為本次核對後的訂藥 PDF 草稿（如有修訂，正式訂量尚未變更），共 '+s.files.length+' 份。\n'+s.files.map(f=>f.brand+'：'+f.count+' 項').join('\n')+'\n訂單編號：'+orderLabel(s.plans[0].time)+'\n\n'+(s.test?'此為功能測試郵件，請勿依此重複下單。\n':'')+'產生與寄送 PDF 不會增加庫存或重新登錄訂貨。',attachments:files.map(f=>f.blob),name:'瑞恩藥庫'});}catch(e){cache.put(attemptKey,JSON.stringify({state:'uncertain',time}),600);props.setProperty(key,JSON.stringify({state:'uncertain',time}));for(const source of sources)props.setProperty('order-mail-state-'+source.id,'uncertain');throw Error('Google 寄送結果待確認，請先查收信件；如需重寄，請重新預覽並確認。');}
  cache.put(attemptKey,JSON.stringify({state:'sent',time}),600);
  props.setProperty(key,JSON.stringify({state:'sent',time}));
  for(const source of sources){
   props.setProperty('order-mail-state-'+source.id,'sent');
   props.setProperty('order-mail-sent-'+source.id,time);
  }
  return {state:'sent',duplicate:false,time,message:'已交付 Google 寄送給 '+s.name+'，請收件人確認收件匣或垃圾郵件。'};
 }finally{lock.releaseLock();}
}
// Authorization check only. Never sends an email.
function erpOrderPdfMailPermissionCheck(){orderDeliveryAuth_();return MailApp.getRemainingDailyQuota();}


function erpOrderPdfDraftPreview(input){orderDeliveryAuth_();const plans=orderDeliveryRevised_(input?.id,input?.draft,orderOutputEvents_());return {groups:plans.map(p=>({brand:p.brand,items:p.items}))};}

// Read-only gate for the most recent confirmed order retained by the client.
function erpOrderFollowupStatus(id){
 orderDeliveryAuth_();const events=orderOutputEvents_(),plans=orderDeliveryPlans_(id,events),d=events.find(e=>e.draft.id===id).draft;
 const props=PropertiesService.getScriptProperties().getProperties(),roster=orderOutputRoster_();
 const current=props['order-mail-state-'+id]||'unsent',legacy=orderMailHistory_(id,plans,roster,props);
 const state=legacy==='sent'?'sent':current==='unsent'&&legacy==='uncertain'?'uncertain':current;
 return {id,date:d.date,actor:d.actor,count:d.lines.length,brands:plans.map(p=>p.brand),state,lines:d.lines};
}
