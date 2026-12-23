import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalizeShortage} from '../src/shortage.mjs';
import {shortageHistoryItem} from '../web/shortage-history.mjs';
import {readTrackingNote,trackingNote} from '../web/shortage-reasons.mjs';

const record={id:'SH-12345678-1234-1234-1234-123456789abc',revision:2,
 sheet:'測試單方',code:'T1',name:'測試品',supply:'unknown',need:1,threshold:0,priority:'normal',eta:'',actor:'驗收'};
for(const [status,reason] of [['closed','已到貨補足'],['cancelled','重複登記'],['deferred','廠商缺貨']]){
 test(status+' accepts a single choice without typing and shows it in tracking history',()=>{
  const value=normalizeShortage({...record,status,note:trackingNote(status,reason,'')});
  const event={time:'2026-12-23T00:00:00.000Z',request:{kind:'record',value}};
  assert.equal(shortageHistoryItem(event).note,reason);
  assert.deepEqual(readTrackingNote(status,value.note),{reason,detail:''});
 });
}

test('reopening and changing a preset leaves the user’s own lines intact',()=>{
 const detail='原始備註\n第二行，含 < 與 &';
 const first=trackingNote('closed','已到貨補足',detail);
 assert.equal(first,'已到貨補足\n'+detail);
 const reopened=readTrackingNote('closed',first);
 assert.deepEqual(reopened,{reason:'已到貨補足',detail});
 assert.equal(trackingNote('closed',reopened.reason,reopened.detail),first);
 assert.equal(trackingNote('deferred','廠商缺貨',reopened.detail),'廠商缺貨\n'+detail);
});

test('free text, blank notes and inactive statuses retain their original meaning',()=>{
 assert.deepEqual(readTrackingNote('cancelled','手寫資料'),{reason:'other',detail:'手寫資料'});
 assert.deepEqual(readTrackingNote('closed',''),{reason:'',detail:''});
 assert.equal(trackingNote('deferred','other','等下次再評估'),'等下次再評估');
 for(const status of ['pending','confirmed','sufficient']){
  assert.equal(trackingNote(status,'廠商缺貨','補充文字'),'補充文字');
  assert.deepEqual(readTrackingNote(status,'廠商缺貨'),{reason:'',detail:'廠商缺貨'});
 }
});

test('a missing reason, whitespace or a different status’s preset cannot satisfy a required choice',()=>{
 for(const [choice,detail] of [['','舊備註'],['other','   '],['重複登記','']]){
  assert.throws(()=>normalizeShortage({...record,status:'closed',note:trackingNote('closed',choice,detail)}),/須填寫原因/);
 }
});
