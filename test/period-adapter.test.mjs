import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createHash} from 'node:crypto';

const dates = ['2026-11-01', '2026-11-02', '2026-11-03'];
const source = {name: '驗收單方', brand: '驗收', category: '單方', gid: 101};
const statusHeaders = ['日期', '廠商／類別', '登錄狀態', '經手人', '更新時間', '資料指紋'];
const copy = value => structuredClone(value);
const unifiedDraft=(lines=[])=>({kind:'tcm-loss-cumulative',version:3,date:dates[2],actor:'隔離測試員',reason:'QA unified',completionSheets:[source.name],confirmBlankZero:true,lines});
test('unified completion commits stock, ledger and completion atomically; repeated preview never re-deducts',()=>{
 const h=harness(false),d=unifiedDraft([{sheet:source.name,code:'QA1',name:'測試藥一',total:4}]);
 const p=h.ctx.lossV3Preview(d);assert.equal(p.completion[0].blankZeroCount,1);
 h.ctx.lossV3Commit(d,p.token);assert.equal(h.state(source.name).values[2][6],48);assert.equal(h.day(d.date).complete,true);assert.equal(h.batches.length,1);
 assert.throws(()=>h.ctx.lossV3Commit(d,p.token),/資料已變動/);
 const next=h.ctx.lossV3Preview(d);assert.equal(next.lines[0].delta,0);h.ctx.lossV3Commit(d,next.token);
 assert.equal(h.state(source.name).values[2][6],48);assert.equal(h.batches.length,1);
});
test('unified empty input completes blanks, preserves existing totals and excludes missing identities',()=>{
 const h=harness(false);h.state(source.name).values.push(['','','','待核對藥','','',8]);
 const before=copy(h.state(source.name).values),d=unifiedDraft(),p=h.ctx.lossV3Preview(d);
 assert.equal(p.completion[0].pendingCount,1);assert.equal(p.completion[0].blankZeroCount,1);assert.equal(p.completion[0].retainedCount,1);
 h.ctx.lossV3Commit(d,p.token);assert.deepEqual(h.state(source.name).values,before);assert.equal(h.day(d.date).eligibleComplete,true);assert.equal(h.day(d.date).complete,false);
 assert.equal(h.state('每日耗損明細').values.length,5);
});
test('completion fingerprint guards untouched-item changes between preview and commit',()=>{
 const h=harness(false),d=unifiedDraft(),p=h.ctx.lossV3Preview(d);h.state(source.name).values[3][3]='改名';
 assert.throws(()=>h.ctx.lossV3Commit(d,p.token),/資料已變動/);assert.equal(h.batches.length,0);
});
test('failed atomic batch changes neither stock nor completion; same preview can retry once',()=>{
 const h=harness(false),d=unifiedDraft([{sheet:source.name,code:'QA1',name:'測試藥一',total:4}]),p=h.ctx.lossV3Preview(d);
 h.setReject(true);assert.throws(()=>h.ctx.lossV3Commit(d,p.token),/atomic rejection/);assert.equal(h.state(source.name).values[2][6],50);assert.equal(h.day(d.date).complete,false);
 h.setReject(false);h.ctx.lossV3Commit(d,p.token);assert.equal(h.state(source.name).values[2][6],48);assert.equal(h.day(d.date).complete,true);
});
test('loss review checks the supplier once per execution and rejects a disabled supplier at commit',()=>{
 const h=harness(false);
 const d=unifiedDraft([{sheet:source.name,code:'QA1',name:'測試藥一',total:4}]);
 let enabled=true,reads=0;
 h.ctx.erpOrderSources_=()=>{reads++;return enabled?[source]:[];};
 const preview=h.ctx.lossV3Preview(d);
 assert.equal(reads,1);
 const before=h.batches.length;
 enabled=false;
 assert.throws(()=>h.ctx.lossV3Commit(d,preview.token),/完成分類|品項資料/);
 assert.equal(reads,2);
 assert.equal(h.batches.length,before);
});

function harness(legacy = true) {
  const headers = Array(17).fill(''), weekdays = Array(17).fill('');
  headers[1] = '編號'; headers[3] = '藥品名稱'; headers[4] = '價格'; weekdays[6] = '未拆封';
  headers[13] = new Date('2026-10-31T16:00:00Z'); weekdays[13] = '日';
  headers[14] = new Date('2026-11-01T16:00:00Z'); weekdays[14] = '一';
  headers[15] = new Date('2026-11-02T16:00:00Z'); weekdays[15] = '本周耗損合計';
  headers[16] = new Date('2026-11-02T16:00:00Z'); weekdays[16] = '二';
  const first = Array(17).fill(''), second = Array(17).fill('');
  first[1] = 'QA1'; first[3] = '測試藥一'; first[6] = 50; first[13] = 3; first[14] = 5; first[15] = 99; first[16] = 2;
  second[1] = 'QA2'; second[3] = '測試藥二'; second[6] = 40; second[14] = 0;
  const states = [
    {id: 101, name: source.name, values: [headers, weekdays, first, second], formulas: []},
    {id: 102, name: '訂貨統計設定', values: [['設定', '值'], ['擷取天數', 3], ['包含今天', true], ['統計起日', ''], ['統計迄日', ''], ['設定狀態', '設定完成']]},
    {id: 103, name: '耗損登錄狀態', values: [[...statusHeaders]]},
    {id:105,name:'每日耗損明細',values:[['日期','廠商／類別','藥品編號','藥品名稱','當日累計瓶數','版本','來源','核對狀態','備註','經手人','更新時間'],...[[dates[0],'QA1',3],[dates[1],'QA1',5],[dates[2],'QA1',2],[dates[1],'QA2',0]].map(([d,c,n])=>[d,source.name,c,c==='QA1'?'測試藥一':'測試藥二',n,0,'歷史移轉','已核對','','',''])]},
    {id: 104, name: '耗損V3_更正紀錄', values: [['版本ID', '交易JSON_V3']]}
  ];
  let available = true, released = 0, rejectBatch = false;
  const batches = [];
  const state = name => states.find(s => s.name === name);
  const sheet = s => ({
    getSheetId: () => s.id,
    getMaxColumns:()=>17, getMaxRows:()=>100,
    getLastRow: () => s.values.length,
    getLastColumn: () => Math.max(...s.values.map(r => r.length)),
    getRange: (r, c, n = 1, m = 1) => {
      if (r === 'B2:B3') { r = 2; c = 2; n = 2; m = 1; }
      const values = () => Array.from({length: n}, (_, i) => Array.from({length: m}, (_, j) => s.values[r - 1 + i]?.[c - 1 + j] ?? ''));
      return {getValues: values,getFormulas:()=>Array.from({length:n},(_,i)=>Array.from({length:m},(_,j)=>s.formulas?.[r-1+i]?.[c-1+j]??'')),getDisplayValues:()=>values().map(r=>r.map(String)), setValues: rows => rows.forEach((row, i) => row.forEach((value, j) => { s.values[r - 1 + i] ??= []; s.values[r - 1 + i][c - 1 + j] = value; }))};
    },
    getDataRange: () => ({getValues: () => copy(s.values), getFormulas: () => copy(s.formulas || []),getDisplayValues:()=>copy(s.values).map(r=>r.map(String))})
  });
  const book = {getSheetByName: name => { const s = state(name); return s ? sheet(s) : null; }};
  const dateString = date => new Intl.DateTimeFormat('sv-SE', {timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit'}).format(date);
  const hash = v => createHash('sha256').update(JSON.stringify(v)).digest('hex');
  const apply = ({requests}) => {
    if (rejectBatch) throw Error('fixture atomic rejection');
    batches.push(copy(requests));
    for (const request of requests) {
      if (request.addNamedRange || request.repeatCell || request.updateDimensionProperties) continue;
      if(request.addSheet){const p=request.addSheet.properties;states.push({id:p.sheetId,name:p.title,values:[]});continue;}
      if (request.appendCells || request.updateCells) {
        const u = request.appendCells || request.updateCells;
        const s = states.find(s => s.id === (u.sheetId ?? u.start.sheetId));
        if (!s) throw Error('fixture unknown sheet');
        const firstRow = request.appendCells ? s.values.length : u.start.rowIndex;
        const firstColumn = request.appendCells ? 0 : u.start.columnIndex;
        u.rows.forEach((row, i) => row.values.forEach((cell, j) => {
          s.values[firstRow + i] ??= [];
          const v = cell.userEnteredValue;
          s.values[firstRow + i][firstColumn + j] = v?.stringValue ?? v?.numberValue ?? v?.boolValue ?? '';
        }));
      } else throw Error('fixture unhandled request');
    }
  };
  const reads=[];
  function readGrids(id,{ranges,fields}){
    reads.push({id,ranges:[...ranges],fields});
    const sheets=[];
    for(const s of states){
      const prefix="'"+s.name.replace(/'/g,"''")+"'!";
      const data=ranges.filter(r=>r.startsWith(prefix)).map(range=>{
        const [,start,first,end,last]=range.slice(prefix.length).match(/^([A-Z])(\d+)?(?::([A-Z])(\d+)?)?$/);
        const startColumn=start.charCodeAt(0)-65,endColumn=(end||start).charCodeAt(0)-64;
        const startRow=Number(first||1)-1;
        return {startRow,startColumn,rowData:s.values.slice(startRow,last?Number(last):end?undefined:1).map((row,i)=>({
          values:Array.from({length:endColumn-startColumn},(_,j)=>{
            const c=startColumn+j,v=row[c]??'',formulaValue=s.formulas?.[startRow+i]?.[c];
            if(fields.includes('userEnteredValue')&&!fields.includes('effectiveValue')){
              return {userEnteredValue:formulaValue?{formulaValue}:v===''?{}:typeof v==='number'?{numberValue:v}:typeof v==='boolean'?{boolValue:v}:{stringValue:v}};
            }
            if(v instanceof Date)return {formattedValue:dateString(v),effectiveValue:{numberValue:v.getTime()/86400000+25569},effectiveFormat:{numberFormat:{type:'DATE'}}};
            return {formattedValue:String(v),effectiveValue:typeof v==='number'?{numberValue:v}:{stringValue:v},
              ...(formulaValue?{userEnteredValue:{formulaValue}}:{})};
          })
        }))};
      });
      if(data.length)sheets.push({properties:{sheetId:s.id,title:s.name,gridProperties:{rowCount:Math.max(100,s.values.length),columnCount:Math.max(...s.values.map(r=>r.length))}},data:data.reverse()});
    }
    return {sheets:sheets.reverse()};
  }
  const ctx = vm.createContext({Date, console, LOSS3: {inventory: 'inventory', log: '耗損V3_更正紀錄'},
    SpreadsheetApp: {openById: () => book, flush() {}},
    Utilities: {formatDate: dateString}, erpOrderSources_: () => [source],
    loss3Date_: value => {
      if (value instanceof Date) return dateString(value);
      if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value) throw Error('日期格式錯誤');
      return value;
    }, loss3Hash_: hash,
    LockService: {getScriptLock: () => ({tryLock: () => available, waitLock:()=>{if(!available)throw Error("locked");}, releaseLock: () => released++})},
    Sheets: {Spreadsheets: {batchUpdate: apply,get:readGrids}}
  });
  vm.runInContext(fs.readFileSync('gas/loss/Code.gs','utf8').replaceAll('\r\n','\n'), ctx);
  ctx.loss3Hash_=hash;ctx.loss3Date_=value=>{if(value instanceof Date)return dateString(value);if(!/^\d{4}-\d{2}-\d{2}$/.test(value))throw Error('日期格式錯誤');return String(value);};ctx.loss3Actor_=()=> 'fixture';ctx.loss3RefreshPosted_=()=>{};
  vm.runInContext(fs.readFileSync('gas/cloud/Period.gs','utf8').replaceAll('\r\n','\n'), ctx);
  vm.runInContext(fs.readFileSync('gas/cloud/order-catalog.gs','utf8'),ctx);
  ctx.erpOrderSources_=()=>[source];
  if(legacy){ctx.lossLedgerRead_=ss=>ctx.periodEvents_(ss,null);ctx.periodSnapshot_=ctx.periodLegacySnapshot_;}
  ctx.periodToday_ = () => dates[2];
  return {ctx, state, states, reads, book, batches, apply, hash, released: () => released, setLock: value => available = value, setReject: value => rejectBatch = value,
    read: input => ctx.periodRead_(input), day: date => ctx.periodDay_({date, sheet: source.name}),
    complete: date => { const day = ctx.periodDay_({date, sheet: source.name}); return ctx.periodComplete_({...day, actor: '隔離測試員', confirmBlankZero: true}); },
    event: (date, total, revision = 1, code = 'QA1', name = '測試藥一') => state('耗損V3_更正紀錄').values.push(['revision-' + revision, JSON.stringify({date, sheet: source.name, code, name, total, revision})])};
}

test('legacy migration reader uses Taipei raw dates, final daily totals, and excludes weekly subtotal columns', () => {
  const h = harness();
  h.event(dates[1], 3, 1); h.event(dates[1], 5, 2);
  const before = copy(h.state(source.name).values), result = h.read();
  assert.equal(result.period.start, dates[0]);
  assert.equal(result.period.end, dates[2]);
  assert.equal(result.rows[0].total, 10);
  assert.equal(result.rows[0].complete, false);
  assert.equal(result.rows[1].total, 0);
  assert.deepEqual(Array.from(result.completion[source.name].filter(day => !day.complete), day => day.date), dates);
  assert.deepEqual(h.state(source.name).values, before);
  assert.equal(h.batches.length, 0);
});

test('period settings permit custom periods, reject blank defaults, and round-trip saved values', () => {
  const h = harness();
  const settings = h.state('訂貨統計設定');
  settings.values[1][1] = '';
  assert.throws(() => h.read(), /輸入統計天數/);
  assert.equal(h.read({days: 1, includeToday: false}).rows[0].total, 5);
  assert.throws(() => h.ctx.periodSaveSettings_({days: '', includeToday: true}), /輸入統計天數/);
  assert.equal(settings.values[1][1], '');
  const saved = h.ctx.periodSaveSettings_({days: 7, includeToday: false});
  assert.equal(saved.days, 7); assert.equal(saved.includeToday, false);
  const result = h.read();
  assert.equal(result.period.start, '2026-10-27'); assert.equal(result.period.end, '2026-11-02');
  assert.equal(result.rows[0].total, 8);
});

test('selected-date status read is independent of the current statistics period and performs no writes', () => {
  const h = harness();
  h.state('訂貨統計設定').values[1][1] = '';
  const day = h.day('2026-10-20');
  assert.equal(day.date, '2026-10-20'); assert.equal(day.error, ''); assert.equal(day.complete, false);
  assert.equal(typeof day.fingerprint, 'string'); assert.equal(day.fingerprint.length, 64);
  assert.throws(() => h.day('2026-11-04'), /未來日期/);
  assert.equal(h.batches.length, 0);
});

test('completion records independently read back and retries are idempotent, including blank zero days', () => {
  const h = harness(), before = copy(h.state(source.name).values);
  for (const date of dates) h.complete(date);
  assert.equal(h.batches.length, 3);
  h.complete(dates[2]); assert.equal(h.batches.length, 3);
  const result = h.read();
  assert.equal(result.rows[0].complete, true); assert.equal(result.rows[0].total, 10);
  assert.equal(result.rows[1].complete, true); assert.equal(result.rows[1].total, 0);
  assert.equal(result.completion[source.name].every(day => day.complete), true);
  assert.equal(h.day(dates[2]).complete, true);
  h.complete('2026-10-20'); assert.equal(h.day('2026-10-20').complete, true);
  assert.deepEqual(h.state(source.name).values, before);
});

test('stale fingerprints and unconfirmed blanks reject completion before writing', () => {
  const h = harness(), snapshot = h.day(dates[2]);
  assert.throws(() => h.ctx.periodComplete_({...snapshot, actor: '隔離測試員'}), /空白代表零/);
  h.state(source.name).values[2][16] = 4;
  assert.throws(() => h.ctx.periodComplete_({...snapshot, actor: '隔離測試員', confirmBlankZero: true}), /資料已變更/);
  assert.equal(h.batches.length, 0);
  h.complete(dates[2]); assert.equal(h.day(dates[2]).complete, true);
  h.state(source.name).values[2][16] = 6;
  assert.equal(h.day(dates[2]).complete, false);
  assert.equal(h.read().completion[source.name][2].status, '待重新確認');
});

test('duplicate date columns, invalid headers, formula cells, duplicate codes, and audit mismatches are blocked', () => {
  const mutations = [
    h => { const s = h.state(source.name); s.values[0][17] = new Date('2026-11-02T16:00:00Z'); s.values[1][17] = '二'; s.values[2][17] = 2; },
    h => { h.state(source.name).values[0][16] = '11/03'; },
    h => { h.state(source.name).formulas[2] = []; h.state(source.name).formulas[2][16] = '=1+1'; },
    h => { h.state(source.name).values[3][1] = 'QA1'; },
    h => { h.event(dates[2], 9); },
    h => { h.state(source.name).values[2][16] = 0.5; }
  ];
  for (const mutate of mutations) {
    const h = harness(); mutate(h);
    assert.equal(h.read().rows[0].total, null);
    assert.ok(h.day(dates[2]).error);
    assert.throws(() => h.complete(dates[2]), /待核對/);
    assert.equal(h.batches.length, 0);
  }
});

test('loss invalidations deduplicate source/date, remain read-only until included in the caller batch', () => {
  const h = harness(); h.complete(dates[2]);
  const beforeCount = h.batches.length;
  const requests = h.ctx.periodInvalidations_(h.book, [
    {date: dates[2], sheet: source.name, code: 'QA1'}, {date: dates[2], sheet: source.name, code: 'QA2'}
  ], '隔離測試員', '2026-11-03T10:00:00Z');
  assert.equal(requests.length, 1); assert.equal(requests[0].appendCells.rows.length, 1);
  assert.equal(h.batches.length, beforeCount); assert.equal(h.day(dates[2]).complete, true);
  h.apply({requests});
  assert.equal(h.day(dates[2]).complete, false);
  assert.equal(h.state('耗損登錄狀態').values.at(-1)[2], '待重新確認');
  assert.equal(h.ctx.periodInvalidations_(h.book, [], '隔離測試員', '').length, 0);
});

test('actual cumulative commit writes independent ledger, stock, audit and completion invalidation in one atomic batch', () => {
  const h = harness(false); h.complete(dates[2]);
  h.ctx.loss3Actor_ = () => 'fixture@example.invalid';
  h.ctx.loss3Hash_ = h.hash;
  h.ctx.loss3RefreshPosted_ = () => {};
  const plan = {key: 'QA1-day', date: dates[2], sheet: source.name, code: 'QA1', name: '測試藥一', sheetId: 101, row: 2, col: 16, total: 4, before: 2, delta: 2, stockAfter: 48, revision: 0};
  h.ctx.loss3Read_ = () => ({ss: h.book, log: h.book.getSheetByName('耗損V3_更正紀錄'), ledger:h.ctx.lossLedgerRead_(h.book), token: 'review', plan: [plan], draft: {date: dates[2], actor: '隔離測試員'}});
  const before = h.batches.length;
  h.ctx.lossV3Commit({}, 'review');
  assert.equal(h.batches.length, before + 1);
  const batch = h.batches.at(-1);
  assert.ok(batch.some(r => r.updateCells?.start.columnIndex === 6));
  assert.ok(!batch.some(r => r.updateCells?.start.columnIndex === 16));
  assert.ok(batch.some(r => r.appendCells?.sheetId === 105));
  assert.ok(batch.some(r => r.appendCells?.sheetId === 104));
  assert.ok(batch.some(r => r.appendCells?.sheetId === 103));
  assert.equal(h.state(source.name).values[2][6], 48);
  assert.equal(h.day(dates[2]).complete, false);
  h.ctx.loss3Read_ = () => ({ss: h.book, token: 'review', plan: [], draft: {date: dates[2]}});
  h.ctx.lossV3Commit({}, 'review'); assert.equal(h.batches.length, before + 1);
});

test('lock and atomic failure preserve completion status and always release acquired locks', () => {
  const h = harness(), day = h.day(dates[2]);
  h.setLock(false);
  assert.throws(() => h.read(), /其他交易/);
  assert.throws(() => h.ctx.periodComplete_({...day, actor: '隔離測試員', confirmBlankZero: true}), /其他交易/);
  h.setLock(true); h.setReject(true);
  const released = h.released();
  assert.throws(() => h.ctx.periodComplete_({...day, actor: '隔離測試員', confirmBlankZero: true}), /atomic rejection/);
  assert.equal(h.released(), released + 1);
  assert.equal(h.state('耗損登錄狀態').values.length, 1);
  assert.equal(h.batches.length, 0);
});

test('generated period backend exactly matches the pure core and adapter sources', () => {
  const expected = 'const LossPeriod=(function(){\n' + fs.readFileSync('src/loss-period.mjs','utf8').replaceAll('\r\n','\n').replaceAll('export ', '') + '\nreturn {lossPeriod,summarizeLossPeriod};})();\n' + fs.readFileSync('gas/cloud/period-adapter.gs','utf8').replaceAll('\r\n','\n');
  assert.equal(fs.readFileSync('gas/cloud/Period.gs','utf8').replaceAll('\r\n','\n'), expected);
});

 test('ledger statistics ignore original daily formulas and columns, and never write',()=>{
 const h=harness(false),s=h.state(source.name);s.formulas[2]=[];s.formulas[2][16]='=999';s.values[2][16]=999;s.values[0][17]='broken';s.values[1][17]='三';
 const before=copy(s);assert.equal(h.read().rows[0].total,10);assert.deepEqual(s,before);assert.equal(h.batches.length,0);
 });
 test('ledger completion detects latest revisions but ignores legacy cell edits',()=>{
 const h=harness(false);for(const d of dates)h.complete(d);h.state(source.name).values[2][16]=999;assert.equal(h.day(dates[2]).complete,true);
 h.state('每日耗損明細').values.push([dates[2],source.name,'QA1','測試藥一',4,1,'耗損入帳','已核對','','','']);assert.equal(h.read().rows[0].total,12);assert.equal(h.day(dates[2]).complete,false);
 });
 test('ledger errors, missing migration and duplicate revisions fail closed',()=>{
 const h=harness(false),s=h.state('每日耗損明細');s.values[1][7]='待核對';s.values[1][8]='公式待核對';assert.equal(h.read().rows[0].total,null);assert.throws(()=>h.complete(dates[0]),/待核對/);
 s.values.push(copy(s.values[2]));assert.throws(()=>h.read(),/版本/);s.name='missing';assert.throws(()=>h.read(),/尚未完成移轉/);
 });
 test('real ledger preview and commit preserve all source date columns and formulas',()=>{
 const h=harness(false),s=h.state(source.name);s.formulas[2]=[];s.formulas[2][16]='=2';const before=copy(s);const draft={kind:'tcm-loss-cumulative',version:3,date:dates[2],actor:'test',lines:[{sheet:source.name,code:'QA1',name:'測試藥一',total:4}]};
 const preview=h.ctx.lossV3Preview(draft);assert.equal(preview.lines[0].before,2);h.ctx.lossV3Commit(draft,preview.token);assert.equal(s.values[2][6],48);assert.equal(s.values[2][16],2);assert.deepEqual(s.formulas,before.formulas);assert.equal(h.read().rows[0].total,12);
 assert.equal(h.ctx.lossV3Commit(draft,h.ctx.lossV3Preview(draft).token).count,0);
 draft.lines[0].total=0;draft.reason='更正';h.ctx.lossV3Commit(draft,h.ctx.lossV3Preview(draft).token);assert.equal(s.values[2][6],52);assert.equal(h.read().rows[0].total,8);
 });

 test('migration is idempotent, excludes weekly totals, retains formula errors and never changes source',()=>{
 const h=harness(false);h.state('每日耗損明細').name='old fixture';h.state(source.name).formulas[2]=[];h.state(source.name).formulas[2][16]='=2';const before=copy(h.state(source.name));const result=h.ctx.lossLedgerMigrate();assert.equal(result.sourceUnchanged,true);assert.deepEqual(h.state(source.name),before);assert.equal(h.ctx.lossLedgerMigrate().alreadyMigrated,true);assert.equal(h.batches.length,1);assert.equal(h.read().rows[0].total,null);assert.ok(h.state('耗損明細移轉核對').values.some(r=>String(r[3]).includes('公式')));
 });
// Keep the native range adapter available as a reference and for typed fallback.
function periodBatchHarness(){
 const h=harness(false),{ctx}=h;
 const second={name:"新'複方",brand:"新'",category:'複方',gid:409};
 const other=copy(h.state(source.name));
 other.id=second.gid;other.name=second.name;
 other.values[2][1]='009';other.values[2][3]='另一組';
 h.states.push(other,{id:210,name:'廠商設定',values:[
  ['啟用','廠商','類別','工作表ID','顯示順序'],
  [true,second.brand,second.category,second.gid,2],[true,source.brand,source.category,source.gid,1]
 ]});
 ctx.erpOrderSources_=()=>[source,second];
 vm.runInContext(fs.readFileSync('gas/cloud/Direct.gs','utf8'),ctx);
 const plan=(start=dates[0])=>ctx.lossLedgerPlanning_({sheet:source.name,start,end:dates[2]});
 const stats=input=>{const {readAt,...data}=h.read(input);assert.ok(Date.parse(readAt));return copy(data);};
 const calls=[];
 function enable(){
  const id=vm.runInContext('LOSS3.inventory',ctx);
  ctx.ERP={inventory:id};
  vm.runInContext(fs.readFileSync('gas/cloud/Overview.gs','utf8'),ctx);
  function range(s,first,end,limit,options){
   const shown=options.valueRenderOption==='FORMATTED_VALUE';
   const values=s.values.slice(0,limit).map((row,n)=>{
    const cells=Array.from({length:end-first},(_,i)=>{
     const value=row[i+first]??'';
     if(shown)return String(value);
     if(options.valueRenderOption==='FORMULA')return s.formulas?.[n]?.[i+first]||value;
     if(value instanceof Date)return options.dateTimeRenderOption==='FORMATTED_STRING'?'2026/11/01':value.getTime()/86400000+25569;
     return value;
    });
    while(cells.at(-1)==='')cells.pop();
    return cells;
   });
   while(values.at(-1)?.length===0)values.pop();
   const title="'"+s.name.replace(/'/g,"''")+"'!";
   return {range:title+String.fromCharCode(65+first)+'1:'+String.fromCharCode(64+end)+(limit||100),majorDimension:'ROWS',values};
  }
  ctx.Sheets.Spreadsheets.Values={
   batchGet(book,options){
    assert.equal(book,id);
    calls.push(copy(options));
    return {valueRanges:options.ranges.map(a1=>{
     const [,name,start,end,last]=a1.match(/^'(.+)'!([A-Z])1?:([A-Z])(\d+)?$/);
     return range(h.state(name.replaceAll("''","'")),start.charCodeAt(0)-65,end.charCodeAt(0)-64,last?Number(last):undefined,options);
    })};
   },
   batchGetByDataFilter(options,book){
    assert.equal(book,id);
    calls.push(copy(options));
    return {valueRanges:options.dataFilters.map(filter=>{
     const {sheetId,startColumnIndex=0,endColumnIndex,endRowIndex}=filter.gridRange;
     const tab=h.states.find(s=>s.id===sheetId);
     return {dataFilters:[filter],valueRange:range(tab,startColumnIndex,endColumnIndex,endRowIndex,options)};
    }).reverse()};
   }
  };
 }
 return {...h,other,stats,plan,calls,enable};
}

const dailyChange=()=>unifiedDraft([{sheet:source.name,code:'QA1',name:'測試藥一',total:4}]);
function fastLoss(){
 const h=periodBatchHarness();
 h.enable();
 h.rawReads=[];
 h.ctx.ScriptApp={getOAuthToken:()=> 'fixture'};
 h.ctx.UrlFetchApp={fetch:(url,opts)=>{
  const request=new URL(url),fields=request.searchParams.get('fields');
  const ranges=JSON.parse(opts.payload).dataFilters.map(f=>f.a1Range);
  h.rawReads.push({url:request,opts,ranges,fields});
  const data=h.ctx.Sheets.Spreadsheets.get(vm.runInContext('LOSS3.inventory',h.ctx),{ranges,fields});
  return {getResponseCode:()=>200,getContentText:()=>JSON.stringify(data)};
 }};
 // Do not let a slow fallback conceal a missing read or formula guard.
 h.ctx.SpreadsheetApp.openById=()=>{throw Error('unexpected full inventory read');};
 return h;
}
function refreshHarness(){
 const h=fastLoss(),data=new Map();
 h.ctx.CacheService={getUserCache:()=>({get:key=>data.get(key),put:(key,value)=>data.set(key,value)})};
 h.ctx.erpDailyBulk_=()=>{throw Error('calculated fallback');};
 h.ctx.erpDailyRememberLayout_(h.ctx.erpOrderSources_());
 const reload=()=>h.ctx.erpDailyLossGrid_({date:dates[2]});
 return {...h,data,reload};
}
test('fresh daily refresh reads persisted inventory, prices, ledger and completion, caching only the supplier layout',()=>{
 const h=refreshHarness(),d=dailyChange();
 assert.equal(h.data.size,1);
 const info=JSON.parse([...h.data.values()][0]);
 assert.deepEqual(info,h.ctx.erpOrderSources_().map(s=>[s.gid,s.name]));
 const primary=h.state(source.name);
 primary.values[2][4]=120;primary.values[3][4]=0;
 const day=h.reload();
 assert.equal(day.loss[0].stock,50);
 assert.equal(day.loss[0].posted,2);
 assert.equal(day.sheets[source.name][2][4],'120');
 assert.equal(day.sheets[source.name][3][4],'0');
 assert.equal(h.rawReads.length,1);
 assert.ok(!h.rawReads[0].ranges.some(a=>a.includes('更正紀錄')));
 assert.ok(h.rawReads[0].ranges.includes("'新''複方'!B:G"));
 assert.doesNotMatch(h.rawReads[0].fields,/effectiveValue|formattedValue/);
 const p=h.ctx.lossV3Preview(d);
 const {readback}=h.ctx.lossV3Commit(d,p.token,true);
 const {readAt,...fresh}=h.reload(),{readAt:posted,...expected}=readback.grid;
 assert.deepEqual(copy(fresh),copy(expected));assert.equal(fresh.loss[0].stock,48);
 assert.equal(fresh.loss[0].posted,4);
 primary.values[2][4]=180;primary.values[2][6]=13;primary.formulas[3]={5:'=TODAY()'};
 const updated=h.reload();
 assert.equal(updated.loss[0].stock,13);
 assert.equal(updated.sheets[source.name][2][4],'180');
 assert.match(updated.loss[1].error,/庫存或更新日期/);
 assert.equal(updated.loss[1].posted,null);
 assert.equal(h.batches.length,1);
});
test('fresh daily refresh falls back on formula displays, incomplete reads, changed layout and invalid metadata',()=>{
 for(const change of [
  h=>h.state(source.name).formulas[2]={6:'=7+7'},
  h=>h.state(source.name).formulas[2]={4:'=12+2'},
  h=>h.state(source.name).formulas[2]={3:'="藥"'},
  h=>h.state('廠商設定').values[1][0]=false,
  h=>h.state('廠商設定').values[2][3]=798,
  h=>h.state('廠商設定').values[2][1]='新名',
  h=>h.state(source.name).id=555,
  h=>h.state(source.name).values[2][1]=90,
  h=>h.state('每日耗損明細').values[0][0]='未知',
  h=>h.state('耗損登錄狀態').values[0][0]='未知',
  h=>h.ctx.UrlFetchApp.fetch=()=>({getResponseCode:()=>503}),
  h=>h.ctx.CacheService.getUserCache=()=>{throw Error('cache');},
  h=>h.data.clear(),
 ]){
  const h=refreshHarness();change(h);
  assert.throws(h.reload,/calculated fallback/);
  assert.equal(h.batches.length,0);
 }
});
test('daily batches match native preview and commit, including untouched rows, quoted tabs and repeat submissions',()=>{
 const h=fastLoss(),native=periodBatchHarness(),d=dailyChange();
 d.lines.push({sheet:h.other.name,code:'009',name:'另一組',total:3});
 d.completionSheets.push(h.other.name);
 for(const fixture of [h,native])fixture.state(source.name).values.push(['','','','待核對']);
 const expected=native.ctx.lossV3Preview(d),p=h.ctx.lossV3Preview(d);
 assert.deepEqual(copy(p),copy(expected));
 assert.equal(p.completion[0].pendingCount,1);assert.equal(p.lines[1].stockAfter,47);
 assert.equal(h.batches.length,0);
 assert.equal(h.calls.length,1);assert.equal(h.reads.length,1);
 h.ctx.lossV3Commit(d,p.token);
 assert.equal(h.calls.length,2);assert.equal(h.reads.length,2);
 assert.equal(h.batches.length,1);
 assert.equal(h.state(source.name).values[2][6],48);
 assert.equal(h.state(h.other.name).values[2][6],47);
 assert.equal(h.state('每日耗損明細').values.length,7);
 assert.equal(h.state('耗損V3_更正紀錄').values.length,3);
 assert.deepEqual(h.state('耗損登錄狀態').values.slice(1).map(r=>r[2]),['待重新確認','待重新確認','部分完成','已完成']);
 assert.throws(()=>h.ctx.lossV3Commit(d,p.token),/已變動/);
 const fresh=h.ctx.lossV3Preview(d);
 assert.ok(fresh.completion.every(s=>s.eligibleComplete));
 assert.ok(fresh.lines.every(r=>r.delta===0&&r.revision===1));
 h.ctx.lossV3Commit(d,fresh.token);
 assert.equal(h.batches.length,1);
});
test('fresh reads under the lock reject a new formula or stock change, renamed peer or damaged ledger without a write',()=>{
 for(const [name,alter,expected] of [
  ['stock',h=>h.state(source.name).values[2][6]++,/已變動/],
  ['stock formula',h=>{h.state(source.name).formulas[2]={6:'=50'};},/公式/],
  ['date formula',h=>{h.state(source.name).formulas[2]={5:'=TODAY()'};},/公式/],
  ['date as stock',h=>{h.state(source.name).values[2][6]=new Date('2026-10-01');},/瓶數|日期|庫存/],
  ['renamed peer',h=>{h.state(source.name).values[3][3]='改名';},/已變動/],
  ['wrong id',h=>h.state(source.name).id++,/來源|分頁|工作表/],
  ['duplicate',h=>h.state(source.name).values.push(['','QA1','','測試藥一']),/編號/],
  ['unrelated day',h=>h.state('每日耗損明細').values.push(['','壞資料']),/日期/],
  ['status',h=>{h.state('耗損登錄狀態').values[0][2]='異常';},/狀態/],
  ['log',h=>h.state('耗損V3_更正紀錄').values.push(['id',JSON.stringify({key:JSON.stringify([dates[2],source.name,'QA1']),total:5,revision:4})]),/不一致/]
 ]){
  const h=fastLoss(),d=dailyChange(),p=h.ctx.lossV3Preview(d);alter(h);
  assert.throws(()=>h.ctx.lossV3Commit(d,p.token),expected,name);
  assert.equal(h.batches.length,0,name);
 }
});
test('empty completion, unmarked loss and correction to zero use the same live data and idempotent journal',()=>{
 const h=fastLoss(),complete=unifiedDraft();
 const commit=d=>h.ctx.lossV3Commit(d,h.ctx.lossV3Preview(d).token);
 commit(complete);assert.equal(h.batches.length,1);
 assert.equal(h.state('每日耗損明細').values.length,5);
 const d=dailyChange();delete d.completionSheets;delete d.confirmBlankZero;
 commit(d);assert.equal(h.state('耗損登錄狀態').values.at(-1)[2],'待重新確認');
 d.lines[0].total=0;d.reason='登錄更正';commit(d);commit(d);
 assert.equal(h.state(source.name).values[2][6],52);
 assert.equal(h.state('每日耗損明細').values.length,7);
 assert.equal(h.batches.length,3);
});

test('a blank, text, negative or formula stock is never counted as a confirmed zero in the daily form or order totals',()=>{
 for(const value of ['', '0無', -1, 1.5, 'formula']){
  const h=periodBatchHarness(),d=unifiedDraft(),tab=h.state(source.name);
  const day=()=>h.day(d.date);
  const mark=()=>{tab.values[3][6]=value==='formula'?1:value;if(value==='formula')tab.formulas[3]={5:'=TODAY()'};};
  const before=h.ctx.lossV3Preview(d);
  mark();
  assert.throws(()=>h.ctx.lossV3Commit(d,before.token),/已變動/);
  assert.equal(h.batches.length,0);
  const native=h.ctx.lossV3Preview(d),state=native.completion[0];
  assert.equal(state.eligibleCount,1);assert.equal(state.pendingCount,1);
  assert.equal(state.blankZeroCount,0);assert.equal(state.retainedCount,1);
  assert.match(state.pendingItems[0].reason,/庫存或更新日期/);
  h.enable();
  assert.deepEqual(copy(h.ctx.lossV3Preview(d)),copy(native));
  h.ctx.lossV3Commit(d,native.token);
  assert.equal(h.state('耗損登錄狀態').values.at(-1)[2],'部分完成');
  assert.equal(day().partial,true);
  const period=h.stats({start:d.date,end:d.date});
  assert.equal(period.completion[source.name][0].partial,true);
  assert.equal(period.rows[0].total,2);assert.equal(period.rows[0].complete,true);
  assert.equal(period.rows[1].total,null);assert.equal(period.rows[1].complete,false);
  assert.equal(h.ctx.erpDailyLossGrid_({date:d.date}).completion[source.name].pendingCount,1);
  tab.values[3][6]=40;tab.formulas[3]=[];
  assert.equal(day().eligibleComplete,false);
  assert.equal(h.ctx.lossV3Preview(d).completion[0].blankZeroCount,1);
 }
});
test('later stock issues do not rewrite a completed past day or remove a recorded total',()=>{
 const h=harness(false),d=unifiedDraft(),tab=h.state(source.name);
 h.ctx.lossV3Commit(d,h.ctx.lossV3Preview(d).token);
 const fingerprint=h.day(d.date).fingerprint;
 h.ctx.periodToday_=()=> '2026-11-04';
 tab.values[3][6]='';tab.values[2][6]='0無';
 assert.equal(h.day(d.date).complete,true);
 assert.equal(h.day(d.date).fingerprint,fingerprint);
 assert.equal(h.read({start:d.date,end:d.date}).rows[0].total,2);
});

test('historical changes retain confirmed blanks and agree with the next preview, day and order statistics',()=>{
 for(const fast of [false,true]){
  const h=periodBatchHarness(),blank=unifiedDraft(),d=dailyChange();
  if(fast)h.enable();
  h.ctx.lossV3Commit(blank,h.ctx.lossV3Preview(blank).token,true);
  h.ctx.periodToday_=()=> '2026-11-04';
  h.state(source.name).values[3][6]='';
  const p=h.ctx.lossV3Preview(d),state=p.completion[0];
  assert.equal(state.pendingCount,0);assert.equal(state.blankZeroCount,1);
  h.ctx.lossV3Commit(d,p.token,true);
  assert.equal(h.state(source.name).values[2][6],48);
  const day=h.day(d.date),next=h.ctx.lossV3Preview(d).completion[0];
  assert.equal(day.complete,true);assert.equal(day.fingerprint,state.afterFingerprint);
  assert.equal(next.eligibleComplete,true);assert.equal(next.blankZeroCount,1);
  const period=h.stats({start:d.date,end:d.date});
  assert.equal(period.rows[0].total,4);assert.equal(period.rows[1].total,0);
  assert.equal(period.completion[source.name][0].complete,true);
 }
});
test('a changed past entry does not turn an unconfirmed missing stock into a zero',()=>{
 const h=periodBatchHarness(),d=dailyChange();
 h.ctx.periodToday_=()=> '2026-11-04';
 h.state(source.name).values[3][6]='';
 const p=h.ctx.lossV3Preview(d);
 assert.equal(p.completion[0].pendingCount,1);
 h.ctx.lossV3Commit(d,p.token,true);
 assert.equal(h.day(d.date).partial,true);
 assert.equal(h.day(d.date).fingerprint,p.completion[0].afterFingerprint);
});
test('literal equals text and formulas agree across daily, completion and order reads',()=>{
 for(const formula of [false,true]){
  const h=periodBatchHarness(),d=unifiedDraft(),tab=h.state(source.name);
  tab.values[3][5]='=literal';
  if(formula)tab.formulas[3]={5:'="=literal"'};
  h.enable();
  const p=h.ctx.lossV3Preview(d),expected=Number(formula);
  assert.equal(p.completion[0].pendingCount,expected);
  h.ctx.lossV3Commit(d,p.token,true);
  assert.equal(h.ctx.erpDailyLossGrid_({date:d.date}).completion[source.name].pendingCount,expected);
  assert.equal(h.stats({start:d.date,end:d.date}).completion[source.name][0].pendingCount,expected);
 }
});
test('correction rejects overflow before any stock or journal writes',()=>{
 const h=fastLoss(),d=dailyChange();
 d.lines[0].total=0;h.state(source.name).values[2][6]=1000000;
 assert.throws(()=>h.ctx.lossV3Preview(d),/瓶數|上限/);
 h.state(source.name).values[2][6]=999998;
 assert.equal(h.ctx.lossV3Preview(d).lines[0].stockAfter,1000000);
 assert.equal(h.batches.length,0);
});
test('stored grid transport and parse errors fall back to the Sheets service and verify persisted cells without retrying writes',()=>{
 for(const fetch of [()=>{throw Error('fixture transport');},()=>({getResponseCode:()=>200,getContentText:()=>'{bad'}),()=>({getResponseCode:()=>429})]){
  const h=fastLoss(),d=dailyChange();
  h.ctx.UrlFetchApp.fetch=fetch;
  const p=h.ctx.lossV3Preview(d);
  assert.equal(h.reads.length,1);
  const result=h.ctx.lossV3Commit(d,p.token,true);
  assert.equal(result.readback,undefined);
  assert.equal(h.batches.length,1);
  assert.ok(h.reads.at(-1).ranges.includes("'驗收單方'!F3:G3"));
  assert.ok(h.reads.at(-1).ranges.includes("'耗損登錄狀態'!A2:F3"));
 }
});
test('fallback verifies new journal, ledger, status, date and stock cells even when a different supplier uses formulas',()=>{
 for(const mode of ['formula','transport','native']){
  for(const damage of [
   h=>h.state('耗損V3_更正紀錄').values.pop(),
   h=>{h.state('每日耗損明細').values.at(-1)[9]='錯誤經手人';},
   h=>{h.state('每日耗損明細').values.at(-1)[8]='錯誤原因';},
   h=>{h.state('耗損登錄狀態').values.at(-1)[3]='錯誤經手人';},
   h=>{h.state(source.name).values[2][5]='1900-01-01';},
   h=>{h.state(source.name).formulas[2]={6:'=48'};}
  ]){
   const h=mode==='native'?periodBatchHarness():fastLoss(),d=dailyChange();
   if(mode==='formula')h.state(h.other.name).formulas[2]={6:'=50'};
   if(mode==='transport')h.ctx.UrlFetchApp.fetch=()=>({getResponseCode:()=>503});
   const p=h.ctx.lossV3Preview(d);
   h.ctx.Sheets.Spreadsheets.batchUpdate=req=>{h.apply(req);damage(h);};
   assert.throws(()=>h.ctx.lossV3Commit(d,p.token,true),/讀回|核對/,mode);
   assert.equal(h.batches.length,1);assert.equal(h.state(source.name).values[2][6],48);
  }
 }
});
test('a rejected loss declares no write only on an opted-in stale preview and never on a batch error',()=>{
 for(const h of [periodBatchHarness(),fastLoss()]){
  const draft={...dailyChange(),reportLossConflict:true},p=h.ctx.lossV3Preview(draft);
  h.state(source.name).values[2][6]--;
  assert.deepEqual(copy(h.ctx.lossV3Commit(draft,p.token,true)),{rejected:'LOSS_PREVIEW_CHANGED',written:false});
  assert.equal(h.batches.length,0);
  assert.throws(()=>h.ctx.lossV3Commit(draft,p.token),/已變動/);
  assert.throws(()=>h.ctx.lossV3Commit(dailyChange(),p.token,true),/已變動/);
  assert.equal(h.batches.length,0);
  h.setReject(true);
  assert.throws(()=>h.ctx.lossV3Commit(draft,h.ctx.lossV3Preview(draft).token,true),/atomic rejection/);
  assert.equal(h.batches.length,0);
 }
});
test('formula dates and unused columns retain a fast receipt with guarded stock and identical pending items',()=>{
 const h=fastLoss(),d=dailyChange();
 h.state(source.name).formulas[3]={5:'=TODAY()'};
 h.state(h.other.name).formulas[2]={4:'=1+2',5:'=TODAY()'};
 h.state(h.other.name).formulas[3]={2:'="ignored"'};
 const p=h.ctx.lossV3Preview(d);
 assert.equal(p.completion[0].pendingCount,1);
 const {readback}=h.ctx.lossV3Commit(d,p.token,true);
 assert.ok(readback);assert.equal(h.rawReads.length,3);
 assert.equal(readback.completion[0].partial,true);
 assert.equal(readback.completion[0].fingerprint,p.completion[0].afterFingerprint);
 assert.equal(readback.grid.completion[source.name].pendingCount,1);
 assert.equal(readback.grid.completion[h.other.name].pendingCount,1);
 assert.equal(readback.grid.loss.find(l=>l.code==='009').posted,null);
 assert.match(readback.grid.loss.find(l=>l.code==='009').error,/庫存或更新日期/);
 assert.equal(readback.grid.loss.find(l=>l.code==='QA1').posted,4);
});
test('the hosted receipt retains reference prices without changing E or waiting on a price formula',()=>{
 const h=fastLoss(),d=dailyChange();
 const primary=h.state(source.name),secondary=h.state(h.other.name);
 primary.values[2][4]=120.55;primary.values[3][4]=0;
 secondary.values[2][4]=180;secondary.formulas[2]={4:'=90*2'};
 const p=h.ctx.lossV3Preview(d);
 const {readback}=h.ctx.lossV3Commit(d,p.token,true);
 assert.ok(readback);assert.equal(h.rawReads.length,3);
 const {sheets,loss}=readback.grid;
 assert.equal(String(sheets[source.name][2][4]),'120.55');
 assert.equal(String(sheets[source.name][3][4]),'0');
 assert.equal(sheets[h.other.name][2][4],'');
 assert.equal(loss.find(r=>r.sheet===h.other.name&&r.row===3).pendingPrice,true);
 assert.equal(loss.find(r=>r.sheet===source.name&&r.row===3).posted,4);
 assert.equal(primary.values[2][4],120.55);assert.equal(primary.values[3][4],0);
 assert.equal(secondary.formulas[2][4],'=90*2');
 assert.ok(!JSON.stringify(readback).includes('=90*2'));
});
test('the hosted receipt reads back actual stored values after the batch, including untouched suppliers and partial completion',()=>{
 const h=fastLoss(),d=dailyChange();
 h.state(source.name).values.push(['','','','缺編號']);
 const p=h.ctx.lossV3Preview(d);
 const {readback}=h.ctx.lossV3Commit(d,p.token,true);
 assert.ok(readback);
 assert.equal(h.rawReads.length,3);
 const {url,fields,ranges,opts}=h.rawReads[2];
 for(const request of h.rawReads.slice(0,2)){
  assert.match(request.fields,/effectiveValue/);
  assert.ok(request.ranges.includes("'驗收單方'!B:G"));
  assert.ok(!request.ranges.includes("'新''複方'!B:G"));
 }
 assert.equal(url.origin,'https://sheets.googleapis.com');
 assert.equal(url.pathname,'/v4/spreadsheets/'+vm.runInContext('LOSS3.inventory',h.ctx)+':getByDataFilter');
 assert.equal(opts.method,'post');assert.equal(opts.followRedirects,false);
 assert.equal(opts.headers.Authorization,'Bearer fixture');
 assert.match(fields,/userEnteredValue/);assert.doesNotMatch(fields,/effectiveValue|formattedValue/);
 assert.ok(ranges.includes("'新''複方'!B:G"));
 assert.ok(!JSON.stringify(readback).includes('交易JSON_V3'));
 assert.equal(h.reads.length,3);assert.equal(h.batches.length,1);
 assert.equal(readback.lines[0].stock,48);assert.equal(readback.lines[0].revision,1);
 assert.equal(readback.lines[0].delta,0);
 assert.equal(readback.completion[0].partial,true);
 assert.equal(readback.completion[0].fingerprint,p.completion[0].afterFingerprint);
 assert.equal(readback.grid.loss.find(r=>r.code==='QA1').posted,4);
 assert.equal(readback.grid.loss.find(r=>r.code==='009').stock,50);
 assert.equal(readback.grid.completion[source.name].pendingCount,1);
 assert.deepEqual(copy(readback.lines),copy(h.ctx.lossV3Preview(d).lines));
 const repeat=h.ctx.lossV3Commit(d,h.ctx.lossV3Preview(d).token,true);
 assert.equal(repeat.readback.lines[0].stock,48);assert.equal(h.batches.length,1);
});
test('a write response alone cannot certify a modified stock, journal, operator or completion',()=>{
 for(const damage of [
  h=>h.state(source.name).values[2][6]++,
  h=>{h.state('每日耗損明細').values.at(-1)[9]='不同經手人';},
  h=>h.state('耗損V3_更正紀錄').values.pop(),
  h=>h.state('耗損登錄狀態').values.pop()
 ]){
  const h=fastLoss(),d=dailyChange(),p=h.ctx.lossV3Preview(d);
  h.ctx.Sheets.Spreadsheets.batchUpdate=req=>{h.apply(req);damage(h);};
  assert.throws(()=>h.ctx.lossV3Commit(d,p.token,true),/讀回|核對/);
  assert.equal(h.batches.length,1);
 }
});
test('an unrelated formula does not wait for recalculation on the new client, stays guarded and cannot be overwritten',()=>{
 const h=fastLoss(),d={...dailyChange(),deferFormulaStock:true};
 h.state(h.other.name).formulas[2]={6:'=50'};
 h.state(source.name).formulas[3]={6:'=40'};
 const p=h.ctx.lossV3Preview(d);
 const result=h.ctx.lossV3Commit(d,p.token,true);
 assert.ok(result.readback);assert.equal(h.batches.length,1);
 assert.equal(h.rawReads.length,3);
 const {grid}=result.readback,other=grid.loss.find(l=>l.code==='009');
 assert.equal(other.stock,null);assert.equal(other.posted,null);
 assert.equal(other.pendingFormula,true);assert.match(other.error,/庫存或更新日期/);
 assert.equal(grid.loss.find(l=>l.code==='QA2'&&l.sheet===source.name).pendingFormula,true);
 assert.equal(grid.completion[source.name].partial,true);
 const booked=grid.loss.find(l=>l.code==='QA1');
 assert.equal(booked.stock,48);assert.equal(booked.posted,4);assert.ok(!booked.pendingFormula);
 assert.equal(result.readback.completion[0].fingerprint,p.completion[0].afterFingerprint);
 assert.throws(()=>h.ctx.lossV3Preview({...d,lines:[{sheet:source.name,code:'QA2',name:'測試藥二',total:1}]}),/公式/);
});
test('an unrelated formula on a legacy client or a calculated identity keeps the original calculated refresh',()=>{
 for(const column of [1,3,6]){
  const h=fastLoss(),d={...dailyChange(),deferFormulaStock:column!==6};
  h.state(h.other.name).formulas[2]={[column]:'=50'};
  const p=h.ctx.lossV3Preview(d);
  assert.equal(h.ctx.lossV3Commit(d,p.token,true).readback,undefined);
  assert.equal(h.batches.length,1);
 }
});
test('formatted blank rows below the last record do not count as journal entries',()=>{
 const h=fastLoss(),d=dailyChange(),p=h.ctx.lossV3Preview(d);
 const api=h.ctx.Sheets.Spreadsheets,get=api.get;
 api.get=(id,opts)=>{
  const result=get(id,opts);
  if(!opts.fields.includes('effectiveValue'))for(const sh of result.sheets){
   sh.data[0].rowData.push({values:[{userEnteredFormat:{numberFormat:{type:'TEXT'}}}]});
  }
  return result;
 };
 assert.equal(h.ctx.lossV3Commit(d,p.token,true).readback.lines[0].stock,48);
});

test('period and planning value batches match native rows, order, fingerprints and 13-column projection',()=>{
 const h=periodBatchHarness(),rows=h.state(source.name).values;
 rows.push(['','QA2'],[],['','','','缺編號品項']);
 const ledger=h.state('每日耗損明細').values;
 ledger.push([dates[2],source.name,'QA1','測試藥一',6,1,'更正','已核對']);
 ledger.push([dates[0],h.other.name,'009','另一組','',0,'歷史移轉','待核對','歷史欄位錯誤']);
 const fp=h.day(dates[2]).fingerprint;
 h.state('耗損登錄狀態').values.push([dates[2],source.name,'部分完成','甲','更新',fp]);
 const before=copy(h.states),reference=h.stats(),plan=copy(h.plan()),native=h.reads.length,released=h.released();
 h.enable();
 const actual=h.stats();
 assert.deepEqual(actual,reference);
 assert.equal(actual.rows[0].total,14);
 assert.equal(actual.completion[source.name][2].partial,true);
 assert.equal(actual.completion[source.name][2].pendingCount,2);
 assert.equal(actual.rows[3].code,'009');
 assert.match(actual.rows[3].error,/歷史欄位錯誤/);
 assert.deepEqual(copy(h.plan()),plan);
 assert.ok(plan.values.every(row=>row.length===13+dates.length));
 assert.deepEqual(plan.values[3].slice(13),dates.map(()=>'待核對'));
 assert.equal(h.reads.length,native);
 const [period,planning]=h.calls.filter(c=>c.ranges);
 assert.equal(period.ranges.length,4);
 assert.deepEqual(planning.ranges.sort(),["'廠商設定'!A:E","'每日耗損明細'!A:K"].sort());
 assert.ok(h.calls.some(c=>c.dataFilters?.length===2&&c.dateTimeRenderOption==='SERIAL_NUMBER'));
 assert.ok(h.calls.some(c=>c.valueRenderOption==='FORMATTED_VALUE'&&c.dataFilters?.[0].gridRange.sheetId===source.gid));
 assert.equal(h.released(),released+2);
 assert.equal(h.batches.length,0);
 assert.deepEqual(h.states,before);
});

test('period batches check revisions outside the requested range and every enabled header',()=>{
 const h=periodBatchHarness(),ledger=h.state('每日耗損明細').values;
 h.enable();
 ledger.push(copy(ledger[1]));
 assert.throws(()=>h.stats({start:dates[2],end:dates[2]}),/版本重複或倒退/);
 assert.throws(()=>h.plan(dates[2]),/版本重複或倒退/);
 ledger.pop();
 h.other.values[0][4]='異常';
 assert.throws(h.plan,/欄位格式/);
 assert.ok(h.calls.length);
 assert.equal(h.released(),3);
 assert.equal(h.batches.length,0);
});

test('native period fallback retains date identities and never substitutes an empty ledger',()=>{
 const h=periodBatchHarness();
 h.state(source.name).values[3][1]=new Date('2026-10-31T16:00:00Z');
 const baseline=h.stats(),plan=copy(h.plan()),native=h.reads.length;
 h.enable();
 assert.deepEqual(h.stats(),baseline);
 assert.deepEqual(copy(h.plan()),plan);
 assert.ok(h.calls.some(c=>c.dateTimeRenderOption==='SERIAL_NUMBER'));
 assert.equal(h.reads.length,native+2);
 h.ctx.Sheets.Spreadsheets.Values.batchGet=()=>{throw Error('unavailable');};
 assert.deepEqual(h.stats(),baseline);
 assert.equal(h.released(),5);
 assert.equal(h.batches.length,0);
});

test('period bulk reads reject a missing supplier and invalidate completion after a new revision',()=>{
 const h=periodBatchHarness(),values=h.state('每日耗損明細').values;
 const fingerprint=h.day(dates[2]).fingerprint;
 h.state('耗損登錄狀態').values.push([dates[2],source.name,'已完成','甲','更新',fingerprint]);
 h.enable();
 assert.equal(h.stats().completion[source.name][2].complete,true);
 values.push([dates[2],source.name,'QA1','測試藥一',4,1,'更正','已核對']);
 const changed=h.stats();
 assert.equal(changed.rows[0].total,12);
 assert.equal(changed.completion[source.name][2].status,'待重新確認');
 const api=h.ctx.Sheets.Spreadsheets.Values,original=api.batchGetByDataFilter;
 api.batchGetByDataFilter=(...args)=>{
  const result=original(...args);
  result.valueRanges.pop();
  return result;
 };
 assert.throws(h.stats,/未完整讀取/);
 assert.throws(h.plan,/未完整讀取/);
 assert.equal(h.released(),5);
 assert.equal(h.batches.length,0);
});

test('a planning display row that moved between reads cannot pick up another item’s totals',()=>{
 const h=periodBatchHarness(),reference=copy(h.plan());
 h.enable();
 const api=h.ctx.Sheets.Spreadsheets.Values,original=api.batchGetByDataFilter;
 api.batchGetByDataFilter=(opts,id)=>{
  const result=original(opts,id);
  if(opts.valueRenderOption==='FORMATTED_VALUE'){
   const rows=result.valueRanges[0].valueRange.values;
   [rows[2],rows[3]]=[rows[3],rows[2]];
  }
  return result;
 };
 assert.deepEqual(copy(h.plan()),reference);
 assert.ok(h.calls.some(c=>c.valueRenderOption==='FORMATTED_VALUE'));
 assert.equal(h.reads.length,2);
 assert.equal(h.released(),2);
 assert.equal(h.batches.length,0);
});

test('period and planning read inventory in one batch across suppliers and preserve row and completion identity',()=>{
 const h=harness(false);
 const second={name:"另一'複方",brand:"另一'",category:'複方',gid:409};
 const secondState=copy(h.state(source.name));
 secondState.id=second.gid;
 secondState.name=second.name;
 secondState.values[2][1]='009';
 secondState.values[2][3]='第二組';
 h.states.push(secondState);
 h.ctx.erpOrderSources_=(ss,checkHeaders)=>{
  assert.equal(ss,h.book);
  assert.equal(checkHeaders,false);
  return [source,second];
 };
 const period=h.read();
 assert.equal(h.reads.length,1);
 assert.equal(h.reads[0].ranges.length,8);
 assert.match(h.reads[0].fields,/formulaValue/);
 assert.equal(period.rows.length,4);
 assert.equal(period.rows[0].total,10);
 assert.equal(period.rows[2].code,'009');
 assert.equal(period.rows[2].sheet,second.name);
 const snap=h.ctx.lossLedgerSnapshot_(h.book,source,dates,h.ctx.lossLedgerRead_(h.book));
 assert.equal(period.completion[source.name][0].fingerprint,snap.fingerprints[dates[0]]);
 vm.runInContext(fs.readFileSync('gas/cloud/Direct.gs','utf8'),h.ctx);
 const plan=()=>h.ctx.lossLedgerPlanning_({sheet:source.name,start:dates[0],end:dates[2]});
 assert.deepEqual([...plan().values[2].slice(13)],[3,5,2]);
 assert.equal(h.reads.length,2);
 assert.deepEqual(h.reads[1].ranges.slice(4),['B1','D1','E1','F1:G2'].map(range=>"'另一''複方'!"+range));
 secondState.values[0][1]='變更';
 assert.throws(plan,/欄位格式/);
 assert.throws(()=>h.read(),/欄位格式/);
 assert.equal(h.released(),4);
 assert.equal(h.batches.length,0);
});
test('batched period rows keep raw dates and reject missing or oversized supplier data',()=>{
 const h=harness(false),state=h.state(source.name);
 state.values[3][1]=new Date('2026-10-31T16:00:00Z');
 assert.equal(h.read().rows[1].code,String(state.values[3][1]));
 state.values[10000]=['beyond limit'];
 assert.throws(()=>h.read(),/來源範圍異常/);
 h.ctx.Sheets.Spreadsheets.get=()=>({sheets:[]});
 assert.throws(()=>h.read(),/未完整讀取/);
 assert.equal(h.released(),3);
 assert.equal(h.batches.length,0);
});
test('daily catalog batches the required cells, validates formulas, and returns same-date completion',()=>{
 const h=harness(false),state=h.state(source.name);
 let bounds=0;
 h.ctx.Sheets.Spreadsheets.Values={batchGet(id,{ranges,valueRenderOption}){
  bounds++;
  assert.deepEqual([...ranges],["'驗收單方'!B:G"]);
  assert.equal(valueRenderOption,'UNFORMATTED_VALUE');
  return {valueRanges:[{values:state.values.map(row=>row.slice(1,7))}]};
 }};
 vm.runInContext(fs.readFileSync('gas/cloud/Direct.gs','utf8'),h.ctx);
 state.formulas[2]=[];state.formulas[2][16]='=999';
 state.values[2][4]=120.5;state.values[3][4]=0;
 const day=h.ctx.erpDailyLossGrid_({date:dates[2]});
 const {id,ranges,fields}=h.reads[0];
 assert.equal(id,vm.runInContext('LOSS3.inventory',h.ctx));
 assert.deepEqual(ranges,['B1:B4','D1:D4','E1:E4','F1:G4'].map(range=>"'驗收單方'!"+range));
 assert.equal(day.sheets[source.name][2][4],'120.5');
 assert.equal(day.sheets[source.name][3][4],'0');
 assert.match(fields,/effectiveFormat/);
 assert.match(fields,/formulaValue/);
 assert.equal([...fields].filter(c=>c==='(').length,[...fields].filter(c=>c===')').length);
 assert.equal(day.loss[0].posted,2);assert.equal(day.loss[0].stock,50);
 assert.equal(day.completion[source.name].fingerprint,h.day(dates[2]).fingerprint);
 assert.equal(h.ctx.erpDailyLossGrid_({date:dates[1]}).loss[0].posted,5);
 state.formulas[2][5]='=TODAY()';
 assert.match(h.ctx.erpDailyLossGrid_({date:dates[2]}).loss[0].error,/庫存或更新日期/);
 state.values[2][1]='';
 const r=h.ctx.erpDailyLossGrid_({date:dates[2]}).loss[0];assert.equal(r.posted,null);assert.match(r.error,/編號/);
 assert.equal(bounds,4);assert.equal(h.reads.length,4);assert.equal(h.batches.length,0);
 h.ctx.Sheets.Spreadsheets.Values.batchGet=()=>({valueRanges:[]});
 assert.throws(()=>h.ctx.erpDailyLossGrid_({date:dates[2]}),/未完整讀取/);
});
 test('planning projection uses ledger only and preserves source while enforcing range bounds',()=>{
 const h=harness(false),s=h.state(source.name);s.values[2][16]=999;vm.runInContext(fs.readFileSync('gas/cloud/Direct.gs','utf8').replaceAll('\r\n','\n'),h.ctx);const r=h.ctx.lossLedgerPlanning_({sheet:source.name,start:dates[0],end:dates[2]});assert.deepEqual(Array.from(r.values[2].slice(13)),[3,5,2]);assert.equal(s.values[2][16],999);assert.equal(h.batches.length,0);assert.throws(()=>h.ctx.lossLedgerPlanning_({sheet:source.name,start:dates[0],end:'2026-11-04'}),/63/);
 });

test('partial completion preserves eight unresolved rows and all stock/history, retries once, and invalidates on repair',()=>{
 const h=harness(false), s=h.state(source.name);
 for(let i=0;i<8;i++){const r=Array(17).fill('');r[3]='待核對'+i;r[6]=i;s.values.push(r);}
 const inventory=copy(s.values),ledger=copy(h.state('每日耗損明細').values);
 const day=h.day(dates[2]);assert.equal(day.pendingCount,8);assert.equal(day.eligibleCount,2);assert.equal(day.error,'');
 assert.throws(()=>h.complete(dates[2]),/仍有 8 筆/);assert.equal(h.batches.length,0);
 const input={...day,actor:'隔離測試員',confirmBlankZero:true,confirmPartial:true};
 const result=h.ctx.periodComplete_(input);assert.equal(result.complete,false);assert.equal(result.partial,true);assert.equal(result.eligibleComplete,true);
 assert.equal(h.day(dates[2]).status,'部分完成');assert.equal(h.day(dates[2]).pendingItems.length,8);
 h.ctx.periodComplete_(input);assert.equal(h.batches.length,1);
 const period=h.read({days:1,includeToday:true});assert.equal(period.rows[0].complete,true);assert.equal(period.rows[0].total,2);assert.equal(period.rows[2].complete,false);assert.equal(period.rows[2].total,null);assert.equal(period.completion[source.name][0].complete,false);
 assert.deepEqual(s.values,inventory);assert.deepEqual(h.state('每日耗損明細').values,ledger);
 s.values[4][1]='REPAIRED';assert.equal(h.day(dates[2]).eligibleComplete,false);assert.equal(h.day(dates[2]).pendingCount,7);
 assert.throws(()=>h.ctx.periodComplete_(input),/資料已變更/);
});
test('partial completion cannot bypass valid-code ledger errors or complete zero eligible items',()=>{
 const h=harness(false);h.state(source.name).values.push(['','','','待核對']);
 h.state('每日耗損明細').values[3][7]='待核對';h.state('每日耗損明細').values[3][8]='歷史數量衝突';
 assert.match(h.day(dates[2]).error,/歷史數量衝突/);assert.throws(()=>h.ctx.periodComplete_({...h.day(dates[2]),actor:'測試',confirmPartial:true,confirmBlankZero:true}),/待核對/);
 h.state(source.name).values[2][1]='';h.state(source.name).values[3][1]='';assert.match(h.day(dates[2]).error,/沒有可完成/);assert.equal(h.batches.length,0);
});

test('fixed dates query only selected days and never change stocks or shared defaults',()=>{
 const h=harness();const before=copy(h.state(source.name).values);const settings=copy(h.state('訂貨統計設定').values);
 const result=h.read({start:dates[1],end:dates[1]});assert.equal(result.period.days,1);assert.equal(result.rows[0].total,5);assert.equal(result.period.range,true);
 assert.deepEqual(h.state(source.name).values,before);assert.deepEqual(h.state('訂貨統計設定').values,settings);assert.equal(h.batches.length,0);
 assert.throws(()=>h.ctx.periodSaveSettings_({start:dates[1],end:dates[1]}),/共用預設/);
});

function parallelLoss(){
 const h=refreshHarness(),ctx=h.ctx,book=vm.runInContext('LOSS3.inventory',ctx),requests=[];
 const table=h.state('廠商設定');
 const fallback=()=>{throw Error('separate reads required');};
 ctx.erpOrderSources_=fallback;
 ctx.UrlFetchApp.fetchAll=options=>{
  requests.push(options);
  return options.map(option=>{
   assert.equal(option.followRedirects,false);
   const url=new URL(option.url);
   assert.equal(url.origin,'https://sheets.googleapis.com');
   let data;
   if(option.method==='post'){
    const ranges=JSON.parse(option.payload).dataFilters.map(f=>f.a1Range);
    assert.ok(ranges.includes("'驗收單方'!B:G"));
    assert.ok(ranges.includes("'新''複方'!B1:G2"));
    data=ctx.Sheets.Spreadsheets.get(book,{ranges,fields:url.searchParams.get('fields')});
   }else{
    const args={ranges:url.searchParams.getAll('ranges'),valueRenderOption:url.searchParams.get('valueRenderOption'),dateTimeRenderOption:url.searchParams.get('dateTimeRenderOption')};
    assert.equal(args.valueRenderOption,'UNFORMATTED_VALUE');
    assert.equal(args.dateTimeRenderOption,'FORMATTED_STRING');
    data=ctx.Sheets.Spreadsheets.Values.batchGet(book,args);
   }
   data.spreadsheetId=book;
   h.change?.(data);
   return {getResponseCode:()=>200,getContentText:()=>JSON.stringify(data)};
  });
 };
 return Object.assign(h,{requests,table});
}
test('fresh daily preview and commit batch registry, all headers, inventory and journals, never cached quantities',()=>{
 const h=parallelLoss(),d=dailyChange(),normal=fastLoss().ctx.lossV3Preview(copy(d));
 const preview=h.ctx.lossV3Preview(d);assert.deepEqual(copy(preview),copy(normal));
 const done=h.ctx.lossV3Commit(d,preview.token,true);assert.equal(done.readback.lines[0].stock,48);
 assert.equal(h.batches.length,1);assert.equal(h.requests.length,2);assert.ok(h.requests.every(group=>group.length===2));
 // This fixture omits spreadsheetId, so both fresh stored reads must fall
 // back to the calculated pair. The final raw read verifies the write.
 assert.deepEqual(h.rawReads.map(r=>r.fields.includes('pivotTable')),[true,true,false]);
 assert.throws(()=>h.ctx.lossV3Commit(d,preview.token,true),/資料已變動/);
 assert.equal(h.batches.length,1);assert.equal(h.requests.length,3);
});
test('parallel reads retain formula, stock, revision, identity, source and completion guards',()=>{
 for(const failure of ['id','header','disabled','unselected','missing','moved','formula','stock','renamed','malformed','date']){
  const h=parallelLoss(),d=dailyChange(),p=h.ctx.lossV3Preview(d);
  if(failure==='id')h.change=x=>x.spreadsheetId='other';
  if(failure==='header')h.table.values[0][0]='changed';
  if(failure==='disabled')h.table.values[2][0]=false;
  if(failure==='unselected')h.other.values[0][1]='changed';
  if(failure==='missing')h.change=x=>x.valueRanges?.pop();
  if(failure==='moved')h.table.values[2][3]=501;
  if(failure==='formula')h.state(source.name).formulas={2:{6:'=50'}};
  if(failure==='stock')h.state(source.name).values[2][6]++;
  if(failure==='renamed')h.state(source.name).values[3][3]='changed';
  if(failure==='malformed')h.change=x=>{if(x.valueRanges)x.valueRanges[0].range='wrong!A1:N22';};
  if(failure==='date')h.state('每日耗損明細').values[1][0]=new Date();
  assert.throws(()=>h.ctx.lossV3Commit(d,p.token,true),/separate reads required|變動|公式|欄位|無效|表頭|不完整/,failure);
  assert.equal(h.batches.length,0,failure);
 }
});

function storedLoss(){
 const h=parallelLoss(),ctx=h.ctx,raw=ctx.UrlFetchApp.fetch,book=vm.runInContext('LOSS3.inventory',ctx);
 ctx.UrlFetchApp.fetch=(url,options)=>{
  const response=raw(url,options),data=JSON.parse(response.getContentText());
  data.spreadsheetId=book;
  if(new URL(url).searchParams.get('fields').includes('pivotTable')){
   for(const sh of data.sheets)sh.properties.sheetType='GRID';
   h.alter?.(data);
  }
  return {getResponseCode:()=>200,getContentText:()=>JSON.stringify(data)};
 };
 return h;
}

test('plain daily rows read current typed data once per preview or commit and still verify a separate receipt',()=>{
 const h=storedLoss(),d=dailyChange(),expected=fastLoss().ctx.lossV3Preview(copy(d));
 const p=h.ctx.lossV3Preview(copy(d));
 assert.deepEqual(copy(p),copy(expected));
 assert.equal(h.rawReads.length,1);assert.equal(h.requests.length,0);
 const request=h.rawReads[0];
 assert.doesNotMatch(request.fields,/effectiveValue|formattedValue/);
 assert.ok(request.ranges.includes("'驗收單方'!A:G"));
 assert.ok(request.ranges.includes("'新''複方'!A1:G2"));
 assert.ok(request.ranges.includes("'廠商設定'!A:E"));
 const posted=h.ctx.lossV3Commit(copy(d),p.token,true);
 assert.equal(posted.readback.lines[0].stock,48);
 assert.equal(h.batches.length,1);assert.equal(h.rawReads.length,3);
 assert.equal(h.requests.length,0);
 const original=copy(h.state(source.name).values);
 const correction={...copy(d),lines:[{...d.lines[0],total:2}]};
 const second=h.ctx.lossV3Preview(correction);
 assert.equal(second.lines[0].delta,-2);assert.equal(second.lines[0].stockAfter,50);
 assert.equal(h.rawReads.length,4);assert.equal(h.requests.length,0);
 assert.deepEqual(h.state(source.name).values,original);
 assert.throws(()=>h.ctx.lossV3Commit(copy(d),p.token,true),/資料已變動/);
 assert.equal(h.batches.length,1);
});
test('plain daily rows fall back for moved ranges, nonliteral cells, spill anchors, and extended ledgers',()=>{
 for(const change of ['book','tab','range','formula','date','pivotTable','dataSourceTable','dataSourceFormula','size','type','error','partial']){
  const h=storedLoss(),draft=dailyChange();
  h.alter=data=>{
   const sh=data.sheets.find(s=>s.properties.title===source.name),grid=sh.data[0];
   const first=grid.rowData[2].values[0],stock=grid.rowData[2].values[6];
   if(change==='book')data.spreadsheetId='wrong';
   if(change==='tab')sh.properties.sheetId=532;
   if(change==='range')grid.startColumn=1;
   if(change==='formula')first.userEnteredValue={formulaValue:'=SEQUENCE(1,7)'};
   if(change==='date')stock.userEnteredFormat={numberFormat:{type:'DATE'}};
   if(change==='size')data.sheets.find(s=>s.properties.title==='每日耗損明細').properties.gridProperties.columnCount=15;
   if(change==='type')sh.properties.sheetType='DATA_SOURCE';
   if(change==='error')stock.userEnteredValue={errorValue:{type:'REF'}};
   if(change==='partial')data.sheets.pop();
   if(['pivotTable','dataSourceTable','dataSourceFormula'].includes(change))first[change]={};
  };
  const p=h.ctx.lossV3Preview(draft);
  assert.equal(p.lines[0].stock,50);
  assert.equal(h.requests.length,1,change);
  assert.equal(h.batches.length,0);
 }
});
test('plain daily rows never reuse a previous preview after stock, formula, source or ledger changes',()=>{
 for(const failure of ['stock','formula','title','name','status','disabled','entry','revision']){
  const h=storedLoss(),d=dailyChange(),p=h.ctx.lossV3Preview(copy(d)),v=h.state(source.name);
  if(failure==='stock')v.values[2][6]=40;
  if(failure==='formula')v.formulas={2:{6:'=50'}};
  if(failure==='title')h.other.values[0][1]='broken';
  if(failure==='name')v.values[2][3]='更名';
  if(failure==='status')h.state('耗損登錄狀態').values[0][1]='broken';
  if(failure==='disabled')h.table.values[2][0]=false;
  if(failure==='entry')h.state('每日耗損明細').values[0][1]='broken';
  if(failure==='revision')h.state('每日耗損明細').values.push([d.date,source.name,'QA1','測試藥一',9,10,'耗損入帳','已核對','','測試員','2026-11-03T02:00:00Z']);
  assert.throws(()=>h.ctx.lossV3Commit(copy(d),p.token,true),undefined,failure);
  assert.equal(h.batches.length,0,failure);
 }
});
