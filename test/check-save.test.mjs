import {test} from 'node:test';
import assert from 'node:assert/strict';
import {setImmediate as tick} from 'node:timers/promises';
import {mountCheckDialog} from '../web/check-dialog.mjs';
import {parseSheet} from '../web/sheets-data.mjs?v=stockread20261119';

// Drive the actual editor and its refresh hook. Only the DOM and the remote
// write are substituted, so a disabled button cannot deliver a click.
function setup(t,{syncing=true,queue=true}={}){
 const tab={name:'測試OTC',gid:7,brand:'測試',category:'OTC'};
 const read=(qty='',name='品項甲')=>parseSheet([
  ['','編號','','藥品名稱'],['','','','','','','未拆封'],['','A1','',name,'','',qty]
 ],tab);
 const controller=new AbortController(),errors=new Map(),writes=[];
 let rows=read();
 const node=()=>({dataset:{},focus(){},setAttribute(){},scrollIntoView(){},
  closest(){return this},querySelectorAll(){return []}});
 const hint=node(),field=Object.assign(node(),{dataset:{correct:'missing'},value:'',matches:()=>true,
  parentElement:node(),querySelector:q=>q==='.ic-guidance'?hint:null,insertAdjacentHTML(){}});
 const nodes=new Map(),find=q=>{
  if(!nodes.has(q))nodes.set(q,node());
  return nodes.get(q);
 };
 find('.ic-details').querySelectorAll=()=>[field];
 const save=find('[data-check-save]'),cancel=find('.plain'),status=find('.ic-feedback');
 cancel.dataset.checkClose='';
 const events={},dialog={...node(),querySelector:find,addEventListener(k,fn){events[k]=fn},
  showModal(){this.open=true},close(){this.open=false;events.close()},remove(){this.open=false}};
 const orig=globalThis.document;
 globalThis.document={createElement:()=>dialog,activeElement:null};
 t.after(()=>{controller.abort();globalThis.document=orig});
 const reply=Promise.withResolvers();
 const edit=mountCheckDialog({append(){},querySelector:()=>null},String,()=>'',controller.signal,()=>syncing,
  async input=>{writes.push(input);return reply.promise},
  ()=>({errors,all:rows,list:rows,matching:rows}));
 edit.open('7:3',queue?()=>rows.filter(r=>r.warning):undefined);
 function type(value){field.value=value;events.input({target:field})}
 const click=target=>{if(!target.disabled)events.click({target})};
 type('0');
 return {save,field,status,writes,dialog,type,errors,reply,
  tap:()=>click(save),cancel:()=>click(cancel),unmount:()=>controller.abort(),
  refresh:edit.refreshDialog,
  finish(qty,name){rows=read(qty,name);syncing=false;edit.refreshDialog()},
  confirm(){rows=read('0');edit.refreshDialog();reply.resolve(rows[0])},
  success:()=>find('.ic-details').innerHTML.includes('已儲存並同步')};
}

test('one stock-queue tap during a poll saves zero once after fresh rows arrive',async t=>{
 const f=setup(t);
 assert.equal(f.save.disabled,false);
 f.tap();
 assert.equal(f.save.disabled,true);
 assert.equal(f.field.disabled,true);
 assert.match(f.save.innerHTML+f.status.textContent,/同步/);
 f.refresh();
 assert.equal(f.writes.length,0);
 f.finish();
 await tick();
 assert.deepEqual(f.writes,[{name:'測試OTC',gid:7,row:3,drug:'品項甲',code:'A1',stockRaw:'',changes:[{key:'missing',value:0}]}]);
 assert.equal(f.success(),false);
 f.confirm();await tick();
 assert.equal(f.success(),true);
 f.refresh();
 assert.equal(f.writes.length,1);
});

test('poll redraws and rapid taps during both wait and write cannot replay the request',async t=>{
 const f=setup(t);
 f.type('');assert.equal(f.save.disabled,true);
 f.type('-1');assert.equal(f.save.disabled,true);
 f.type('0');
 for(let i=0;i<4;i++){f.tap();f.refresh()}
 assert.equal(f.writes.length,0);
 f.finish();
 await tick();
 assert.equal(f.writes.length,1);
 for(let i=0;i<4;i++){f.refresh();f.tap()}
 f.confirm();await tick();f.refresh();
 assert.equal(f.writes.length,1);
 assert.equal(f.success(),true);
});

for(const reason of ['changed stock','different item','failed sync','failed tab','cancel','unmount']){
 test('a pending tap cannot write after '+reason,async t=>{
  const f=setup(t);
  f.tap();
  assert.equal(f.field.disabled,true);
  if(reason==='failed sync')f.errors.set('catalog','offline');
  if(reason==='failed tab')f.errors.set(7,'offline');
  if(reason==='cancel')f.cancel();
  if(reason==='unmount')f.unmount();
  f.finish(reason==='changed stock'?'3':'',reason==='different item'?'品項乙':undefined);
  await tick();
  if(['cancel','unmount'].includes(reason))assert.equal(f.dialog.open,false);
  else {assert.ok(f.status.textContent);assert.equal(f.field.value,'0')}
  f.errors.clear();f.finish();await tick();
  assert.equal(f.writes.length,0);
  assert.equal(f.success(),false);
 });
}

test('a draft changed by the browser while waiting needs a new explicit confirmation',async t=>{
 const f=setup(t);
 f.tap();f.field.value='12';f.finish();await tick();
 assert.equal(f.writes.length,0);
 assert.ok(f.status.textContent);
 assert.equal(f.field.value,'12');
 assert.equal(f.save.disabled,false);
 f.tap();assert.equal(f.writes.length,1);
 assert.deepEqual(f.writes[0].changes,[{key:'missing',value:12}]);
});

test('a lost response after a queued save does not retry or claim success',async t=>{
 const f=setup(t);
 f.tap();f.finish();await tick();
 assert.equal(f.writes.length,1);
 f.reply.reject(Error('需重讀核對，勿重複提交'));await tick();
 f.refresh();f.tap();
 assert.equal(f.writes.length,1);
 assert.equal(f.success(),false);
 assert.match(f.status.textContent,/重讀核對/);
});

test('unrelated transaction grids keep their busy guard',async t=>{
 const grid=setup(t,{queue:false});
 assert.equal(grid.save.disabled,true);
 grid.tap();grid.finish();await tick();assert.equal(grid.writes.length,0);
});
test('idle stock editor saves immediately',async t=>{
 const f=setup(t,{syncing:false});
 f.tap();f.tap();assert.equal(f.writes.length,1);
 f.confirm();await tick();assert.equal(f.success(),true);
});
