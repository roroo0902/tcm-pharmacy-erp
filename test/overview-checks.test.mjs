import test from 'node:test';
import assert from 'node:assert/strict';
import {parseSheet} from '../web/sheets-data.mjs?v=stockread20261119';
import {overviewTable} from '../web/overview-table.mjs';
import {checkChart,checkDialog as renderDialog} from '../web/overview-checks.mjs';

const checkDialog=(...args)=>{
 const {details,links}=renderDialog(...args);
 return details+links;
};

const esc=x=>String(x).replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const rows=parseSheet([
 ['','編號','','藥品名稱'],['','','','','','','未拆封'],
 ['','A4','','甲<藥>','','',''],
 ['','X','','乙','','','-4'],
 ['','X','','丙"別名"','','','2'],
 ['','','','丁','','','0'],
 ['','B1','','戊','','','<i>字</i>'],
 ['','B2','','己','','','0']
],{gid:75,name:'演練&單方',brand:'演練',category:'單方'});
const options={sortKey:'warning',sortDirection:'desc',errors:new Map(),esc};

test('actionable badges show all checks without taking over column or mobile sorting',()=>{
 const out=overviewTable(rows,options);
 assert.match(out,/data-check-id="75:3"/);
 assert.match(out,/甲&lt;藥&gt;/);
 assert.match(out,/data-sort="warning"[^>]*>核對事項 ↓/);
 assert.equal((out.match(/data-sort="/g)||[]).length,9);
 assert.match(out,/value="warning:desc" selected/);
 assert.equal((out.match(/data-check-id="/g)||[]).length,5);
 const combined=overviewTable([rows[1]],options);
 assert.match(combined,/負庫存/);
 assert.match(combined,/編號重複/);
 assert.doesNotMatch(overviewTable([rows.at(-1)],options),/data-check-id=/);
});

test('an incomplete catalog marks old badges and the modal cannot link to a stale cell',()=>{
 const out=overviewTable(rows,{...options,errors:new Map([['catalog','離線']])});
 assert.match(out,/舊資料・同步失敗/);
 const detail=checkDialog(rows[0],rows,esc,{stale:true});
 assert.match(detail,/重新同步/);
 assert.doesNotMatch(detail,/href=|data-check-peer/);
});

test('a pending catalog refresh pauses source links and peer navigation until identity is confirmed',()=>{
 const detail=checkDialog(rows[1],rows,esc,{syncing:true});
 assert.match(detail,/同步中/);
 assert.match(detail,/負庫存/);
 assert.doesNotMatch(detail,/href=|data-check-peer|原表位置/);
 assert.equal((detail.match(/class="ic-size"/g)||[]).length,2);
 assert.match(detail,/class="ic-peer" disabled/);
});

test('distribution separates affected item count from issue count and supports zero, selection and partial sync',()=>{

 const out=checkChart(rows,'negative');
 assert.match(out,/5 筆.*6 項缺失/);
 assert.match(out,/data-check-type="negative"[^>]*aria-pressed="true"/);
 assert.match(out,/33\.3%/);
 for (const label of ['未填庫存','負庫存','編號重複','缺少編號','格式異常']) assert.ok(out.includes(label));
 assert.match(checkChart([],''),/沒有待核對/);
 assert.doesNotMatch(checkChart([],''),/NaN|Infinity/);
 assert.match(checkChart([],'',true),/同步/);
 assert.doesNotMatch(checkChart([],'',true),/沒有待核對/);
 assert.doesNotMatch(checkChart([rows[0]],''),/NaN|Infinity/);
});

test('modal escapes raw cell contents, links B and G independently, and uses same-tab peers outside the search',()=>{
 const detail=checkDialog(rows[1],[...rows,{...rows[2],gid:91,id:'91:4',drug:'他頁'}],esc);
 assert.match(detail,/演練&amp;單方/);
 assert.match(detail,/目前.*-4 瓶/);
 assert.match(detail,/data-check-peer="75:5"/);
 assert.match(detail,/丙&quot;別名&quot;/);
 assert.doesNotMatch(detail,/他頁/);
 for(const cell of ['B4','G4'])assert.ok(detail.includes('gid=75&amp;range='+cell));
 assert.equal((detail.match(/target="_blank" rel="noopener/g)||[]).length,2);
 const bad=checkDialog(rows[4],rows,esc);
 assert.match(bad,/&lt;i&gt;字&lt;\/i&gt;/);assert.doesNotMatch(bad,/<i>字/);
 assert.match(checkDialog(rows[3],rows,esc),/range=B6/);
 assert.match(checkDialog(rows[0],rows,esc),/未拆封.*0/);
});
