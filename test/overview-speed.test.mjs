import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {clearCatalogReads,createReadCache} from '../web/recent-read.mjs';
import {markCatalogWrite} from '../web/catalog-events.mjs';

function serve(page, read, authorize=()=>{}) {
 let content = '<html><body><main></main></body></html>';
 const output = {
  getContent:()=>content,
  setContent(html){content=html;return this;},
  addMetaTag(){return this;},
  setTitle(){return this;}
 };
 const context = {loss3Actor_:authorize,erpOverviewCatalog:read,
  HtmlService:{createHtmlOutputFromFile:()=>output}};
 vm.runInNewContext(readFileSync('gas/loss/WebApp.gs','utf8'),context);
 return context.doGet({parameter:{page}}).getContent();
}

test('only the authenticated overview includes a fresh catalog and spreadsheet text stays inert',()=>{
 const value = {sources:[],sheets:{drug:[['</script><img src=x>$&㊣']]}};
 let calls=0;
 const read=()=>{calls++;return value;};
 assert.throws(()=>serve('overview',read,()=>{throw Error('denied');}),/denied/);
 assert.ok(!serve('history',read).includes('erp-overview-start'));
 assert.equal(calls,0);
 const html=serve('overview',read);
 assert.equal(calls,1);
 const json=html.match(/id="erp-overview-start"[^>]*>(.*?)<\/script>/s)[1];
 assert.ok(!json.includes('<'));
 assert.deepEqual(JSON.parse(json).snapshot,value);
 assert.ok(!serve('overview',()=>{throw Error('timeout');}).includes('erp-overview-start'));
});

test('first view consumes the embedded data once, refresh gets live data, and writes invalidate the view',async()=>{
 const {loadOverview,previousOverview}=await import('../web/overview-read.mjs');
 clearCatalogReads();
 let calls=0;
 const read=async()=>({sources:[],sheets:{},revision:++calls});
 const start={textContent:JSON.stringify({snapshot:{sources:[],sheets:{},revision:0},readAt:Date.now()}),remove(){this.removed=true;}};
 const first=await loadOverview(read,start);
 assert.equal(first.snapshot.revision,0);
 assert.ok(start.removed);
 assert.equal(previousOverview(),first);
 const second=await loadOverview(read);
 assert.equal(second.snapshot.revision,1);
 markCatalogWrite();
 assert.equal(previousOverview(),undefined);
 for (const textContent of ['bad JSON',JSON.stringify({snapshot:{sources:[],sheets:{}},readAt:1})]) {
  await loadOverview(read,{textContent,remove(){}});
 }
 assert.equal(calls,3);
 await assert.rejects(loadOverview(async()=>{throw Error('offline');}),/offline/);
 assert.equal(previousOverview(),undefined);
});

test('a previous read expires without extending its lifetime on display',async()=>{
 let now=0;
 const cache=createReadCache(60,()=>now);
 await cache.read(()=>1);
 now=59;
 assert.equal(cache.peek(),1);
 now=60;
 assert.equal(cache.peek(),undefined);
});

test('the delayed Google entry hashchange does not mount the same inventory twice',()=>{
 const app=readFileSync('web/app.mjs','utf8');
 const listener=app.slice(app.indexOf("window.addEventListener('hashchange'"),app.indexOf("window.addEventListener('beforeunload'"));
 let onChange, renders=0;
 const location={hash:'#overview'};
 vm.runInNewContext(listener,{
  window:{addEventListener(type,fn){onChange=fn;},confirm(){}},
  ready:true,renderedHash:'#overview',location,cloudCleanup(){},allowLeave:()=>true,
  isProcessing:()=>false,message(){},render(){renders++;}
 });
 onChange();
 assert.equal(renders,0);
 location.hash='#backup';
 onChange();
 assert.equal(renders,1);
});
