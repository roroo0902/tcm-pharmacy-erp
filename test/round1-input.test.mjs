import test from 'node:test';
import assert from 'node:assert/strict';
import * as loss from '../web/loss-readback.mjs';
import {receiptAddMarkup} from '../web/receipt-review-add.mjs';

test('separate missing codes from blocked stock input and preserve conversion errors',()=>{
 const rows=[{posted:null,postedError:'編號缺少或重複'},{posted:null,postedError:'庫存或更新日期無法核對'},{posted:null,postedError:'累計異常'},{posted:0}];
 const text=loss.lossEntryNotice(rows);
 assert.match(text,/3 項/);
 assert.match(text,/編號缺少或重複 1 項/);
 assert.match(text,/庫存或更新日期無法核對 1 項/);
 assert.match(text,/累計異常 1 項/);
 assert.match(loss.lossEntryNotice([{posted:0}]),/0 項/);
});
test('loss entry compares the incremental difference to current stock before recording any pending slip',()=>{
 const r={name:'科達單方',code:'A1009',drug:'甲',bottles:3,posted:2};
 assert.throws(()=>loss.assertLossAvailable('6',r),/科達單方.*A1009.*庫存不足/);
 assert.doesNotThrow(()=>loss.assertLossAvailable('5',r));
 assert.doesNotThrow(()=>loss.assertLossAvailable(0,r));
 assert.throws(()=>loss.assertLossAvailable(1,{...r,posted:null}),/核對/);
 assert.throws(()=>loss.assertLossAvailable(1,{...r,bottles:null}),/核對/);
 assert.doesNotThrow(()=>loss.assertLossAvailable(0,{...r,posted:0,bottles:0}));
});
test('receipt preview labels the add line as received quantity',()=>{
 assert.match(receiptAddMarkup,/實收.*data-add-qty/);
 assert.doesNotMatch(receiptAddMarkup,/訂貨量/);
});
test('a correction cannot raise a supplier above the supported inventory limit',()=>{
 const r={name:'科達單方',code:'A1009',drug:'甲',bottles:1000000,posted:2};
 assert.throws(()=>loss.assertLossAvailable(0,r),/庫存上限/);
 assert.doesNotThrow(()=>loss.assertLossAvailable(2,r));
 assert.ok(loss.lossCalculation(0,r).overflow);
});
