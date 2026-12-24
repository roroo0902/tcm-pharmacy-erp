import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mountShortage} from '../web/shortage.mjs';
import {picker,pickerElement,pickerNode} from '../test-support/shortage-picker.mjs';

const item={sheet:'科達單方',code:'A1085',name:'合成甲'};
const record={...item,id:'SH-12345678-1234-1234-1234-123456789abc',revision:0,need:2,threshold:0,priority:'normal',status:'confirmed',supply:'unknown',eta:'',note:'',actor:'QA'};
const other={...item,code:'B1085',name:'合成乙'},sameName={...item,code:'A0000'};
const keys={handoff:'tcm-shortage-handoff-v1'};
const state={
 records:[record],
 substitutions:[[item,other,'FORWARD'],[other,item,'INVERSE'],[sameName,other,'WRONG CODE']].map(([from,to,note],i)=>({id:'SU-'+i,from,to,note,actor:['甲員','乙員'][i],priority:1,status:'pending'})),
 events:[{allocation:{shortageId:record.id,kind:'order',transactionId:'ERP-order123',sheet:item.sheet,code:item.code,quantity:1}}],
 orders:[{draft:{id:'ERP-order123',action:'訂貨',lines:[{...item,quantity:1}]}}],
 receipts:[]
};
async function fixture(body,stockRows=[],groups=[],ask=()=>{throw Error('unexpected dialog');}) {
 const names=['document','localStorage','sessionStorage','location','google','window'];
 const original=Object.fromEntries(names.map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));
 const nodes=new Map(),session=new Map();
 const node=id=>{if(!nodes.has(id))nodes.set(id,pickerNode(id));return nodes.get(id);};
 const tabs=['records','substitutions'].map(tab=>({dataset:{tab}}));
 const cards=['pending','low','arrival','unavailable'].map(filter=>({dataset:{filter},setAttribute(){}}));
 const buttons=Object.fromEntries(['order','receive','alternatives','edit'].map(k=>[k,{getAttribute:()=>record.id,dataset:{[k]:record.id}}]));
 const content={
  querySelector:id=>id==='#sh-retry'?null:node(id),
  querySelectorAll:k=>k==='[data-tab]'?tabs:k==='[data-filter]'?cards:buttons[k.slice(6,-1)]?[buttons[k.slice(6,-1)]]:[]
 };
 const snapshot={sources:[{name:item.sheet,brand:'科達',category:'單方',gid:1}],sheets:{[item.sheet]:[['','編號','','藥品名稱'],['','','','','','','未拆封'],...stockRows]}};
 let polling;
 const win=Object.assign(new EventTarget(),{setInterval(fn){polling=fn;return 1;},clearInterval(){polling=null;}});
 const doc=Object.assign(new EventTarget(),{querySelector:s=>s==='#content'?content:null,createElement:pickerElement});
 const mocked={
  window:win,document:doc,localStorage:{getItem:()=>null},
  sessionStorage:{getItem:k=>session.get(k)??null,setItem:(k,v)=>session.set(k,v)},
  location:{hash:'shortage'},
  google:{script:{run:{
   withSuccessHandler:ok=>({withFailureHandler:fail=>({erpOverviewCatalog:()=>ok(snapshot),erpHosted:action=>{
    if(action==='readOrderCatalog')return ok(snapshot);
    if(action==='readArrivals')return groups instanceof Error?fail(groups):ok({revision:'test',groups});
    if(action==='readShortage')return ok(state);
    return fail(Error('Unexpected RPC '+action));
   }})})
  }}}
 };
 for(const [k,value] of Object.entries(mocked))Object.defineProperty(globalThis,k,{configurable:true,writable:true,value});
 let close;
 try{
  close=mountShortage({esc:s=>String(s??''),ask});
  await new Promise(setImmediate);
  await body({node,tabs,buttons,session,location:mocked.location,content,cards,snapshot,win,doc,close,poll:()=>polling?.()});
 }finally{
  close?.();
  for(const [k,d] of Object.entries(original))d?Object.defineProperty(globalThis,k,d):delete globalThis[k];
 }
}

async function openEditDialog(stockRows){
 let html,form;
 await fixture(({buttons,doc})=>{
  form=Object.assign(new EventTarget(),{
   elements:{actor:{dataset:{}},status:{value:record.status},note:{value:'',setCustomValidity(){}}},
   querySelector:()=>({querySelector:()=>null})
  });
  const original=doc.querySelector;
  doc.querySelector=s=>s==='#shortage-edit'?form:s==='[data-close-shortage]'?{}:original(s);
  buttons.edit.onclick();
 },stockRows,[],content=>{html=content});
 return {form,html};
}

test('reopening a shortage passes the actor on that record to the roster, even when it loads later',async()=>{
 const {form}=await openEditDialog([]);
 assert.equal(form.elements.actor.dataset.restoreActor,record.actor);
});

async function openCandidateActors(){
 const actors=[];
 await fixture(({tabs,node,doc,content})=>{
  const edit=state.substitutions.map(r=>({dataset:{sub:r.id}}));
  const all=content.querySelectorAll;
  content.querySelectorAll=s=>s==='[data-sub]'?edit:all(s);
  let form;
  const original=doc.querySelector;
  doc.querySelector=s=>s==='#sub-edit'?form:original(s);
  tabs.find(t=>t.dataset.tab==='substitutions').onclick();
  for(const button of [...edit,node('#sh-new')]){
   const actor={dataset:{}};
   // No catalog entries are needed to check a saved candidate's staff selection.
   form=Object.assign(new EventTarget(),{
    elements:{actor,status:{value:'pending'},note:{setCustomValidity(){}},from:{},to:{setCustomValidity(){}}},
    querySelector:()=>({querySelector:()=>({form,querySelector:()=>({})})})
   });
   button.onclick();
   actors.push(actor.dataset.restoreActor);
  }
 },[],[],()=>{});
 return actors;
}

test('editing each substitution passes its own saved actor to the asynchronous roster',async()=>{
 const [first,second]=await openCandidateActors();
 assert.deepEqual([first,second],['甲員','乙員']);
});

test('a legacy substitution without an actor and a new candidate start with no preselection',async()=>{
 const [,,legacy,fresh]=await openCandidateActors();
 assert.deepEqual([legacy,fresh],[undefined,undefined]);
});

test('reopening a shortage never substitutes an unrelated drug when a catalog entry changed',async()=>{
 const {html}=await openEditDialog([['',item.code,'','已更名','','','99'],['','B999','','另一個品項','','','28']]);
 assert.match(html,/sh-drug-name[^>]*>合成甲</);
 assert.match(html,/sh-drug-code[^>]*>編號 A1085</);
 assert.match(html,/科達單方/);
 assert.match(html,/待核對/);
 assert.doesNotMatch(html,/已更名|99 瓶|另一個品項|select name="item"/);
});

test('a matched tracking item keeps its full number and zero stock in separate text',async()=>{
 const {html}=await openEditDialog([['',item.code,'',item.name,'','','0']]);
 assert.match(html,/編號 A1085</);
 assert.match(html,/未拆封 0 瓶/);
 assert.doesNotMatch(html,/select name="item"/);
});
test('overview shortages appear with real stock even when nonzero, and never queue a second order',()=>fixture(({node,session})=>{
 const html=node('#sh-list').innerHTML;
 assert.match(html,/部分缺藥 30%/);
 assert.match(html,/7 瓶/);
 assert.match(html,/本筆 缺藥 100%/);
 assert.equal((html.match(/data-implicit=/g)||[]).length,1);
 assert.doesNotMatch(html,/全部到貨品|等候品/);
 assert.equal(session.size,0);
},[
 ['',item.code,'',item.name,'','','8','','','','缺藥','100%'],
 ['','X01','','模擬短交品','','','7','','','','部分缺藥','30.0%'],
 ['','X02','','全部到貨品','','','8','','','','到齊','0%'],
 ['','X03','','等候品','','','7','','','','待到貨','']
],[{sheet:item.sheet,date:'2026-11-06',closed:true,lines:[
 {code:item.code,name:item.name,quantity:1,received:0},
 {code:'X01',name:'模擬短交品',quantity:10,received:7},
 {code:'X02',name:'全部到貨品',quantity:1,received:1}
]}]));

const stock=(code,drug,quantity)=>['',code,'',drug,'','',quantity,'','','','部分缺藥','99%'];
const select=(node,value)=>node('#sh-filter').oninput({target:{value}});
const rowCount=html=>(html.match(/<tr>/g)||[]).length-(html.match(/<thead>/g)||[]).length;

function multiselectFixture(body){
 const groups=[];
 return fixture(async page=>{
  const {snapshot,node}=page;
  const add=(brand,category,code,drug,qty,received)=>{
   const name=brand+category;
   snapshot.sources.push({name,brand,category,gid:snapshot.sources.length+1});
   snapshot.sheets[name]=snapshot.sheets[item.sheet].slice(0,2);
   if(!code)return;
   snapshot.sheets[name].push(stock(code,drug,qty));
   groups.push({sheet:name,date:new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Taipei'}),closed:true,lines:[{code,name:drug,quantity:10,received}]});
  };
  add('甲廠','單方','A','甲單品','0',1);
  add('甲廠','複方','B','甲複品','3',4);
  add('乙廠','單方','C','乙單品','0',7);
  add('乙廠','OTC','D','乙成品','0',5);
  add('丙廠','複方','E','丙複品','0',2);
  add('空廠','單方');
  snapshot.registry=[...snapshot.sources,{brand:'甲廠',category:'膠囊'},{brand:'乙廠',category:'藥錠'}];
  await node('#sh-reload').onclick();
  return body({...page,brands:picker(node,'brand'),categories:picker(node,'category')});
 },[],groups);
}
test('four shortage cards start at all suppliers and categories, use a union within each picker and an intersection between them',()=>multiselectFixture(({node,content,brands,categories,cards,session})=>{
 assert.doesNotMatch(content.innerHTML,/<select id="sh-(?:brand|category)"/);
 assert.equal(brands.caption(),'全部廠商');
 assert.equal(categories.caption(),'全部類別');
 assert.deepEqual(brands.checked(),['']);
 assert.deepEqual(categories.checked(),['']);
 assert.deepEqual(brands.values(),['','科達','甲廠','乙廠','丙廠','空廠']);
 assert.deepEqual(categories.disabled(),['膠囊','藥錠']);
 const counts=()=>cards.map(b=>Number(node('[data-filter="'+b.dataset.filter+'"] strong').textContent));
 brands.toggle('甲廠');
 brands.toggle('乙廠');
 categories.toggle('單方');
 categories.toggle('複方');
 assert.deepEqual(counts(),[3,2,2,2]);
 for(const [card,expected] of cards.map((c,i)=>[c,[3,2,2,2][i]])){
  card.onclick();
  assert.equal(rowCount(node('#sh-list').innerHTML),expected);
  assert.doesNotMatch(node('#sh-list').innerHTML,/丙複品|乙成品/);
  assert.deepEqual(brands.checked(),['甲廠','乙廠']);
  assert.deepEqual(categories.checked(),['單方','複方']);
 }
 node('#sh-search').oninput({target:{value:'乙單品'}});
 assert.deepEqual(counts(),[1,0,0,1]);
 node('#sh-search').oninput({target:{value:''}});
 categories.toggle('');
 brands.toggle('');
 assert.deepEqual(counts(),[5,4,4,4]);
 assert.deepEqual(brands.checked(),['']);
 assert.deepEqual(categories.checked(),['']);
 assert.equal(session.size,0);
}));

test('changing suppliers prunes incompatible categories, preserves available choices on reload and separates the two tabs',()=>multiselectFixture(async({brands,categories,node,tabs,poll,snapshot})=>{
 categories.toggle('OTC');categories.toggle('複方');
 brands.toggle('甲廠');
 assert.deepEqual(categories.checked(),['複方']);
 assert.deepEqual(categories.disabled(),['膠囊']);
 assert.equal(categories.values().includes('OTC'),false);
 brands.toggle('乙廠');categories.toggle('單方');
 await node('#sh-reload').onclick();
 assert.deepEqual(brands.checked(),['甲廠','乙廠']);
 assert.deepEqual(categories.checked(),['單方','複方']);
 tabs[1].onclick();
 assert.deepEqual(brands.checked(),['']);
 brands.toggle('丙廠');
 tabs[0].onclick();
 assert.deepEqual(brands.checked(),['甲廠','乙廠']);
 assert.deepEqual(categories.checked(),['單方','複方']);
 snapshot.registry=[...snapshot.registry,{brand:'甲廠',category:'成方'}];
 await poll();
 assert.ok(categories.disabled().includes('成方'));
 brands.toggle('甲廠');
 assert.deepEqual(categories.checked(),['單方']);
 categories.toggle('單方');
 assert.deepEqual(categories.checked(),['']);
 assert.equal(categories.caption(),'全部類別');
 brands.toggle('乙廠');
 assert.deepEqual(brands.checked(),['']);
 tabs[1].onclick();
 assert.deepEqual(brands.checked(),['丙廠']);
}));
test('background sync keeps an open picker intact, then updates the rows and removes retired suppliers from the selection',()=>multiselectFixture(async({brands,categories,node,poll,snapshot})=>{
 brands.toggle('甲廠');
 categories.toggle('複方');
 select(node,'low');
 assert.match(node('#sh-list').innerHTML,/甲複品/);
 const menu=node('.shortage-filters .overview-picker[open]');
 menu.open=true;
 snapshot.sources=snapshot.sources.filter(s=>s.brand!=='甲廠');
 await poll();
 assert.deepEqual(brands.checked(),['甲廠']);
 assert.match(node('#sh-list').innerHTML,/甲複品/);
 menu.open=false;
 await poll();
 assert.deepEqual(brands.checked(),['']);
 assert.deepEqual(categories.checked(),['複方']);
 assert.match(node('#sh-list').innerHTML,/丙複品/);
 assert.doesNotMatch(node('#sh-list').innerHTML,/甲複品/);
 assert.equal(node('[data-filter="low"] strong').textContent,1);
}));

const count=(content,key)=>Number(content.innerHTML.split('data-filter="'+key+'"')[1].match(/<strong>([^<]+)<\/strong>/)[1]);

test('zero stock includes missing and duplicate codes, merges a tracked item once and never invents an order',()=>fixture(({node,session,content,cards})=>{
 assert.equal(count(content,'unavailable'),5);
 cards.find(b=>b.dataset.filter==='unavailable').onclick();
 const html=node('#sh-list').innerHTML;
 assert.equal(rowCount(html),5);
 assert.match(html,/廠商缺貨 · 共 5 項/);
 assert.match(html,/待核對 · 4 項/);
 assert.match(html,/補貨追蹤 · 1 項/);
 for(const name of [item.name,'缺號甲','缺號乙','重複甲','重複乙'])assert.ok(html.includes(name));
 assert.doesNotMatch(html,/空白品|負數品|未零品|data-implicit=/);
 assert.equal((html.match(/data-edit=/g)||[]).length,1);
 assert.match(html,/未填編號/);
 assert.equal(session.size,0);
},[stock(item.code,item.name,'0'),stock('','缺號甲','0'),stock('','缺號乙','0'),stock('X','重複甲','0'),stock('X','重複乙','0'),stock('Y','空白品',''),stock('Z','負數品','-2'),stock('T','未零品','2')]));

test('rate and weekly cards include untracked stock, ignore stale L, and show the order even without manual links',()=>fixture(({node,content,session})=>{
 assert.equal(count(content,'low'),2);
 assert.equal(count(content,'arrival'),1);
 const list=node('#sh-list');
 select(node,'low');
 assert.equal(rowCount(list.innerHTML),2);
 assert.match(list.innerHTML,/本週短交品/);
 assert.match(list.innerHTML,/40%/);
 assert.match(list.innerHTML,/舊單短交品/);
 assert.doesNotMatch(list.innerHTML,/合成甲|正好三成|未確認/);
 select(node,'arrival');
 assert.equal(rowCount(list.innerHTML),1);
 assert.match(list.innerHTML,/本週短交品/);
 assert.match(list.innerHTML,/訂.*10.*瓶/);
 assert.doesNotMatch(list.innerHTML,/舊單短交品|加入訂貨草稿|登錄實際到貨/);
 assert.equal(session.size,0);
},[stock(item.code,item.name,'1'),stock('X','本週短交品','0'),stock('Y','舊單短交品','4'),stock('Z','正好三成','0'),stock('U','未確認','5')],[
 {sheet:item.sheet,date:new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Taipei'}),lines:[
  {code:'X',name:'本週短交品',quantity:10,received:6,confirmed:true},
  {code:'Z',name:'正好三成',quantity:10,received:7,confirmed:true},
  {code:'U',name:'未確認',quantity:10,received:0,confirmed:false}
 ]},
 {sheet:item.sheet,date:'2020-01-01',closed:true,lines:[{code:'Y',name:'舊單短交品',quantity:2,received:0}]}
]));

test('partial receipts and cancellations update both cards without losing a dropdown selection or interrupting an editor',()=>{
 const line={code:'X',name:'分批到貨',quantity:10,received:4,confirmed:true};
 const groups=[{sheet:item.sheet,date:new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Taipei'}),lines:[line]}];
 return fixture(async({node,content,doc,poll,session})=>{
  select(node,'arrival');
  const counts=()=>['low','arrival'].map(k=>count(content,k));
  assert.deepEqual(counts(),[1,1]);
  line.received=7;
  const original=doc.querySelector;
  doc.querySelector=s=>s==='dialog[open]'?{}:original(s);
  await poll();
  assert.deepEqual(counts(),[1,1]);
  doc.querySelector=original;
  doc.activeElement={matches:s=>s.includes('select:focus')};
  await poll();
  assert.deepEqual(counts(),[0,0]);
  assert.match(node('#sh-list').innerHTML,/已訂待到貨 · 共 0 項/);
  line.received=2;
  await poll();
  assert.deepEqual(counts(),[1,1]);
  assert.match(node('#sh-list').innerHTML,/已訂待到貨 · 共 1 項/);
  groups.length=0;
  await poll();
  assert.deepEqual(counts(),[0,0]);
  assert.equal(session.size,0);
 },[stock('X','分批到貨','5')],groups);
});

test('a failed arrival read keeps the zero inventory accessible and never claims zero shortages',()=>fixture(({node,content})=>{
 assert.equal(count(content,'unavailable'),1);
 assert.match(content.innerHTML,/data-filter="low" disabled>[\s\S]*?無法取得/);
 select(node,'low');
 assert.match(node('#sh-list').innerHTML,/重新讀取/);
 select(node,'unavailable');
 assert.match(node('#sh-list').innerHTML,/仍可核對/);
},[stock('A','仍可核對','0')],Error('暫時離線')));

test('search, dropdown, and the two tabs keep independent scopes while second reads use current stock',()=>fixture(async({node,content,tabs,snapshot})=>{
 select(node,'unavailable');
 node('#sh-search').oninput({target:{value:'換量甲'}});
 assert.equal(node('[data-filter="unavailable"] strong').textContent,1);
 tabs[1].onclick();
 node('#sh-search').oninput({target:{value:'其他'}});
 tabs[0].onclick();
 assert.equal(count(content,'unavailable'),1);
 assert.match(node('#sh-list').innerHTML,/換量甲/);
 assert.doesNotMatch(node('#sh-list').innerHTML,/換量乙/);
 snapshot.sheets[item.sheet][2][6]='2';
 await node('#sh-reload').onclick();
 assert.equal(count(content,'unavailable'),0);
 assert.match(node('#sh-list').innerHTML,/沒有符合/);
 tabs[1].onclick();
 assert.match(content.innerHTML,/value="其他"/);
},[stock('A','換量甲','0'),stock('B','換量乙','0')]));

test('visible page follows stock and receipt changes without a write, stops after exit and keeps the selected filter',()=>fixture(async({node,content,poll,win,doc,close,snapshot,session})=>{
 select(node,'unavailable');
 assert.equal(count(content,'unavailable'),1);
 snapshot.sheets[item.sheet][2][6]='4';
 doc.hidden=true;
 await poll();
 assert.equal(count(content,'unavailable'),1);
 doc.hidden=false;
 doc.dispatchEvent(new Event('visibilitychange'));
 await new Promise(setImmediate);
 assert.equal(count(content,'unavailable'),0);
 assert.match(node('#sh-list').innerHTML,/沒有符合/);
 snapshot.sheets[item.sheet][2][6]='0';
 await poll();
 assert.equal(count(content,'unavailable'),1);
 assert.match(node('#sh-list').innerHTML,/本週重讀/);
 const synced=()=>win.dispatchEvent(new Event('erp-synced'));
 snapshot.sheets[item.sheet][2][6]='9';
 synced();await new Promise(setImmediate);
 assert.equal(count(content,'unavailable'),0);
 close();
 snapshot.sheets[item.sheet][2][6]='0';
 synced();await poll();await new Promise(setImmediate);
 assert.equal(count(content,'unavailable'),0);
 assert.equal(session.size,0);
},[stock('A','本週重讀','0')]));

test('closed, cancelled and deferred follow-ups keep the counts without urging a new purchase',async()=>{
 const prior=state.records;
 try{
  for(const status of ['closed','cancelled','deferred']){
   state.records=[{...record,status,note:'校正測試',eta:'2026-12-31'}];
   await fixture(({node,buttons,location})=>{
    node('#sh-filter').oninput({target:{value:'all'}});
    const html=node('#sh-list').innerHTML;
    assert.match(html,/已訂 1.*已到 0/);
    assert.doesNotMatch(html,/尚需訂|加入訂貨草稿/);
    if(status!=='deferred'){
     assert.match(html,/原需補 2/);
     assert.doesNotMatch(html,/待到 1 瓶|預計到貨 2026|登錄實際到貨/);
    }else{
     assert.match(html,/待到 1 瓶/);
     assert.doesNotMatch(html,/登錄實際到貨/);
     assert.match(html,/恢復追蹤/);
     buttons.receive.onclick();
     assert.equal(location.hash,'shortage');
    }
   });
  }
 }finally{state.records=prior;}
 await fixture(({node})=>assert.match(node('#sh-list').innerHTML,/尚需訂 1 瓶/));
});

test('row order and receipt handoffs preserve other drafts and show guidance',()=>fixture(({node,buttons,session,location})=>{
 for(const [action,kind,dest] of [['order','receive','orders'],['receive','order','receive']]){
  const before=JSON.stringify({action:kind,records:[]});session.set(keys.handoff,before);
  assert.doesNotThrow(()=>buttons[action].onclick());
  assert.match(node('#sh-state').textContent,/尚有其他類型草稿/);
  assert.equal(location.hash,'shortage');
  assert.equal(session.get(keys.handoff),before);
  session.delete(keys.handoff);
  buttons[action].onclick();
  assert.equal(location.hash,dest);
  const queued=JSON.parse(session.get(keys.handoff));
  assert.equal(queued.action,action);
  assert.deepEqual(queued.records,[{...item,id:record.id,quantity:1}]);
  location.hash='shortage';
 }
}));

test('row alternatives scope to exact source item; search and tab restore general browsing',()=>fixture(({node,buttons,tabs})=>{
 const list=node('#sh-list');
 buttons.alternatives.onclick();
 assert.match(list.innerHTML,/查看此缺藥品項的替代設定.*A1085/);
 assert.match(list.innerHTML,/FORWARD/);
 assert.doesNotMatch(list.innerHTML,/INVERSE|WRONG CODE/);
 node('#sh-search').oninput({target:{value:item.name}});
 assert.doesNotMatch(list.innerHTML,/查看此缺藥品項的替代設定/);
 for(const text of ['FORWARD','INVERSE','WRONG CODE'])assert.ok(list.innerHTML.includes(text),text);
 tabs[0].onclick();buttons.alternatives.onclick();tabs[1].onclick();
 assert.doesNotMatch(list.innerHTML,/查看此缺藥品項的替代設定/);
 assert.match(list.innerHTML,/INVERSE/);
}));
