import test from 'node:test';
import assert from 'node:assert/strict';
import * as pending from '../web/registration-pending.mjs';
import {registrationResult} from '../web/registration-result.mjs';

const draft=(suffix='12345678', code='A1009', name='甲')=>({
 kind:'tcm-cloud',version:1,id:'ERP-'+suffix,action:'建檔',date:'2026-12-15',
 actor:'甲員',note:'未送出',lines:[{sheet:'富田單方',code,name,quantity:10}]
});
const original=draft(), next=draft('88776655','A2000','乙');
const key=pending.registrationKey, raw=JSON.stringify(original);
const log=[['交易編號','交易JSON','日期','操作']];
function setup(){
 const data=new Map([[key,raw],['tcm-cloud-pending-v1','receipt-data']]);
 return {getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,String(v)),removeItem:k=>data.delete(k)};
}
test('old preview can be put aside after an intact negative read, then recovered with the same ID',()=>{
 const s=setup();
 pending.parkRegistration(s,raw,log);
 assert.equal(s.getItem(key),null);
 assert.deepEqual(pending.parkedRegistrations(s),[original]);
 pending.saveRegistration(s,next,'');
 assert.equal(JSON.parse(s.getItem(key)).id,next.id);
 assert.throws(()=>pending.restoreRegistration(s,original.id),/尚未/);
 s.setItem(key,JSON.stringify({...next,verified:true}));
 pending.restoreRegistration(s,original.id);
 assert.equal(s.getItem(key),raw);
 assert.deepEqual(pending.parkedRegistrations(s),[]);
 assert.equal(s.getItem('tcm-cloud-pending-v1'),'receipt-data');
});
test('missing headers, posted IDs and a concurrent tab change must keep the active record',()=>{
 for(const [records,msg] of [[[],/核對/],[[['交易編號','不符']],/核對/],[[...log,[original.id,'{}']],/核對/],[[...log,[original.id,JSON.stringify({draft:original})]],/已入帳/]]){
  const s=setup();
  assert.throws(()=>pending.parkRegistration(s,raw,records),msg);
  assert.equal(s.getItem(key),raw);
 }
 const s=setup();
 s.setItem(key,JSON.stringify(next));
 assert.throws(()=>pending.parkRegistration(s,raw,log),/變動/);
 assert.equal(s.getItem(key),JSON.stringify(next));
 assert.throws(()=>pending.reserveRegistration(s,raw),/變動/);
});
test('unconfirmed commits cannot be put aside during or after a failed write',()=>{
 const s=setup();
 const saved=pending.reserveRegistration(s,raw);
 assert.equal(s.getItem(key),saved);
 assert.throws(()=>pending.parkRegistration(s,saved,log),/送出/);
 assert.equal(s.getItem(key),saved);
 assert.throws(()=>pending.saveRegistration(s,next,original.id),/送出/);
});
test('a parked item cannot be entered twice by code or by name, but identical codes across suppliers are valid',()=>{
 const s=setup();
 pending.parkRegistration(s,raw,log);
 for(const item of [draft('33445566','A1009','不同'),draft('44335566','A0001','甲')]){
  assert.throws(()=>pending.saveRegistration(s,item,''),/取回/);
 }
 const other=draft('44556677');
 other.lines[0].sheet='科達單方';
 pending.saveRegistration(s,other,'');
 assert.equal(JSON.parse(s.getItem(key)).id,other.id);
});

const entries=d=>[...log,[d.id,JSON.stringify({draft:d,time:'2026-12-15'}),d.date,d.action]];
const remote=records=>({read:async()=>records,preview:async()=>({duplicate:false}),lock:async fn=>fn()});
test('a matching inventory event retains the same ID until related workbooks have also been confirmed',async()=>{
 const s=setup(),saved=pending.reserveRegistration(s,raw);
 await pending.checkRegistration(s,saved,remote(entries(original)));
 const current=JSON.parse(s.getItem(key));
 assert.equal(current.id,original.id);
 assert.equal(current.inventoryPosted,true);
 assert.notEqual(current.verified,true);
 const html=registrationResult(current);
 assert.match(html,/庫存已入帳/);
 assert.match(html,/核對並補齊/);
 assert.doesNotMatch(html,/藥品建帳完成|entry-edit|entry-park/);
 await assert.rejects(pending.checkRegistration(s,s.getItem(key),remote(log)),/核對/);
 assert.equal(JSON.parse(s.getItem(key)).inventoryPosted,true);
});
test('damaged IDs, action or content cannot verify or shelve a pending registration',async()=>{
 for(const rows of [
  [],[['錯誤','交易JSON']], [...log,[original.id,'invalid']], [...log,[original.id,JSON.stringify({draft:next})]],
  [...log,[next.id,JSON.stringify({draft:original})]],entries({...original,action:'進貨'}),
  entries({...original,note:'another edit'}),[...entries(original),entries(original)[1]]
 ]){
  const s=setup();
  await assert.rejects(pending.checkRegistration(s,raw,remote(rows)),/核對/);
  assert.throws(()=>pending.parkRegistration(s,raw,rows),/核對/);
  assert.equal(s.getItem(key),raw);
 }
});
test('a slow successful lookup cannot overwrite a same-ID edit from a different tab',async()=>{
 const s=setup(),edited=JSON.stringify({...original,note:'other tab'});
 const io=remote(log);
 io.read=async()=>{s.setItem(key,edited);return entries(original);};
 await assert.rejects(pending.checkRegistration(s,raw,io),/變動/);
 assert.equal(s.getItem(key),edited);
});
test('only a confirmed item collision bracketed by negative reads releases a submitted registration',async()=>{
 const s=setup(),saved=pending.reserveRegistration(s,raw);
 const io=remote(log);let reads=0;
 io.read=async()=>{reads++;return log};
 io.preview=async()=>{throw Error('服務暫時中斷')};
 await assert.rejects(pending.checkRegistration(s,saved,io),/中斷/);
 assert.equal(s.getItem(key),saved);
 io.preview=async()=>{throw Error('A1009 編號或藥名已存在')};
 reads=0;
 await pending.checkRegistration(s,saved,io);
 assert.equal(reads,2);
 const after=s.getItem(key);
 assert.equal(JSON.parse(after).id,original.id);
 pending.parkRegistration(s,after,log);
 assert.equal(pending.parkedRegistrations(s)[0].id,original.id);
 pending.saveRegistration(s,next,'');
 assert.equal(JSON.parse(s.getItem(key)).id,next.id);
});
test('a write appearing during conflict detection stays protected',async()=>{
 const s=setup(),saved=pending.reserveRegistration(s,raw);
 const io=remote(log);let calls=0;
 io.read=async()=>++calls===1?log:entries(original);
 io.preview=async()=>{throw Error('A1009 編號或藥名已存在')};
 await pending.checkRegistration(s,saved,io);
 assert.equal(JSON.parse(s.getItem(key)).inventoryPosted,true);
 assert.throws(()=>pending.parkRegistration(s,s.getItem(key),log),/送出/);
});
test('without Web Locks registration changes stop safely, and an existing owner is not replaced',async()=>{
 let calls=0;
 await assert.rejects(pending.registrationLock(()=>calls++,null),/Chrome|分頁/);
 assert.equal(calls,0);
 const locks={request:async(k,fn)=>{assert.equal(k,key);return fn()}};
 await pending.registrationLock(()=>calls++,locks);
 assert.equal(calls,1);
 const s=setup();
 const saved=pending.reserveRegistration(s,raw);
 assert.throws(()=>pending.finishRegistration(s,raw,original,'time'),/變動/);
 assert.equal(s.getItem(key),saved);
 pending.finishRegistration(s,saved,original,'time');
 assert.equal(JSON.parse(s.getItem(key)).verified,true);
});
test('a failed local save never removes an active draft or overwrites its shelf',()=>{
 const s=setup();
 s.setItem=()=>{throw Error('QuotaExceeded')};
 assert.throws(()=>pending.parkRegistration(s,raw,log),/QuotaExceeded/);
 assert.equal(s.getItem(key),raw);
});
test('a stale editor with the right ID must not replace a different tab’s update',()=>{
 const s=setup();
 const first={...original,note:'first'};
 pending.saveRegistration(s,first,original.id,raw);
 assert.throws(()=>pending.saveRegistration(s,{...original,note:'other'},original.id,raw),/變動/);
 assert.deepEqual(JSON.parse(s.getItem(key)),first);
 pending.saveRegistration(s,original,original.id,JSON.stringify(first));
 assert.deepEqual(JSON.parse(s.getItem(key)),original);
});
test('shelving and retrieval controls are offered only in the appropriate registration states',()=>{
 assert.match(registrationResult(original,'',[]),/暫存這筆/);
 assert.doesNotMatch(registrationResult({...original,registrationSubmitted:true},'',[]),/暫存這筆|修改尚未入帳/);
 assert.doesNotMatch(registrationResult({...original,verified:true},'',[]),/暫存這筆/);
 const h=registrationResult(null,'',[{...original,lines:[{...original.lines[0],name:'<script>'}]}]);
 assert.match(h,/取回/);
 assert.match(h,/A1009/);
 assert.doesNotMatch(h,/<script>/);
});
test('the legacy migration checks both records after taking locks and never replaces a new draft',async()=>{
 const shared='tcm-cloud-pending-v1',s=setup(),requests=[];
 s.removeItem(key);s.setItem(shared,raw);
 const locks={request:async(k,fn)=>{requests.push(k);if(requests.length===2)s.setItem(shared,'new receipt');return fn()}};
 await pending.preserveLegacyRegistration(s,locks);
 assert.deepEqual(new Set(requests),new Set([key,shared]));
 assert.equal(s.getItem(key),null);
 assert.equal(s.getItem(shared),'new receipt');
 s.setItem(shared,raw);
 await pending.preserveLegacyRegistration(s,locks);
 assert.equal(s.getItem(key),raw);
 assert.equal(s.getItem(shared),null);
});
