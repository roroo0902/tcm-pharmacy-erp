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
 for(const [records,msg] of [[[],/核對/],[[['交易編號','不符']],/核對/],[[...log,[original.id,'{}']],/已入帳/]]){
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
