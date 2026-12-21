import test from 'node:test';
import assert from 'node:assert/strict';
import {overviewTable} from '../web/overview-table.mjs';
import {sortSheetRows} from '../web/sheets-sort.mjs';

const labels=['編號','藥品名稱','廠牌／類別','單價（元／瓶）','未拆封瓶數','原表更新欄','缺藥標記','缺藥率','核對事項'];
const esc=text=>String(text).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const row={gid:12,code:'A001',drug:'測試<藥>',category:'單方',brand:'科達',unitPriceCents:1275,stockRaw:'0',bottles:0,updated:'12/02',stockout:'缺藥',shortage:'50%',warning:'待核對'};
const options={sortKey:'code',sortDirection:'asc',errors:new Map(),esc};

test('overview separates all nine read-only values and keeps sort controls in desktop and mobile order',()=>{
 const html=overviewTable([row],options);
 const headings=[...html.matchAll(/<button [^>]*data-sort="[^"]+"[^>]*>([^<]+)<\/button>/g)].map(match=>match[1]);
 assert.deepEqual(headings,labels.map((label,index)=>label+(index?' ↕':' ↑')));
 const cells=[...html.matchAll(/<td [^>]*data-label="([^"]+)">(.*?)<\/td>/gs)];
 assert.deepEqual(cells.map(cell=>cell[1]),labels);
 assert.deepEqual(cells.map(cell=>cell[2].replace(/<[^>]+>/g,'')),['A001','測試&lt;藥&gt;','科達／單方','12.75','0 瓶','12/02','缺藥','50%','待核對']);
 assert.doesNotMatch(html.match(/<tbody>(.*?)<\/tbody>/s)[1],/<input|<button|<select/);
 assert.equal((html.match(/<option /g)||[]).length,18);
 assert.match(html,/<option value="code:asc" selected>/);
 assert.match(overviewTable([row],{...options,sortKey:'shortage',sortDirection:'desc'}),/aria-sort="descending"><button[^>]+data-sort="shortage"[^>]*>缺藥率 ↓/);
});

test('原表更新欄固定為 MM/DD，保留跨年排序及原始值',()=>{
 const dates=['2026/11/28','2026-11-04','12/8','2/3','2025-12-31','2024/2/29',''];
 const rows=dates.map(updated=>Object.freeze({...row,updated}));
 const displayed=items=>[...overviewTable(items,options).matchAll(/data-label="原表更新欄"><span>([^<]*)<\/span>/g)].map(m=>m[1]);
 assert.deepEqual(displayed(rows),['11/28','11/04','12/08','02/03','12/31','02/29','未填']);
 assert.deepEqual(displayed(sortSheetRows(rows,'updated','asc',2026)),['02/29','12/31','02/03','11/04','11/28','12/08','未填']);
 assert.deepEqual(rows.map(r=>r.updated),dates);
});

test('原表更新欄無效日期和註記仍可核對，不能自動進位或當成 HTML',()=>{
 const rows=['2026-02-29','13/1','<待核對>'].map(updated=>({...row,updated}));
 const html=overviewTable(rows,options);
 for(const text of ['2026-02-29','13/1','&lt;待核對&gt;'])assert.ok(html.includes('data-label="原表更新欄"><span>'+text+'</span>'));
});

test('overview preserves missing information, zero prices and stale source warnings',()=>{
 const missing={...row,stockout:'',shortage:'',stockRaw:'',bottles:null,code:'',unitPriceCents:undefined,priceRaw:'abc',priceWarning:'單價待核對'};
 const html=overviewTable([missing],{...options,errors:new Map([[12,'離線']])});
 assert.match(html,/未填編號/);
 assert.match(html,/abc（待核對）/);
 assert.match(html,/data-label="未拆封瓶數"><span>未填<\/span>/);
 assert.match(html,/data-label="缺藥率"><span>—<\/span>/);
 assert.match(html,/待核對<\/span><span class="pill out">舊資料・同步失敗/);
 assert.match(overviewTable([{...row,unitPriceCents:0}],options),/data-label="單價（元／瓶）"><span>0<\/span>/);
});
