import assert from 'node:assert/strict';
import test from 'node:test';
import {sourceCards} from '../web/source-cards.mjs';

const sources=[{gid:12,brand:'科達',category:'單方',name:'科達單方'},
  {gid:34,brand:'科達',category:'複方',name:'科達複方'},
  {gid:56,brand:'其他',category:'單方',name:'其他單方'}];
const snapshots=new Map([[12,{rows:[{},{}],time:1}],[34,{rows:[],time:2}],[56,{rows:[{}],time:3}]]);
const render=(updates={})=>sourceCards({sources,snapshots,errors:new Map(),busy:false,
  esc:String,fmt:String,time:t=>'時間'+t,...updates});

test('matrix links to every enabled source including empty sheets and distinguishes missing combinations',()=>{
  const html=render();
  assert.match(html,/3 個來源已同步/);
  assert.match(html,/共 3 筆/);
  assert.match(html,/最近讀取 時間3/);
  assert.match(html,/#gid=34"[^>]+aria-label="科達複方，0 筆/);
  assert.equal((html.match(/target="_blank"/g)||[]).length,3);
  assert.match(html,/未設定/);
});

test('failed reads retain the last count but do not add it to the successful total',()=>{
  const html=render({errors:new Map([[12,'讀取逾時']])});
  assert.match(html,/2 \/ 3 個來源已同步/);
  assert.match(html,/已同步來源合計 1 筆/);
  assert.match(html,/科達單方，2 筆，同步失敗，上次讀取/);
  assert.match(html,/讀取逾時/);
});

test('catalog failure, first read failure, loading and an empty registry have distinct labels',()=>{
  const stale=render({errors:new Map([['catalog','無權限']])});
  assert.match(stale,/來源清單讀取失敗/);
  assert.doesNotMatch(stale,/個來源已同步|共 3 筆/);
  const first=render({snapshots:new Map(),errors:new Map([[12,'逾時']])});
  assert.match(first,/科達單方，讀取失敗/);
  assert.doesNotMatch(first,/科達單方，0 筆/);
  assert.match(render({busy:true}),/正在同步來源/);
  assert.match(render({sources:[]}),/目前沒有啟用的來源/);
});

test('keeps separate sheet links when a vendor has two sources in the same category',()=>{
  const extra={...sources[0],gid:78,name:'科達單方第二表'};
  const html=render({sources:[...sources,extra]});
  assert.match(html,/<small>科達單方第二表<\/small>/);
  assert.match(html,/#gid=78"/);
});
