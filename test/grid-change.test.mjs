import test from 'node:test';
import assert from 'node:assert/strict';
import * as catalog from '../web/catalog-events.mjs';

const write=target=>target.dispatchEvent(Object.assign(new Event('storage'),{key:'tcm-supplier-catalog-write-v1',newValue:'changed'}));

test('a remote transaction notifies the two editing grids, not unrelated catalog subscribers',()=>{
 const target=new EventTarget();let structural=0,changed=0;
 const stop=catalog.watchSupplierCatalog(()=>structural++,target,()=>changed++);
 const other=catalog.watchSupplierCatalog(()=>structural++,target);
 write(target);assert.equal(changed,1);assert.equal(structural,0);
 catalog.notifySupplierCatalogChanged(target,{setItem(){}});
 assert.equal(changed,1);assert.equal(structural,2);
 stop();other();write(target);assert.equal(changed,1);
});

test('only the newest successful read can clear a remote write notice',()=>{
 const notice={hidden:true};let refreshes=0,draft=false;
 const state=catalog.gridUpdates(notice,()=>refreshes++,()=>!draft);
 const first=state.startRead();
 state.changed();assert.equal(refreshes,1);assert.equal(notice.hidden,false);
 first();assert.equal(state.pending,true);
 const second=state.startRead();
 draft=true;state.changed();second();
 assert.equal(refreshes,1);assert.equal(notice.hidden,false);
 // A failed read has no success callback.
 state.startRead();assert.equal(state.pending,true);
 state.startRead()();assert.equal(notice.hidden,true);assert.equal(state.pending,false);
});
