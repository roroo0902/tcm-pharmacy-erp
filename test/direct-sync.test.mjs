import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {pathToFileURL} from 'node:url';
import {cloudDraft} from "../src/cloud-transaction.mjs";

function server(email='owner@example.com',allowed='owner@example.com'){
 const calls=[];
 const c=vm.createContext({
  Session:{getActiveUser:()=>({getEmail:()=>email})},
  PropertiesService:{getScriptProperties:()=>({getProperty:()=>allowed})},
  LOSS3:{names:['科達單方'],inventory:'stock',log:'loss'},ERP:{inventory:'stock',orders:'orders',log:'inventory',orderLog:'orders'},
  loss3Actor_:()=>calls.push('actor'),lossV3PrepareDate:()=>calls.push('date'),
  lossV3Preview:()=>({token:'loss-token',lines:[{delta:0}]}),
  lossV3Commit:(d,t)=>{calls.push(['loss',t]);return {message:'ok'};},
  erpPreview:d=>({token:'token',lines:d.lines}),erpCommit:(d,t)=>{calls.push(['commit',d.id,t]);return {message:'ok'};},
  SpreadsheetApp:{openById:id=>({getSheetByName:name=>({getLastRow:()=>3,getLastColumn:()=>14,getDataRange:()=>({getDisplayValues:()=>[[id,name]]})})})}
 });vm.runInContext(fs.readFileSync('gas/cloud/Direct.gs','utf8'),c);return {c,calls};
}
test('API gate rejects missing/unauthorized identities before touching Sheets',()=>{
 for(const [email,allowed] of [['','owner@example.com'],['stranger@example.com','owner@example.com'],['owner@example.com','']]){
  const h=server(email,allowed);assert.throws(()=>h.c.erpDirect('readAll'),/尚未獲准/);assert.equal(h.calls.length,0);
 }
});
test('API reads only configured sheets/logs, refuses caller supplied arbitrary targets',()=>{
 const {c}=server();assert.equal(c.erpDirect('readAll').sheets['科達單方'][0][0],'stock');
 assert.equal(c.erpDirect('readLog',{log:'orders',spreadsheetId:'untrusted'}).values[0][0],'orders');
 assert.throws(()=>c.erpDirect('readLog',{log:'__proto__'}),/無效/);
 assert.throws(()=>c.erpDirect('delete',{}),/不支援/);
});
test('API preserves preview token and cumulative loss readback; date preparation does not commit',()=>{
 const {c,calls}=server(),loss={kind:'tcm-loss-cumulative'};
 c.erpDirect('prepareLoss',loss);c.erpDirect('preview',loss);assert.ok(calls.includes('date'));assert.ok(!calls.some(Array.isArray));
 c.erpDirect('commit',{kind:'tcm-cloud',id:'ERP-stable'},'snapshot');
 assert.deepEqual(calls.find(Array.isArray),['commit','ERP-stable','snapshot']);
 c.lossV3Preview=()=>{throw Error('same execution cache');};assert.equal(c.erpDirect('commit',loss,'old').message,'ok');
});

let serial=0;
async function client(t){
 const saved={google:globalThis.google,fetch:globalThis.fetch,document:globalThis.document,window:globalThis.window};
 t.after(()=>{for(const [k,v] of Object.entries(saved))if(v===undefined)delete globalThis[k];else globalThis[k]=v;});
 globalThis.google={accounts:{oauth2:{hasGrantedAllScopes:()=>true,initTokenClient:o=>({requestAccessToken:()=>queueMicrotask(()=>o.callback({access_token:'test-only',expires_in:3600}))})}}};
 globalThis.document={querySelectorAll:()=>[],querySelector:()=>null};globalThis.window={dispatchEvent:()=>{}};
 const source=fs.readFileSync('web/direct-sync.mjs','utf8').replace("'./order-review-editor.mjs'",JSON.stringify(pathToFileURL(process.cwd()+'/web/order-review-editor.mjs').href)).replace("'./loss-review-editor.mjs'",JSON.stringify(pathToFileURL(process.cwd()+'/web/loss-review-editor.mjs').href)).replace("'./order-review-sort.mjs'",JSON.stringify(pathToFileURL(process.cwd()+'/web/order-review-sort.mjs').href)).replace("'../src/order-label.mjs'",JSON.stringify(pathToFileURL(process.cwd()+'/src/order-label.mjs').href)).replace("'./receipt-label.mjs'",JSON.stringify(pathToFileURL(process.cwd()+'/web/receipt-label.mjs').href)).replace("'./initial-reads.mjs'",JSON.stringify(pathToFileURL(process.cwd()+'/web/initial-reads.mjs').href)).replace("'./catalog-events.mjs'",JSON.stringify(pathToFileURL(process.cwd()+'/web/catalog-events.mjs').href)).replace("'./order-add.mjs'",JSON.stringify(pathToFileURL(process.cwd()+'/web/order-add.mjs').href)).replace("'./receipt-review-add.mjs'",JSON.stringify(pathToFileURL(process.cwd()+'/web/receipt-review-add.mjs').href)).replace("'./order-print.mjs'",JSON.stringify(pathToFileURL(process.cwd()+'/web/order-print.mjs').href)).replace("'./loss-unified.mjs'",JSON.stringify(pathToFileURL(process.cwd()+'/web/loss-unified.mjs').href)).replace("'./processing-screen.mjs'",JSON.stringify(pathToFileURL(process.cwd()+'/web/processing-screen.mjs').href)).replace("import {DIRECT} from './direct-config.mjs';","const DIRECT={enabled:true,clientId:'test-client',deploymentId:'api-deployment',pollMs:15000};");
 const mod=await import('data:text/javascript;base64,'+Buffer.from(source+'\n//'+serial++).toString('base64'));
 return mod;
}
const response=result=>new Response(JSON.stringify({done:true,response:{result}}));
test('the entire connection notice follows authorization, expiry and reauthorization',async t=>{
 const m=await client(t);
 const notice={append(button){this.button=button;}},foot={};
 globalThis.document={querySelector:selector=>selector==='.notice'?notice:foot,createElement:()=>({}),head:{append(){}}};
 const restoredPage={};
 globalThis.window.addEventListener=(event,handler)=>{restoredPage[event]=handler;};
 const connectionChanges=[];
 t.mock.timers.enable({apis:['Date','setTimeout']});
 m.setupDirect(connected=>connectionChanges.push(connected));
 assert.deepEqual(connectionChanges,[]);
 assert.equal(notice.hidden,false);
 const oauth=google.accounts.oauth2;
 oauth.hasGrantedAllScopes=()=>false;
 await notice.button.onclick();
 assert.equal(notice.hidden,false);
 assert.match(notice.button.textContent,/重新連線/);
 oauth.hasGrantedAllScopes=()=>true;
 await notice.button.onclick();
 assert.equal(notice.hidden,true);
 restoredPage.pageshow();
 assert.deepEqual(connectionChanges,[true]);
 t.mock.timers.tick(3540000);
 assert.equal(notice.hidden,false);
 assert.equal(notice.button.textContent,'登入 Google 同步');
 await m.authorize();
 assert.equal(notice.hidden,true);
 globalThis.fetch=async()=>new Response('{}',{status:401});
 await assert.rejects(m.runDirect('readAll'));
 assert.equal(notice.hidden,false);
 assert.deepEqual(connectionChanges,[true,false,true,false]);
 globalThis.google={script:{run:{}}};
 m.setupDirect();
 assert.equal(notice.hidden,true);
});
test('price review rejects missing server prices and confirms exact cents with E change',async t=>{
 const m=await client(t);const line={sheet:'科達單方',code:'QA',name:'測試',quantity:3,unitPriceCents:18025};
 const d={kind:'tcm-cloud',version:2,action:'進貨',lines:[line]};let asked=false,status='',confirm,committed;
 globalThis.fetch=async()=>response({token:'p',lines:[{...line,unitPriceCents:undefined}]});
 await m.directReview(d,()=>asked=true,async()=>{},s=>status=s);assert.equal(asked,false);assert.match(status,/單價預覽不一致/);
 globalThis.fetch=async(u,init)=>{const [op,payload]=JSON.parse(init.body).parameters;if(op==='commit'){committed=payload;return response({message:'ok',id:'ERP-example',time:'2026-11-27T16:04:05Z',lines:payload.lines});}return response({token:'p',lines:[{...line,amountCents:54075,priceBefore:180,priceAfter:180.25,before:5,after:8}]});};
 await m.directReview(d,(html,fn)=>{assert.match(html,/540.75/);if(html.includes('同步完成')){assert.match(html,/進貨登入-2026-11-28 00:04:05/);assert.doesNotMatch(html,/ERP-example/);}else{assert.match(html,/<li>科達單方 測試：180 → NT\$ 180\.25<\/li>/);confirm=fn;}},async()=>{},()=>{});
 d.lines[0].unitPriceCents=0;await confirm();assert.equal(committed.lines[0].unitPriceCents,18025);
});
test('receipt price summary hides equivalent prices but shows newly supplied zero',async t=>{
 const m=await client(t);
 const line={sheet:'科達複方',code:'QA',name:'防己黃耆湯',quantity:2,unitPriceCents:45000};
 for(const [oldPrice,cents,expected] of [[450,45000,null],['NT$ 450.00',45000,null],['',0,'未提供 → NT$ 0']]){
  const item={...line,unitPriceCents:cents};
  globalThis.fetch=async()=>response({token:'p',lines:[{...item,amountCents:cents*2,priceBefore:oldPrice,priceAfter:cents/100,before:0,after:2}]});
  let markup;
  await m.directReview({kind:'tcm-cloud',version:2,action:'進貨',lines:[item]},html=>markup=html,async()=>{},()=>{});
  assert.ok(markup);
  if(expected)assert.ok(markup.includes('科達複方 防己黃耆湯：'+expected));
  else assert.ok(!markup.includes('確認入帳後同步更新原表價格'));
 }
});

test('order review lists each item once and preserves weekly changes on cancellation',async t=>{
 const m=await client(t);
 const item={sheet:'科達單方',code:'A1042',name:'牡蠣',quantity:2};
 const cases=[
  [2,2,'原為 2 瓶，確認後仍為 2 瓶。'],
  [1,2,'原為 1 瓶，確認後為 2 瓶。'],
  ['',2,'原為空白，確認後為 2 瓶。'],
  [2,'','原為 2 瓶，確認後為空白。']
 ];
 for(const [orderBefore,orderAfter,description] of cases){
  globalThis.fetch=async()=>response({token:'p',lines:[{...item,orderBefore,orderAfter,before:0,after:0}]});
  let markup;
  const action=orderAfter===''?'取消訂貨':'訂貨';
  await m.directReview({kind:'tcm-cloud',version:2,action,lines:[item]},html=>markup=html,async()=>{},()=>{});
  if(action==='訂貨'){
   assert.doesNotMatch(markup,/尚未儲存；確認後同步各廠商分頁|本周訂貨：|到貨後預計庫存：/);
   assert.equal(markup.match(/牡蠣/g)?.length,1);
   assert.equal(markup.match(/<button [^>]*data-order-sort=/g)?.length,4);
   assert.match(markup,/<td data-label="入帳後預計庫存">2<\/td>/);
  }else{
   assert.ok(markup.includes('<strong>科達單方｜牡蠣</strong><br>本周訂貨量：'+description));
   assert.doesNotMatch(markup,/data-order-sort/);
  }
  assert.ok(markup.includes(action==='訂貨'?'入帳後預計庫存':'取消後庫存'));
 }
});
test('sorting a priced order keeps the server line order, cents and token for a simulated commit',async t=>{
 const m=await client(t),calls=[],dialogs=[];
 const lines=[
  {sheet:'科達單方',code:'A1023',name:'白芍',quantity:2,unitPriceCents:24025},
  {sheet:'科達單方',code:'A083',name:'陳皮',quantity:6,unitPriceCents:18000}
 ];
 const draft={kind:'tcm-cloud',id:'ERP-order-sort',action:'訂貨',version:2,lines};
 const preview=lines.map((l,i)=>({...l,before:i?7:9,after:i?7:9,orderAfter:l.quantity,amountCents:l.quantity*l.unitPriceCents}));
 const body={rows:[0,1],replaceChildren(...rows){this.rows=rows;}};
 const button={dataset:{orderSort:'quantity'},parentElement:{setAttribute(){}},querySelector:()=>({}),addEventListener(_event,fn){this.click=fn;}};
 const table={parentElement:{scrollTop:0},tBodies:[body],querySelectorAll:()=>[button],dataset:{}};
 globalThis.document.querySelector=s=>s==='#confirm-detail'?{querySelector:()=>table}:null;
 globalThis.fetch=async(_url,init)=>{
  const params=JSON.parse(init.body).parameters;calls.push(params);
  return response(params[0]==='preview'?{token:'fixture',lines:preview}:{id:draft.id,lines:preview});
 };
 let success=0;
 await m.directReview(draft,(html,confirm)=>dialogs.push({html,confirm}),()=>success++,()=>{},{refreshView:'order'});
 assert.match(dialogs[0].html,/訂貨金額合計：NT\$ 1,560\.5/);
 assert.deepEqual(body.rows,[1,0]);
 button.click();assert.deepEqual(body.rows,[0,1]);
 button.click();assert.deepEqual(body.rows,[1,0]);
 assert.deepEqual(calls.map(c=>c[0]),['preview']);
 await dialogs[0].confirm();
 assert.equal(success,1);
 assert.deepEqual(calls[1],['commit',{...draft,refreshView:'order'},'fixture']);
 assert.deepEqual(calls[1][1].lines.map(l=>l.code),['A1023','A083']);
});
test('order cancellation identifies the acting staff, reason and stock on both preview and receipt',async t=>{
 const m=await client(t),dialogs=[];
 const line={sheet:'廠商單方',code:'A',name:'核對品',quantity:5,before:14,after:14,orderBefore:5,orderAfter:''};
 globalThis.fetch=async()=>response({token:'p',lines:[line]});
 const draft={kind:'tcm-cloud',action:'取消訂貨',actor:'本次經手人',note:'測試完畢',lines:[line]};
 await m.directReview(draft,(html,fn)=>dialogs.push({html,fn}),async()=>{},()=>{});
 assert.match(dialogs[0].html,/本次經手人/);
 assert.match(dialogs[0].html,/取消原因：測試完畢/);
 assert.match(dialogs[0].html,/取消後庫存/);
 assert.match(dialogs[0].html,/不異動庫存/);
 await dialogs[0].fn();
 assert.match(dialogs[1].html,/訂單已取消/);
 assert.match(dialogs[1].html,/本次經手人/);
 assert.match(dialogs[1].html,/目前庫存">14/);
});

test('a receipt reversal labels historical amounts and displays restored price from the committed result',async t=>{
 const m=await client(t),dialogs=[];
 const line={sheet:'本次單方',code:'A',name:'測試',quantity:1,unitPriceCents:13500,amountCents:13500,before:15,after:14,priceBefore:135,priceAfter:120};
 globalThis.fetch=async(_url,init)=>{
  const op=JSON.parse(init.body).parameters[0];
  return response(op==='commit'?{message:'已讀回',lines:[line]}:{token:'p',lines:[line]});
 };
 const draft={kind:'tcm-cloud',version:2,action:'沖銷',actor:'負責人',note:'盤點更正',lines:[line]};
 await m.directReview(draft,(html,fn,label,cancel)=>dialogs.push({html,fn,label,cancel}),async()=>{},()=>{});
 assert.equal(dialogs[0].label,'確認沖銷這筆進貨');
 assert.equal(dialogs[0].cancel,undefined);
 assert.match(dialogs[0].html,/沖銷原因：盤點更正/);assert.match(dialogs[0].html,/沖銷後庫存/);
 await dialogs[0].fn();
 assert.match(dialogs[1].html,/進貨已沖銷/);assert.match(dialogs[1].html,/已還原/);
 assert.match(dialogs[1].html,/單價 135 → 120/);
 assert.equal(dialogs[1].label,'完成');
 assert.equal(dialogs[1].cancel,null,'posted receipts must not offer to return and edit');
 for(const {html} of dialogs){
  assert.match(html,/原進貨金額合計：NT\$ 135/);
  assert.match(html,/原單價（元／瓶）/);assert.doesNotMatch(html,/訂貨不增加庫存/);
 }
});

test('client needs login, uses authenticated API deployment, and coalesces six sheet reads',async t=>{
 const m=await client(t);let calls=0;
 globalThis.fetch=async(url,init)=>{calls++;assert.ok(url.endsWith('/api-deployment:run'));assert.equal(init.headers.Authorization,'Bearer test-only');assert.equal(JSON.parse(init.body).devMode,false);return response({sheets:{A:[['x,y','"z"']]}});};
 await assert.rejects(m.runDirect('readAll'),/登入/);assert.equal(calls,0);await m.authorize();
 const list=await Promise.all(Array.from({length:6},()=>m.directSheet({name:'A'})));assert.equal(calls,1);assert.equal(await list[0].text(),'"x,y","""z"""');
 await m.directSheet({name:'A'});assert.equal(calls,2);
});
test('review escapes content, writes nothing before confirm, commits exact reviewed payload and token',async t=>{
 const m=await client(t),calls=[];let confirm,success=0;
 globalThis.fetch=async(url,init)=>{const b=JSON.parse(init.body);calls.push(b.parameters);return response(b.parameters[0]==='preview'?{token:'snapshot',lines:[{name:'<img onerror=x>',quantity:3,before:2,after:5}]}:{message:'ok'});};
 const draft={kind:'tcm-cloud',id:'ERP-stable',lines:[{quantity:3}]};
 await m.directReview(draft,(html,fn)=>{assert.ok(!html.includes('<img'));assert.match(html,/&lt;img/);confirm=fn;},async()=>success++,()=>{});
 assert.deepEqual(calls.map(x=>x[0]),['preview']);draft.lines[0].quantity=99;await confirm();
 assert.equal(success,1);assert.equal(calls[1][1].lines[0].quantity,3);assert.equal(calls[1][2],'snapshot');
});
test('expired authorization and ambiguous transport failures never auto-retry a write',async t=>{
 const m=await client(t);await m.authorize();let calls=0;
 globalThis.fetch=async()=>{calls++;return new Response(JSON.stringify({error:{message:'expired'}}),{status:401});};
 await assert.rejects(m.runDirect('commit',{},'token'),/expired/);await assert.rejects(m.runDirect('commit',{},'token'),/登入/);assert.equal(calls,1);
 await m.authorize();globalThis.fetch=async()=>{calls++;throw Error('connection lost');};
 await assert.rejects(m.runDirect('commit',{},'token'),/connection lost/);assert.equal(calls,2);
});

const lossItem={sheet:'測試單方',code:'QA',name:'測試藥',total:1};
const lossDraft={kind:'tcm-loss-cumulative',version:3,date:'2026-11-03',lines:[lossItem]};
const previewLine={...lossItem,key:'k',sheetId:12,row:2,revision:7,before:0,stock:10,delta:1,stockAfter:9};
const postedLine={...previewLine,revision:8,before:1,stock:9,delta:0};
test('loss delta labels disambiguate equal codes belonging to different suppliers',async t=>{
 const m=await client(t),other={...lossItem,sheet:'另一單方',name:'乙藥',total:2};
 let html;
 globalThis.fetch=async()=>response({token:'s',lines:[previewLine,{...previewLine,...other,delta:2}]});
 await m.directReview({...lossDraft,lines:[lossItem,other]},v=>html=v,()=>{},()=>{});
 assert.match(html,/測試單方 QA 測試藥：本次差額 1 瓶/);
 assert.match(html,/另一單方 QA 乙藥：本次差額 2 瓶/);
});
test('a rejected loss preview offers editing only on an explicit no-write reply for an editable slip',async t=>{
 const m=await client(t);
 for(const state of ['draft','submitted','lost reply','malformed']){
  const ops=[],dialogs=[];let conflicts=0,editing=0,posted=0;
  globalThis.fetch=async(url,init)=>{
   const [op,draft]=JSON.parse(init.body).parameters;ops.push(op);
   assert.equal(draft.reportLossConflict,true);
   if(op==='preview')return response({token:'snapshot',lines:[previewLine]});
   if(state==='lost reply')throw Error('雲端資料已變動，請重新預覽後再確認');
   return response({rejected:'LOSS_PREVIEW_CHANGED',written:state==='malformed'?undefined:false});
  };
  await m.directReview(lossDraft,(html,fn,label)=>dialogs.push({html,fn,label}),()=>posted++,()=>{},{
   onReturn:()=>editing++,
   onLossConflict:async()=>{conflicts++;return state==='draft';}
  });
  await dialogs[0].fn();
  const dialog=dialogs.at(-1),known=state==='draft'||state==='submitted';
  assert.deepEqual(ops,['preview','commit']);
  assert.equal(conflicts,Number(known));
  assert.match(dialog.html,known?/這次未入帳/:/結果尚待核對/);
  assert.equal(dialog.label,state==='draft'?'返回修改':'返回核對');
  await dialog.fn();assert.equal(editing,Number(state==='draft'));
  assert.equal(posted,0);
 }
});
test('one preview and one commit still require an independent read before showing the loss receipt',async t=>{
 const m=await client(t),ops=[];let confirm,success=0,refreshAt;
 globalThis.fetch=async(url,init)=>{
  const [op,draft,token]=JSON.parse(init.body).parameters;ops.push(op);
  assert.deepEqual(draft,lossDraft);
  if(op==='commit'){assert.equal(token,'snapshot');return response({message:'ok'});}
  return response({token:'snapshot',lines:[ops.includes('commit')?postedLine:previewLine]});
 };
 await m.directReview(lossDraft,(html,fn)=>confirm=fn,async()=>success++,()=>{},{onReadback:()=>{refreshAt=[...ops];}});
 assert.equal(success,0);await confirm();
 assert.deepEqual(ops,['preview','commit','preview']);assert.equal(success,1);
 assert.deepEqual(refreshAt,['preview','commit']);
});
test('a verified batch readback replaces both refresh calls and must match the reviewed inventory',async t=>{
 const m=await client(t);
 for(const bad of [false,true]){
  let success=0,confirm;const ops=[];
  globalThis.fetch=async(_url,init)=>{
   const [op]=JSON.parse(init.body).parameters;ops.push(op);
   if(op==='preview')return response({token:'snapshot',lines:[previewLine]});
   const item={...lossItem,stock:bad?12:9,posted:1,row:3};
   return response({message:'ok',readback:{lines:[postedLine],completion:[],grid:{date:lossDraft.date,loss:[item]}}});
  };
  await m.directReview(lossDraft,(_html,fn)=>confirm=fn,r=>{success++;assert.equal(r.readback.grid.loss[0].stock,9);},()=>{},{onReadback:()=>assert.fail('duplicate grid read')});
  await confirm();
  assert.deepEqual(ops,['preview','commit']);assert.equal(success,bad?0:1);
 }
});
test('a submitted item can never rely on a deferred stock display for its receipt',async t=>{
 const m=await client(t),dialogs=[];
 globalThis.fetch=async(url,init)=>{
  const [op]=JSON.parse(init.body).parameters;
  if(op==='preview')return response({token:'snapshot',lines:[previewLine]});
  const item={...lossItem,stock:9,posted:1,row:3,pendingFormula:true};
  return response({message:'ok',readback:{lines:[postedLine],completion:[],grid:{date:lossDraft.date,loss:[item]}}});
 };
 let posted=0;
 await m.directReview({...lossDraft,deferFormulaStock:true},(html,fn)=>dialogs.push({html,fn}),()=>posted++,()=>{});
 await dialogs[0].fn();
 assert.equal(posted,0);
 assert.match(dialogs.at(-1).html,/結果尚待核對/);
});
test('a missing line or changed stock, identity, revision, cumulative amount or completion cannot produce a success receipt',async t=>{
 const m=await client(t),draft={...lossDraft,completionSheets:[lossItem.sheet]};
 const state={sheet:lossItem.sheet,date:draft.date,eligibleComplete:true,eligibleCount:1,pendingCount:0,afterFingerprint:'after',fingerprint:'after'};
 for(const mismatch of [{delta:1},{stock:8},{stockAfter:8},{code:'other'},{revision:9},{before:0},{total:3},'missing','extra','fingerprint','incomplete']){
  const dialogs=[];let writes=0,success=0;
  globalThis.fetch=async(url,init)=>{
   const [op]=JSON.parse(init.body).parameters;
   if(op==='commit'){writes++;return response({message:'ok'});}
   if(!writes)return response({token:'snapshot',lines:[previewLine],completion:[state]});
   const lines=mismatch==='missing'?[]:mismatch==='extra'?[postedLine,postedLine]:[{...postedLine,...mismatch}];
   return response({lines,completion:[{...state,eligibleComplete:mismatch!=='incomplete',fingerprint:mismatch==='fingerprint'?'different':'after'}]});
  };
  await m.directReview(draft,(html,fn)=>dialogs.push({html,fn}),()=>success++,()=>{});
  await dialogs[0].fn();
  assert.equal(writes,1);assert.equal(success,0,JSON.stringify(mismatch));
  assert.match(dialogs.at(-1).html,/結果尚待核對/);
 }
});

test('a verified loss shows a separate display warning on the receipt, without inviting a second posting',async t=>{
 const m=await client(t),dialogs=[];
 let status='',writes=0;
 globalThis.fetch=async(_url,init)=>{
  const op=JSON.parse(init.body).parameters[0];
  if(op==='commit'){
   writes++;
   return response({message:'已完成 1 項差額入帳。',warning:'耗損表顯示尚未更新，請按「載入已入帳耗損」。<b>甲</b>'});
  }
  return response({token:'snapshot',lines:[writes?postedLine:previewLine]});
 };
 await m.directReview(lossDraft,(html,fn)=>dialogs.push({html,fn}),async()=>{},s=>status=s);
 await dialogs[0].fn();
 assert.equal(writes,1);
 assert.match(dialogs[1].html,/已讀回核對/);
 assert.match(dialogs[1].html,/耗損表顯示尚未更新/);
 assert.match(dialogs[1].html,/不必重複入帳/);
 assert.doesNotMatch(dialogs[1].html,/<b>甲/);
 assert.doesNotMatch(status,/。；/);
});

test('loss preview offers its return callback only before commit',async t=>{
 const m=await client(t),calls=[],dialogs=[];
 let returns=0;
 globalThis.fetch=async(_url,init)=>{
  const [op]=JSON.parse(init.body).parameters;
  calls.push(op);
  if(op==='commit')throw Error('lost reply');
  return response({token:'snapshot',lines:[{delta:1}]});
 };
 const draft={kind:'tcm-loss-cumulative',lines:[{total:1}]};
 const review=()=>m.directReview(draft,(html,confirm,label,backLabel,back)=>dialogs.push({html,confirm,back}),
  ()=>assert.fail('write outcome is unknown'),()=>{},{onReturn:()=>returns++});
 await review();
 await dialogs.at(-1).back();
 assert.equal(returns,1);
 assert.deepEqual(calls,['preview']);
 await review();
 await dialogs.at(-1).confirm();
 assert.match(dialogs.at(-1).html,/結果尚待核對/);
 assert.equal(dialogs.at(-1).back,undefined);
 assert.equal(calls.filter(op=>op==='commit').length,1);
 assert.equal(returns,1);
});

test('API snapshot stays stable when transport reorders nested object keys',()=>{
 const {c}=server();
 c.lossV3Preview=d=>({token:JSON.stringify(d),lines:[]});
 c.lossV3Commit=(d,t)=>{assert.equal(JSON.stringify(d),t);return {message:'ok'};};
 const a={kind:'tcm-loss-cumulative',date:'2026-10-29',lines:[{sheet:'科達單方',code:'QA',total:1}]};
 const b={lines:[{total:1,code:'QA',sheet:'科達單方'}],date:'2026-10-29',kind:'tcm-loss-cumulative'};
 c.erpDirect('commit',b,c.erpDirect('preview',a).token);
 b.lines[0].total=2;
 assert.throws(()=>c.erpDirect('commit',b,c.erpDirect('preview',a).token));
});

test('staff lookup takes a single formatted column read when available',()=>{
 const {c}=server();
 let values=[['員工姓名'],[' 甲 '],[],['乙'],['乙']];
 c.Sheets={Spreadsheets:{Values:{get(id,range){
  assert.equal(id,'stock');assert.equal(range,"'員工名冊'!B:B");return {values};
 }}}};
 assert.deepEqual(Array.from(c.erpDirect('readStaff').names),['甲','乙']);
 values=[['bad']];assert.throws(()=>c.erpDirect('readStaff'),/B1/);
 values=[['員工姓名']];assert.throws(()=>c.erpDirect('readStaff'),/尚未填寫/);
});

test('staff RPC reads only B names, trims blanks, deduplicates and checks header',()=>{
 const {c}=server(),ranges=[];let header='員工姓名';
 c.SpreadsheetApp.openById=id=>{assert.equal(id,'stock');return {getSheetByName:name=>{assert.equal(name,'員工名冊');return {getLastRow:()=>5,getRange:(...args)=>{ranges.push(args);return {getDisplayValue:()=>header,getDisplayValues:()=>[[' 甲 '],[''],['甲'],['乙']]};}};}};};
 assert.deepEqual(Array.from(c.erpDirect('readStaff').names),['甲','乙']);assert.deepEqual(ranges,[[1,2],[2,2,4,1]]);
 header='其他';assert.throws(()=>c.erpDirect('readStaff'),/B1/);
});


test('commit lock ignores a second confirmation while the first request is pending',async t=>{
 const m=await client(t);let confirm,release,writes=0,success=0;const statuses=[];
 globalThis.fetch=async(u,init)=>{const op=JSON.parse(init.body).parameters[0];if(op==='commit'){writes++;await new Promise(r=>release=r);return response({message:'ok'});}return response({token:'p',lines:[]});};
 await m.directReview({kind:'tcm-cloud',lines:[]},(h,fn)=>confirm=fn,async()=>success++,s=>statuses.push(s));
 const first=confirm();await Promise.resolve();await confirm();assert.equal(writes,1);release();await first;assert.equal(success,1);
});
test('ambiguous commit displays a visible pending result and never retries automatically',async t=>{
 const m=await client(t);let confirm,writes=0,success=0;const dialogs=[];
 globalThis.fetch=async(u,init)=>{if(JSON.parse(init.body).parameters[0]==='commit'){writes++;throw Error('<network lost>');}return response({token:'p',lines:[]});};
 let buttons;
 await m.directReview({kind:'tcm-cloud',lines:[]},(h,fn,label,cancel)=>{dialogs.push(h);confirm=fn;buttons=[label,cancel];},async()=>success++,()=>{});
 await confirm();assert.equal(writes,1);assert.equal(success,0);assert.match(dialogs.at(-1),/結果尚待核對/);assert.match(dialogs.at(-1),/&lt;network lost&gt;/);assert.ok(!dialogs.at(-1).includes('同步完成'));
 assert.deepEqual(buttons,['返回核對',null]);
});


test('receipt quantity revision matches identity, preserves price and rejects invalid or duplicate rows',async t=>{
 const m=await client(t),a={sheet:'科達單方',code:'A',name:'甲',quantity:2,unitPriceCents:12345},b={sheet:'天明單方',code:'A',name:'甲',quantity:3};
 const d={kind:'tcm-cloud',action:'進貨',id:'same',lines:[a,b]};
 const n=m.revisedReceipt(d,[b,a],['4','5']);assert.equal(n.lines[0].quantity,5);assert.equal(n.lines[1].quantity,4);assert.equal(n.lines[0].unitPriceCents,12345);assert.equal(d.lines[0].quantity,2);assert.equal(n.id,'same');
 for(const v of ['',0,-1,1.5,1000001,'bad'])assert.throws(()=>m.revisedReceipt(d,[a,b],[v,3]),/整數/);
 assert.throws(()=>m.revisedReceipt(d,[a,a],[2,3]),/品項/);
});

test('edited receipt cannot commit old preview and needs a second confirmation with fresh token',async t=>{
 const m=await client(t);let confirm,inputs=[],previews=0,commits=0,updated;
 const root={querySelectorAll:s=>s==='[data-review-qty]'?inputs:[],querySelector:()=>({textContent:'',outerHTML:''})};
 globalThis.document.querySelector=s=>s==='#confirm-detail'?root:{textContent:''};
 const d={kind:'tcm-cloud',version:2,action:'進貨',id:'same',lines:[{sheet:'科達單方',code:'A',name:'甲',quantity:2,unitPriceCents:10000}]};
 globalThis.fetch=async(u,init)=>{const [op,payload,token]=JSON.parse(init.body).parameters;
  if(op==='commit'){commits++;assert.equal(token,'preview-2');assert.equal(payload.lines[0].quantity,4);return response({message:'ok',lines:payload.lines});}
  previews++;return response({token:'preview-'+previews,lines:payload.lines.map(l=>({...l,before:10,after:10+l.quantity,amountCents:l.quantity*l.unitPriceCents}))});};
 const ask=(html,fn)=>{confirm=fn;inputs=[{value:String(previews===1?2:4),addEventListener(){}}];};
 await m.directReview(d,ask,async()=>{},()=>{},{onDraftChange:n=>updated=n});
 inputs[0].value='4';await confirm();assert.equal(previews,2);assert.equal(commits,0);assert.equal(updated.lines[0].quantity,4);
 await confirm();assert.equal(commits,1);
});

test('isolated order and receipt review only requests previews before confirmation',async t=>{
 const m=await client(t);
 const item={sheet:'科達單方',code:'QA20261120A',name:'ERP驗收專用・非藥品',quantity:1};
 const stock=0,requests=[];
 globalThis.fetch=async(_,init)=>{
  const [op,draft]=JSON.parse(init.body).parameters;
  requests.push(op);
  assert.equal(op,'preview');
  const order=draft.action==='訂貨';
  return response({token:'fixture',lines:[{...item,before:stock,after:order?stock:stock+1,...(order?{orderBefore:'',orderAfter:1}:{})}]});
 };
 for(const action of ['訂貨','進貨']){
  let dialog;
  await m.directReview({kind:'tcm-cloud',version:2,id:'ERP-QA-preview',action,actor:'黃泰祥',lines:[item]},
   (markup,confirm)=>{dialog={markup,confirm};},
   ()=>assert.fail('a cancelled preview must not report success'),
   ()=>{},{returnLabel:'返回修改'});
  assert.match(dialog.markup,/QA20261120A/);
  assert.match(dialog.markup,action==='訂貨'?/<td data-label="入帳後預計庫存">1<\/td>/:/未提供/);
  dialog=null;
 }
 assert.deepEqual(requests,['preview','preview']);
});

const receiptLinkItem={sheet:'科達單方',code:'QA-LINK',name:'合成關聯品項'};
const receiptLinkId='SH-12345678-1234-1234-1234-123456789abc';
const receiptLink=(quantity)=>({shortageId:receiptLinkId,sheet:receiptLinkItem.sheet,code:receiptLinkItem.code,quantity});
const linkedReceipt=(quantity,link)=>({kind:'tcm-cloud',version:1,action:'進貨',id:'ERP-preview-fixture',date:'2026-11-20',actor:'QA',note:'',lines:[{...receiptLinkItem,quantity}],...(link===undefined?{}:{shortageLinks:[receiptLink(link)]})});

test('receipt review revises full links, clamps explicit partial links, and never creates links',async t=>{
 const m=await client(t);
 for(const [before,link,after,expected] of [[4,4,1,1],[1,1,2,2],[4,2,5,2],[4,2,1,1],[4,undefined,1,undefined]]){
  const d=linkedReceipt(before,link),original=structuredClone(d);
  const result=m.revisedReceipt(d,d.lines,[String(after)]);
  assert.equal(result.lines[0].quantity,after);
  assert.equal(result.shortageLinks?.[0]?.quantity,expected);
  assert.deepEqual(d,original);
  assert.equal(cloudDraft(result).shortageLinks?.[0]?.quantity,expected);
 }
 const d=linkedReceipt(4,4);
 for(const v of ['',0,-1,'0.5',1000001])assert.throws(()=>m.revisedReceipt(d,d.lines,[v]),/進貨數量須為/);
 assert.throws(()=>m.revisedReceipt({...d,action:'訂貨'},d.lines,[1]),/僅支援進貨/);
});

test('receipt partial-link intent stays conservative over fresh preview and adding a separate item',async t=>{
 const m=await client(t);
 const savedOption=globalThis.Option;globalThis.Option=class {constructor(text,value){this.text=text;this.value=value;}};
 t.after(()=>{if(savedOption===undefined)delete globalThis.Option;else globalThis.Option=savedOption;});
 const nodes=new Map(), calls=[], labels=[];let inputs=[],confirm;
 const node=s=>{
  if(!nodes.has(s))nodes.set(s,{value:'',textContent:'',add(){},replaceChildren(){},append(){},addEventListener(){},close(){},querySelector:node});
  return nodes.get(s);
 };
 const root={querySelectorAll:s=>s==='[data-review-qty]'?inputs:[],querySelector:node};
 globalThis.document.querySelector=s=>s==='#confirm-detail'?root:node(s);
 globalThis.fetch=async(_u,init)=>{
  const [op,payload]=JSON.parse(init.body).parameters;
  assert.equal(op,'preview');
  assert.equal(Object.hasOwn(payload,'receiptLinkBasis'),false);
  const canonical=cloudDraft(payload);
  calls.push(canonical);
  return response({token:'p'+calls.length,lines:canonical.lines.map(l=>({...l,before:0,after:l.quantity}))});
 };
 const ordinary={name:'科達單方',brand:'科達',category:'單方',drug:'合成無關聯',code:'QA-UNLINKED',bottles:0};
 const d=linkedReceipt(4,2),original=structuredClone(d);
 const ask=(html,fn)=>{
  confirm=fn;
  labels.push(html);
  inputs=calls.at(-1).lines.map(l=>({value:String(l.quantity),addEventListener(){}}));
 };
 await m.directReview(d,ask,()=>assert.fail('preview only'),s=>{}, {onDraftChange:()=>{},receiptRows:()=>[ordinary]});
 assert.match(labels.at(-1),/本次實收/);
 assert.match(labels.at(-1),/缺藥關聯 2 瓶/);
 assert.match(labels.at(-1),/修改後需要重新核對/);
 inputs[0].value='1';
 await confirm();
 assert.deepEqual([calls[1].lines[0].quantity,calls[1].shortageLinks[0].quantity],[1,1]);
 node('[data-add-brand]').value=ordinary.brand;node('[data-add-category]').value=ordinary.category;
 node('[data-add-name]').value=ordinary.drug;node('[data-add-code]').value=ordinary.code;node('[data-add-qty]').value='1';
 await node('[data-add-submit]').onclick();
 assert.equal(calls[2].lines.length,2);assert.equal(calls[2].shortageLinks.length,1);
 inputs[0].value='3';
 await confirm();
 assert.deepEqual([calls[3].lines[0].quantity,calls[3].shortageLinks[0].quantity],[3,1]);
 assert.match(labels.at(-1),/缺藥關聯 1 瓶/);
 assert.deepEqual(d,original);
});

test('order forecast adds quantity without changing actual backend stock',async t=>{
 const m=await client(t);
 for(const before of [5,0,'未建檔']){
  const item={sheet:'天明單方',code:'A001',name:'大黃濃縮錠',quantity:5};
  const line={...item,before,after:before,orderAfter:5};
  globalThis.fetch=async()=>response({token:'p',lines:[line]});
  let html;
  await m.directReview({kind:'tcm-cloud',version:2,action:'訂貨',lines:[item]},s=>html=s,async()=>{},()=>{});
  assert.ok(html.includes('data-label="入帳後預計庫存">'+(before===5?10:before===0?5:'待核對')));
  assert.equal(line.after,before);
 }
});

test('a new order or receipt is editable only if the server confirms this ID did not write',async t=>{
 const m=await client(t);
 for(const action of ['進貨','訂貨','沖銷','取消訂貨'])for(const state of ['different ID','unknown','malformed','stale','displaced']){
  const line={sheet:'測試單方',name:'甲',code:'001',quantity:2,before:14,after:16};
  const d={kind:'tcm-cloud',id:'ERP-new-order',action,lines:[line],actor:'測試'};
  const dialogs=[],calls=[];let changed=0,success=0;
  globalThis.fetch=async(url,init)=>{
   const [op,input]=JSON.parse(init.body).parameters;calls.push([op,input]);
   if(op==='preview')return response({token:'snapshot',lines:[line]});
   if(state==='unknown')throw Error('雲端資料已變動，請重新預覽');
   return response({rejected:'CLOUD_PREVIEW_CHANGED',id:state==='different ID'?'ERP-prior':d.id,written:state==='malformed'?undefined:false});
  };
  await m.directReview(d,(html,fn,label)=>dialogs.push({html,fn,label}),()=>success++,()=>{},{
   refreshView:'order',beforeCommit:reviewed=>assert.deepEqual(reviewed,d),
   onCloudConflict:async()=>{changed++;return state==='stale'?'請重新預覽。':'';}
  });
  await dialogs[0].fn();
  const dialog=dialogs.at(-1),known=['stale','displaced'].includes(state);
  assert.equal(success,0);assert.equal(changed,Number(known));
  assert.deepEqual(calls,[['preview',d],['commit',{...d,reportCloudConflict:true,refreshView:'order'}]]);
  assert.match(dialog.html,known?/這次未入帳/:/結果尚待核對/);
  assert.equal(dialog.label,state==='stale'?'返回修改':'返回核對');
  if(!known&&action==='訂貨')assert.match(dialog.html,/處理上一筆訂貨/);
 }
});
test('the server never stores refresh flags or turns an optional refresh failure into a failed write',()=>{
 const {c}=server();let writes=0;
 const d={kind:'tcm-cloud',id:'ERP-new',action:'訂貨'};
 c.erpCommit=(draft,token,report)=>{writes++;assert.deepEqual({...draft},d);assert.equal(report,true);return {id:d.id,message:'ok'};};
 c.erpSupplierInventoryCatalog_=()=>{throw Error('read interrupted')};
 const post=()=>c.erpDirect('commit',{...d,reportCloudConflict:true,refreshView:'order'},'snapshot');
 assert.equal(post().message,'ok');assert.equal(writes,1);
 c.erpSupplierInventoryCatalog_=()=>({updated:true});
 assert.equal(post().catalog.updated,true);assert.equal(writes,2);
 c.erpCommit=()=>({id:d.id,rejected:'CLOUD_PREVIEW_CHANGED',written:false});
 assert.equal(post().catalog,undefined);
});

test('history uses only configured books, validates each range, and pads all display cells',()=>{
 const {c}=server();let fail='',calls=0;
 c.ScriptApp={getOAuthToken:()=> 'fixture'};
 c.UrlFetchApp={fetchAll:requests=>{
  calls++;assert.equal(requests.length,2);
  return requests.map(r=>{
   const url=new URL(r.url),book=url.pathname.split('/').at(-2),ranges=url.searchParams.getAll('ranges');
   assert.equal(url.origin,'https://sheets.googleapis.com');assert.equal(r.followRedirects,false);
   assert.deepEqual(ranges,book==='stock'?["'inventory'!A:I","'loss'!A:N"]:["'orders'!A:I"]);
   return {getResponseCode:()=>fail==='network'?503:200,getContentText:()=>JSON.stringify({
    spreadsheetId:fail==='id'?'wrong':book,valueRanges:ranges.map(range=>({range:fail==='range'?'other!A1:I20':range,values:[[book,range]]}))
   })};
  });
 }};
 const data=c.erpDirect('readHistory',{book:'untrusted'});
 assert.equal(calls,1);assert.equal(data.loss[0].length,14);
 assert.equal(data.inventory[0][0],'stock');assert.equal(data.orders[0].length,9);assert.equal(data.orders[0][8],'');
 for(fail of ['network','id','range'])assert.throws(()=>c.erpDirect('readHistory'));
});
test('a rejected draft restores only its own reservation, never a prior unresolved request',async t=>{
 const m=await client(t),key='tcm-cloud-pending-v1';
 const pending=JSON.stringify({id:'ERP-new'}),done=JSON.stringify({id:'ERP-old',verified:true});
 const other=JSON.stringify({id:'ERP-next'});
 for(const [current,before,expected,safe] of [[pending,null,null,true],[pending,done,done,true],[other,done,other,false],[pending,other,pending,false],[null,null,null,false]]){
  let raw=current;const storage={getItem:k=>k===key?raw:null,setItem:(k,v)=>{assert.equal(k,key);raw=v;},removeItem:k=>{assert.equal(k,key);raw=null;}};
  assert.equal(await m.restoreNewSubmission(pending,before,storage),safe);
  assert.equal(raw,expected);
 }
});

test('preview with receipt catalog stays read-only, scoped, optional and bound to the exact ID',()=>{
 const {c,calls}=server();
 const d={kind:'tcm-cloud',id:'ERP-preview',action:'進貨',lines:[{quantity:3}]};
 c.erpReceiptGrid_=()=>({catalog:{sources:['fixture']}});
 const read=previewReceipt=>c.erpDirect('readOrderCatalog',{receipt:true,previewReceipt});
 const result=read(d);
 assert.equal(result.receiptPreview.id,d.id);assert.equal(result.receiptPreview.token,'token');
 assert.equal(read({...d,action:'訂貨'}).receiptPreview,undefined);
 c.erpPreview=()=>{throw Error('no longer matches')};
 assert.equal(read(d).receiptPreview,undefined);assert.equal(read(d).sources[0],'fixture');
 assert.equal(calls.filter(Array.isArray).length,0);
});
test('a bundled receipt preview cannot be reused after the operator edits the quantity',async t=>{
 const m=await client(t);let confirm,inputs=[],previews=0,commits=0;
 const root={querySelectorAll:s=>s==='[data-review-qty]'?inputs:[],querySelector:()=>({textContent:'',outerHTML:''})};
 globalThis.document.querySelector=s=>s==='#confirm-detail'?root:{textContent:''};
 const line={sheet:'科達單方',code:'A',name:'甲',quantity:2};
 const d={kind:'tcm-cloud',version:1,action:'進貨',id:'same',lines:[line]};
 globalThis.fetch=async(u,init)=>{
  const [op,payload,token]=JSON.parse(init.body).parameters;
  if(op==='commit'){commits++;assert.equal(token,'edited');assert.equal(payload.lines[0].quantity,4);return response({id:d.id,message:'ok',lines:payload.lines});}
  previews++;return response({token:'edited',lines:payload.lines});
 };
 const options={receiptPreview:{id:d.id,token:'initial',lines:[line]},onDraftChange:()=>{}};
 await m.directReview(d,(_html,ok)=>{confirm=ok;inputs=[{value:previews?'4':'2',addEventListener(){}}];},()=>{},()=>{},options);
 assert.equal(previews,0);inputs[0].value='4';await confirm();
 assert.equal(previews,1);assert.equal(commits,0);
 await confirm();assert.equal(commits,1);
});

test('an incomplete transaction acknowledgement never clears the form or announces success',async t=>{
 const m=await client(t);
 const line={sheet:'測試單方',name:'甲',code:'001',quantity:2,before:14,after:16};
 const d={kind:'tcm-cloud',id:'ERP-this-order',action:'訂貨',lines:[line],actor:'測試'};
 for(const result of [{},{id:'ERP-other',lines:[line]},{id:d.id,lines:[]},{id:d.id,lines:[{...line,code:'002'}]},{id:d.id,lines:[{...line,quantity:1}]}]){
  const dialogs=[];let success=0;
  globalThis.fetch=async(url,init)=>response(JSON.parse(init.body).parameters[0]==='preview'?{token:'p',lines:[line]}:result);
  await m.directReview(d,(html,fn)=>dialogs.push({html,fn}),()=>success++,()=>{},{refreshView:'order'});
  await dialogs[0].fn();
  assert.equal(success,0);assert.match(dialogs.at(-1).html,/結果尚待核對/);
 }
});
test('a reservation lost to another tab does not direct the user to a nonexistent submission',async t=>{
 const m=await client(t),dialogs=[],calls=[];
 const line={sheet:'測試單方',name:'甲',code:'001',quantity:2,before:14,after:14};
 globalThis.fetch=async(url,init)=>{calls.push(JSON.parse(init.body).parameters[0]);return response({token:'p',lines:[line]})};
 await m.directReview({kind:'tcm-cloud',id:'ERP-race',action:'訂貨',lines:[line],actor:'測試'},(html,fn)=>dialogs.push({html,fn}),()=>assert.fail(),()=>{},{
  refreshView:'order',beforeCommit:()=>{throw Error('訂單狀態已變更，請重新預覽。')}
 });
 await dialogs[0].fn();
 assert.deepEqual(calls,['preview']);
 assert.match(dialogs.at(-1).html,/尚未送出/);
 assert.doesNotMatch(dialogs.at(-1).html,/按「處理上一筆訂貨」/);
});

test('sorted receipt edits follow the preview identity and only commit the freshly verified draft',async t=>{
 const m=await client(t),calls=[],dialogs=[];
 const lines=[
  ['A1023','白芍',2,9,240],['A1027','白朮',6,14,290],['A083','陳皮',6,7,180],
  ['A1024','白芷',3,4,180],['A1034','肉蓯蓉',1,4,450],['A1051','板藍根',1,3,200]
 ].map(([code,name,quantity,before,price])=>({sheet:'科達單方',code,name,quantity,before,unitPriceCents:price*100}));
 const d={kind:'tcm-cloud',version:2,action:'進貨',id:'ERP-fixture',date:'2026-12-22',actor:'測試',lines:lines.map(({before,...r})=>r)};
 d.shortageLinks=[{sheet:lines[1].sheet,code:lines[1].code,quantity:4,shortageId:'fixture'}];
 const original=structuredClone(d),commit={},summary={},note={};
 let edited,root,success=0;
 globalThis.document.querySelector=s=>s==='#confirm-detail'?root:s==='#commit'?commit:null;
 globalThis.fetch=async(_url,init)=>{
  const [op,payload,token]=JSON.parse(init.body).parameters;
  calls.push([op,payload,token]);
  const reversed=payload.lines.map((l,i)=>({...l,before:lines[i].before,after:lines[i].before+l.quantity,amountCents:l.quantity*l.unitPriceCents})).reverse();
  return response({token:'token-'+calls.length,id:payload.id,lines:reversed});
 };
 const ask=(html,confirm)=>{
  const rows=calls.at(-1)[1].lines.slice().reverse().map((l,i)=>{
   const cells=new Map(),row={code:l.code,classList:{toggle(_,v){row.edited=v;}},querySelector(s){
    if(s==='[data-receipt-link]'&&l.code!=='A1027')return null;
    if(!cells.has(s))cells.set(s,{});
    return cells.get(s);
   }};
   row.input={value:String(l.quantity),closest:()=>row,addEventListener(name,cb){this[name]=cb;}};
   row.steps=[-1,1].map(step=>({dataset:{reviewStep:String(step),reviewIndex:String(i)}}));
   return row;
  });
  const body={rows,replaceChildren(...list){this.rows=list;}};
  const buttons=['code','quantity','before','after'].map(orderSort=>({
   dataset:{orderSort},parentElement:{setAttribute(k,v){this[k]=v;},removeAttribute(k){delete this[k];}},
   querySelector:()=>({}),addEventListener(name,handler){this[name]=handler;}
  }));
  const table={parentElement:{},tBodies:[body],dataset:{},querySelectorAll:()=>buttons};
  root={querySelectorAll:s=>s==='[data-review-qty]'?body.rows.map(r=>r.input):body.rows.flatMap(r=>r.steps),
   querySelector:s=>s.startsWith('table')?table:s==='[data-review-note]'?note:summary};
  dialogs.push({html,confirm,body,buttons});
 };
 await m.directReview(d,ask,()=>success++,()=>{},{refreshView:'receipt',onDraftChange:next=>edited=next});
 const first=dialogs[0];
 assert.match(first.html,/data-receipt-review/);
 assert.match(first.html,/進貨金額合計：NT\$ 4,490/);
 assert.match(first.html,/共 6 項.*19 瓶/);
 assert.deepEqual(first.body.rows.map(r=>r.input.value),['6','6','3','2','1','1']);
 const row=first.body.rows.find(r=>r.code==='A1027');
 first.buttons[0].click();
 row.steps[0].onclick();
 assert.equal(edited.lines.find(l=>l.code==='A1027').quantity,5);
 assert.equal(row.querySelector('[data-label="入帳後庫存"]').textContent,'19');
 assert.equal(row.querySelector('[data-label="小計（元）"]').textContent,'NT$ 1,450');
 assert.match(summary.innerHTML,/共 6 項.*18 瓶/);
 assert.match(summary.innerHTML,/NT\$ 4,200/);
 assert.equal(commit.textContent,'重新核對數量');
 assert.equal(row.edited,true);
 row.input.value='';row.input.input();
 assert.doesNotMatch(summary.innerHTML,/4,200/);
 assert.equal(row.querySelector('[data-label="入帳後庫存"]').textContent,'—');
 assert.equal(commit.disabled,true);
 const other=first.body.rows.find(r=>r.code==='A1023');
 other.input.value='';other.input.input();
 row.input.value='2';row.input.input();
 assert.equal(edited.lines[1].quantity,2);
 assert.equal(edited.lines[0].quantity,2);
 assert.equal(edited.shortageLinks[0].quantity,2);
 assert.equal(row.querySelector('[data-receipt-link]').textContent,'缺藥關聯 2 瓶');
 assert.match(note.textContent,/上次有效/);
 row.input.value='';row.input.input();
 assert.equal(row.querySelector('[data-receipt-link]').textContent,'');
 row.steps[1].onclick();assert.equal(row.input.value,'3');
 other.input.value='2';other.input.input();
 assert.equal(commit.disabled,false);
 row.input.value='12';row.input.input();
 first.buttons[1].click();first.buttons[1].click();
 assert.equal(first.body.rows[0],row);
 row.steps[1].onclick();
 assert.equal(edited.lines[1].quantity,13);
 first.buttons[3].click();
 assert.equal(first.body.rows.at(-1),row);
 assert.deepEqual(calls.map(c=>c[0]),['preview']);
 await first.confirm();
 assert.deepEqual(calls.map(c=>c[0]),['preview','preview']);
 assert.equal(dialogs[1].buttons[3].parentElement['aria-sort'],'ascending');
 assert.equal(dialogs[1].body.rows.at(-1).code,'A1027');
 await dialogs[1].confirm();
 assert.deepEqual(calls.map(c=>c[0]),['preview','preview','commit']);
 const expected=structuredClone(original);expected.lines[1].quantity=13;
 assert.deepEqual(calls[1][1],expected);
 assert.deepEqual(calls[2][1],{...expected,refreshView:'receipt'});
 assert.equal(calls[2][2],'token-2');
 assert.equal(success,1);
 assert.deepEqual(d,original);
});

test('changed daily totals require a fresh preview before a single commit and verified readback',async t=>{
 const m=await client(t),calls=[],dialogs=[];
 let success=0,root,active,commit={},returns=[];
 globalThis.document.querySelector=s=>s==='#confirm-detail'?root:s==='#commit'?commit:null;
 const d={...lossDraft,actor:'甲',reason:'',lines:[{...lossItem,total:6}]};
 const ask=(html,confirm,label,_cancel,back)=>{
  const row={classList:{toggle(){}},querySelector:()=>({}),cells:[{},{},{},{},{},{}]};
  const input={value:String(active.lines[0].total),setAttribute(){},classList:{toggle(){}},closest:()=>row,addEventListener(n,fn){this[n]=fn;}};
  const steps=[-1,1].map(n=>({dataset:{reviewStep:String(n),reviewIndex:'0'}}));
  const nodes=new Map(),node=s=>{
   if(!nodes.has(s))nodes.set(s,{value:'',classList:{toggle(){}},addEventListener(n,fn){this[n]=fn;}});
   return nodes.get(s);
  };
  const table={dataset:{},tBodies:[{rows:[row],replaceChildren(){}}],querySelectorAll:()=>[]};
  root={querySelector:s=>s.startsWith('table')?table:node(s),querySelectorAll:s=>s==='[data-review-qty]'?[input]:steps};
  dialogs.push({html,confirm,label,input,node,back});
 };
 globalThis.fetch=async(_url,init)=>{
  const [op,payload,token]=JSON.parse(init.body).parameters;
  calls.push([op,payload,token]);
  const total=payload.lines[0].total;
  const post=calls.some(c=>c[0]==='commit'),before=post?total:2,stock=post?16-total:14;
  const line={...previewLine,before,stock,total,stockAfter:16-total,delta:total-before,revision:post?8:7,date:d.date};
  return response({token:'token-'+calls.length,lines:[line]});
 };
 const open=async (draft,lossSort={})=>{
  active=draft;
  await m.directReview(draft,ask,()=>success++,()=>{},{lossSort,onReturn:edits=>returns.push(edits),onLossRevision:(edits,state)=>
   open({...draft,lines:[{...lossItem,total:edits.totals[0]}],reason:edits.reason},state)});
 };
 await open(d);
 const first=dialogs[0];assert.match(first.html,/data-loss-review/);assert.match(first.html,/今日已入帳/);
 assert.doesNotMatch(first.html,/：本次差額/);
 first.input.value='5';first.input.input();
 assert.equal(commit.textContent,'重新核對數量');
 await first.confirm();await first.confirm();
 assert.deepEqual(calls.map(c=>c[0]),['preview','preview']);
 assert.equal(calls[1][1].lines[0].total,5);
 assert.equal(commit.textContent,'確認入帳');
 await dialogs[1].confirm();
 assert.equal(success,1);assert.deepEqual(calls.map(c=>c[0]),['preview','preview','commit','preview']);
 assert.equal(calls[2][2],'token-2');assert.equal(calls[2][1].lines[0].total,5);
 assert.equal(returns.length,0);
});

test('edited orders recheck the correct items and use only the new preview token, preserving sort',async t=>{
 const m=await client(t),calls=[],dialogs=[],revisions=[],commit={},summary={},note={};
 const lines=[
  {sheet:'科達單方',code:'A1027',name:'白朮',quantity:6,unitPriceCents:29000},
  {sheet:'科達單方',code:'A083',name:'陳皮',quantity:6,unitPriceCents:18000}
 ];
 const d=cloudDraft({kind:'tcm-cloud',version:2,currency:'TWD',action:'訂貨',id:'ERP-order-update',date:'2026-12-22',actor:'測試',note:'',lines});
 let root,success=0,last;
 globalThis.document.querySelector=s=>s==='#confirm-detail'?root:s==='#commit'?commit:null;
 globalThis.fetch=async(_url,init)=>{
  const [op,payload,token]=JSON.parse(init.body).parameters;
  calls.push([op,payload,token]);
  last=payload.lines.map((l,i)=>({...l,before:i?7:14,after:i?7:14,amountCents:l.unitPriceCents*l.quantity})).reverse();
  return response({token:'checked-'+calls.length,id:payload.id,lines:last});
 };
 const ask=(html,confirm,label,_back,cancel)=>{
  const rows=last.map((l,i)=>{
   const cells=new Map(),row={code:l.code,classList:{toggle(){}},querySelector(s){
    if(!cells.has(s))cells.set(s,{});
    return cells.get(s);
   }};
   row.input={value:String(l.quantity),closest:()=>row,addEventListener(event,fn){this[event]=fn;}};
   row.steps=[-1,1].map(step=>({dataset:{reviewIndex:String(i),reviewStep:String(step)}}));
   return row;
  });
  const body={rows,replaceChildren(...r){this.rows=r;}};
  const buttons=['code','quantity','before','projected'].map(orderSort=>({
   dataset:{orderSort},parentElement:{setAttribute(k,v){this[k]=v;},removeAttribute(k){delete this[k];}},
   querySelector:()=>({}),addEventListener(name,fn){this[name]=fn;}
  }));
  const table={dataset:{},parentElement:{},tBodies:[body],querySelectorAll:()=>buttons};
  root={querySelector:s=>s.startsWith('table')?table:s==='[data-review-note]'?note:summary,
   querySelectorAll:s=>s==='[data-review-qty]'?body.rows.map(r=>r.input):body.rows.flatMap(r=>r.steps)};
  dialogs.push({html,label,confirm,cancel,body,buttons});
 };
 const options={refreshView:'order',onOrderRevision:next=>revisions.push(next),onReturn:()=>{},reviewLabel:'確認本筆訂貨並同步'};
 await m.directReview(d,ask,()=>success++,()=>{},options);
 const a=dialogs[0];
 assert.match(a.html,/data-review-qty/);
 assert.match(a.html,/共 2 項.*12 瓶/);
 a.buttons[2].click();
 const white=a.body.rows.find(r=>r.code==='A1027');
 white.steps[1].onclick();white.steps[1].onclick();
 assert.equal(white.input.value,'8');
 assert.equal(white.querySelector('[data-label="入帳後預計庫存"]').textContent,'22');
 assert.equal(white.querySelector('[data-label="訂貨小計（元）"]').textContent,'NT$ 2,320');
 assert.match(summary.innerHTML,/14 瓶.*增加 NT\$ 580.*NT\$ 3,400/);
 assert.equal(commit.textContent,'重新核對數量');
 assert.equal(calls.length,1);
 await a.confirm();await a.confirm();
 assert.deepEqual(calls.map(c=>c[0]),['preview','preview']);
 assert.deepEqual(calls[1][1],revisions[0]);
 assert.deepEqual(revisions[0].lines.map(l=>l.quantity),[8,6]);
 const b=dialogs[1];
 assert.equal(b.buttons[2].parentElement['aria-sort'],'ascending');
 assert.equal(b.label,options.reviewLabel);
 assert.match(b.html,/NT\$ 3,400/);
 await b.confirm();
 assert.deepEqual(calls[2],['commit',{...revisions[0],refreshView:'order'},'checked-2']);
 assert.equal(success,1);
 assert.equal(lines[0].quantity,6);

 await m.directReview(d,ask,()=>{},()=>{},options);
 const c=dialogs.at(-1),row=c.body.rows.find(r=>r.code==='A083');
 row.input.value='4';row.input.input();row.input.value='';row.input.input();
 assert.equal(commit.disabled,true);
 assert.doesNotMatch(summary.innerHTML,/2,460/);
 await c.cancel();await c.confirm();
 assert.deepEqual(revisions.at(-1).lines.map(l=>l.quantity),[6,4]);
 assert.equal(calls.length,4);
});
