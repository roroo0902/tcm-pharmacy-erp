import test from 'node:test';
import assert from 'node:assert/strict';
import {shortageHistoryItem} from '../web/shortage-history.mjs';

test('tracking events use Taipei time across midnight and distinguish registration from closure',()=>{
 const raw={kind:'record',time:'2026-12-14T18:13:11.077Z',actor:'登記員',request:JSON.stringify({kind:'record',value:{revision:0,status:'pending',need:1,note:'測試登記'}})};
 const first=shortageHistoryItem(raw);
 assert.deepEqual(first,{time:'2026-12-15 02:13:11',actor:'登記員',action:'登記缺藥 · 待確認缺藥',note:'測試登記'});
 const next=shortageHistoryItem({...raw,actor:'結案員',request:JSON.stringify({kind:'record',value:{revision:1,status:'closed',note:'已處理'}})});
 assert.equal(next.action,'已結案');assert.equal(next.actor,'結案員');assert.equal(next.note,'已處理');
});
test('legacy tracking times remain local and incomplete event details do not break the list',()=>{
 const old=shortageHistoryItem({time:'2026/12/14 23:59',kind:'allocation',request:'not-json'});
 assert.equal(old.time,'2026-12-14 23:59:00');assert.equal(old.action,'關聯交易');
 const invalid=shortageHistoryItem({kind:'record',request:'{'});
 assert.equal(invalid.time,'時間未記錄');assert.equal(invalid.action,'更新追蹤');
 const other=shortageHistoryItem({kind:'record',request:{value:{status:'deferred',revision:2,note:'不補'}}});
 assert.equal(other.action,'暫不補貨');assert.equal(other.note,'不補');
});
