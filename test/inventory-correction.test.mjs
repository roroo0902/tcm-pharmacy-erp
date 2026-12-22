import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const read=name=>readFileSync(new URL('../gas/cloud/'+name+'.gs',import.meta.url),'utf8');
const source=['Direct','Overview','order-catalog'].map(read).join('\n');
const cell=v=>v==null||v===''?{}:{formattedValue:String(v),userEnteredValue:typeof v==='number'?{numberValue:v}:{stringValue:v}};
const plain=v=>JSON.parse(JSON.stringify(v));
function setup({stock='',code='B037',other='X1',name='演練複方',allowed=true,lock=true,gid=58,active=true}={}){
 const rows=[['編號','','藥品名稱','價格','',''],['','','','','','未拆封'],[code,'','演練甲',101,'',stock],[other,'','演練乙',201,'',4]].map(r=>({values:r.map(cell)}));
 const sent=[],merges=[];
 let locked=false,reads=0;
 const ctx={ERP:{inventory:'demo'},Session:{getActiveUser:()=>({getEmail:()=>allowed?'tester@example.org':'other@example.org'})},
 PropertiesService:{getScriptProperties:()=>({getProperty:()=> 'tester@example.org'})},loss3Actor_(){},
 LockService:{getScriptLock:()=>({tryLock:()=>locked=lock,releaseLock(){locked=false}})},
 Sheets:{Spreadsheets:{
  Values:{get:()=>({values:[['啟用','廠商','類別','工作表ID','顯示順序'],[active,'演練','複方',58,1]]})},
  get(id,opt){
    assert(locked);assert.equal(id,'demo');assert.deepEqual(plain(opt.ranges),["'演練複方'!B1:G"]);
    reads++;
    return {sheets:[{properties:{sheetId:gid,title:name},merges,data:[{startColumn:1,rowData:plain(rows)}]}]};
  },
  batchUpdate({requests},id){
   assert(locked);assert.equal(id,'demo');sent.push(plain(requests));
   for(const request of requests){
    const {start,rows:r,fields}=request.updateCells;
    assert.equal(start.sheetId,58);assert.equal(start.rowIndex,2);assert.equal(fields,'userEnteredValue');
    assert.equal(r.length,1);assert.equal(r[0].values.length,1);
    const v=r[0].values[0].userEnteredValue;
    rows[start.rowIndex].values[start.columnIndex-1]=cell(v.numberValue??v.stringValue);
   }
  }
 }}};
 vm.runInNewContext(source,ctx);
 const save=(changes,overrides={})=>ctx.erpDirect('saveInventoryCheck',{name:'演練複方',gid:58,row:3,drug:'演練甲',code,stockRaw:String(stock),changes,...overrides});
 return {save,ctx,sent,rows,merges,get locked(){return locked},get reads(){return reads}};
}

for(const [key,before,after] of [['missing','',0],['negative',-4,5],['format','二瓶',2]]){
 test(key+' writes exactly one numeric G and returns its independently read value',()=>{
  const f=setup({stock:before});
  const result=f.save([{key,value:after}]);
  assert.deepEqual(f.sent,[[{updateCells:{start:{sheetId:58,rowIndex:2,columnIndex:6},rows:[{values:[{userEnteredValue:{numberValue:after}}]}],fields:'userEnteredValue'}}]]);
  assert.equal(result.row,3);assert.equal(result.stockRaw,String(after));assert.equal(result.code,'B037');
  assert.equal(f.reads,2);assert.equal(f.locked,false);
 });
}
for(const [key,code] of [['code',''],['duplicate','X1']]){
 test(key+' preserves literal leading zeroes in B and leaves stock alone',()=>{
  const f=setup({stock:4,code});
  const result=f.save([{key,value:'0012'}]);
  assert.equal(result.code,'0012');assert.equal(result.stockRaw,'4');
  const request=f.sent[0][0].updateCells;
  assert.equal(request.start.columnIndex,1);assert.deepEqual(request.rows[0].values[0].userEnteredValue,{stringValue:'0012'});
  assert.equal(f.sent[0].length,1);assert.equal(f.rows[3].values[0].formattedValue,'X1');
 });
}
test('a replayed blank-to-zero inventory correction is rejected before a second Sheets write',()=>{
 const f=setup(),change=[{key:'missing',value:0}];
 assert.equal(f.save(change).stockRaw,'0');
 assert.throws(()=>f.save(change),/更新|變動/);
 assert.equal(f.sent.length,1);
 assert.equal(f.sent[0].length,1);
 assert.equal(f.locked,false);
});
test('two real issues use a single batch, with validation of both before writing',()=>{
 const f=setup({code:''});
 const changes=[{key:'missing',value:0},{key:'code',value:'x1'}];
 assert.throws(()=>f.save(changes),/使用|重複/);assert.equal(f.sent.length,0);
 changes[1].value='A-01';const r=f.save(changes);
 assert.equal(r.code,'A-01');assert.equal(r.stockRaw,'0');assert.equal(f.sent.length,1);assert.equal(f.sent[0].length,2);
 assert.throws(()=>f.save(changes),/更新|變動/);assert.equal(f.sent.length,1);
});
test('ordinary stock, invalid input, stale identity, formulas, merged cells, disabled sheets and authorization fail closed',()=>{
 const ok=[{key:'missing',value:1}];
 for(const options of [{stock:2},{stock:'0'},{allowed:false},{lock:false},{active:false},{gid:987},{name:'另一張'}]){
  const f=setup(options);assert.throws(()=>f.save(ok));assert.equal(f.sent.length,0);assert.equal(f.locked,false);
 }
 for(const change of [[],[{key:'negative',value:1}],[...ok,...ok],...['',null,0.4,-1,'二',false,1e12].map(value=>[{key:'missing',value}]),[{key:'K',value:4}]]){
  const f=setup();assert.throws(()=>f.save(change));assert.equal(f.sent.length,0);assert.equal(f.locked,false);
 }
 for(const value of ['=B4','-3','X1','ｘ１',' ','A|B','\n=0','+2']){
  const f=setup({stock:2,code:''});assert.throws(()=>f.save([{key:'code',value}]));assert.equal(f.sent.length,0);
 }
 for(const altered of [{gid:12},{row:2},{row:3.2},{row:4},{drug:'演練乙'},{code:'B039'},{stockRaw:'2'}]){
  const f=setup();assert.throws(()=>f.save(ok,altered));assert.equal(f.sent.length,0);
 }
 for(const change of [f=>f.rows[2].values[5]= {userEnteredValue:{formulaValue:'=IF(FALSE,1,"")'}},
  f=>f.rows[0].values[0]=cell('舊品號'),f=>f.merges.push({startRowIndex:2,endRowIndex:3,startColumnIndex:5,endColumnIndex:7})]){
   const f=setup();change(f);assert.throws(()=>f.save(ok));assert.equal(f.sent.length,0);
 }
});
test('unconfirmed Sheets result never triggers a second submission or a false success',()=>{
 const f=setup();let submissions=0;
 f.ctx.Sheets.Spreadsheets.batchUpdate=()=>{submissions++};
 assert.throws(()=>f.save([{key:'missing',value:2}]),/確認|核對/);assert.equal(submissions,1);assert.equal(f.locked,false);
});
