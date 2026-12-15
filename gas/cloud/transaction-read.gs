// Transactions on existing rows use a fresh, bounded projection. Structural
// edits and unsupported cell shapes stay on the SpreadsheetApp implementation.
function erpQuickBundle_(books,storedOnly=false){
 const mask=storedOnly==='history'?'userEnteredValue,userEnteredFormat(numberFormat(type,pattern))':
  storedOnly?'userEnteredValue':'userEnteredValue,effectiveValue,effectiveFormat(numberFormat(type))';
 const fields='spreadsheetId,sheets(properties(sheetId,title,gridProperties(rowCount)),data(startRow,startColumn,rowData(values('+mask+'))))';
 const headers={Authorization:'Bearer '+ScriptApp.getOAuthToken()};
 const responses=UrlFetchApp.fetchAll(books.map(({id,ranges})=>({
  url:'https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(id)+':getByDataFilter?fields='+encodeURIComponent(fields),
  method:'post',contentType:'application/json',headers,followRedirects:false,muteHttpExceptions:true,
  payload:JSON.stringify({dataFilters:ranges.map(({name,a1})=>({a1Range:"'"+name.replace(/'/g,"''")+"'!"+a1}))})
 })));
 if(responses.length!==books.length)return;
 const result=[];
 for(const [i,response] of responses.entries()){
  if(response.getResponseCode()!==200)return;
  const {spreadsheetId,sheets}=JSON.parse(response.getContentText()),book=books[i];
  if(spreadsheetId!==book.id||!sheets||sheets.length!==book.ranges.length)return;
  const tabs=new Map();
  for(const {properties:p,data} of sheets){
   const range=book.ranges.find(r=>r.name===p?.title),grid=data?.[0],max=p?.gridProperties?.rowCount;
   if(!range||tabs.has(range.name)||!Number.isSafeInteger(p.sheetId)||!Number.isSafeInteger(max)||
      data?.length!==1||!Array.isArray(grid?.rowData)||(grid.startRow||0)!==(range.row||0)||
      (grid.startColumn||0)!==range.col||grid.rowData.length>10000)return;
   tabs.set(range.name,{id:p.sheetId,max,rows:grid.rowData});
  }
  result.push(tabs);
 }
 return result;
}

function erpQuickTable_(tab,first,width,stock=false,order=false){
 const v=[],f=[];
 for(const [i,{values=[]}] of tab.rows.entries()){
  const row=Array(first).fill(''),formulas=Array(first).fill('');
  for(let col=first;col<width;col++){
   const cell=values[col-first],value=cell?.effectiveValue,entered=cell?.userEnteredValue;
   // D1 in the weekly template is a display date (=TODAY()), never a quantity.
   if(order&&col===3&&i===0){row.push('');formulas.push('');continue;}
   const formula=entered?.formulaValue||'';
   if(value?.errorValue||(formula&&!value)||(!entered&&value))return;
   if(formula&&(i<2||!(stock&&[2,4,5,6].includes(col)||order&&col===3)))return;
   // F is snapped as a serial or the original formula. A date in a stock,
   // price or identifier column requires the legacy typed validation.
   if(value?.numberValue!==undefined&&['DATE','DATE_TIME','TIME'].includes(cell.effectiveFormat?.numberFormat?.type)
      &&!(stock&&(col===2||col===5)))return;
   row.push(value?.stringValue??value?.numberValue??value?.boolValue??'');
   formulas.push(formula);
  }
  v.push(row);f.push(formulas);
 }
 while(v.length&&v[v.length-1].every(x=>x==='')&&f[f.length-1].every(x=>!x)){v.pop();f.pop();}
 return {v,f,id:tab.id,max:tab.max,next:v.length};
}

function erpQuickCapture_(draft,title,sources){
 if(typeof UrlFetchApp==='undefined'||typeof ScriptApp==='undefined'||draft.action==='建檔'||
    draft.shortageLinks?.length||draft.lines.some(l=>l.create||l.manual||!l.code))return;
 const order=title===ERP.orderLog,reverse=draft.action==='沖銷';
 const names=[...new Set(draft.lines.map(l=>l.sheet))];
 const stock={id:ERP.inventory,ranges:names.map(name=>({name,a1:'B:G',col:1}))};
 const log={name:title,a1:'A:B',col:0};
 const books=[stock];
 if(order)books.push({id:ERP.orders,ranges:[log,...names.map(name=>({name,a1:'A:D',col:0}))]});
 else stock.ranges.push(log);
 if(reverse){
  if(!LOSS3.log)return;
  stock.ranges.push({name:LOSS3.log,a1:'D:N',col:3});
 }
 let tables;
 try{tables=erpQuickBundle_(books);}catch(error){return;}
 if(!tables)return;
 const [inventory,orders]=tables,ledger=(orders||inventory).get(title);
 const history=erpQuickTable_(ledger,0,2);
 if(history?.v[0]?.[0]!=='交易編號')return;
 const events=[];
 for(const [id,raw] of history.v.slice(1)){
  if(!id||typeof raw!=='string')return;
  const entry=JSON.parse(raw);
  if(entry?.draft?.id!==id)throw Error('紀錄編號與交易內容不符，請核對工作表');
  events.push(entry);
 }
 const tabs=new Map(),weekly=new Map();
 for(const name of names){
  const tab=erpQuickTable_(inventory.get(name),1,7,true);
  if(!tab||tab.v.length<2)return;
  if(order){
   const active=sources?.find(s=>s.name===name);
   if(!active||active.gid!==tab.id)return;
   const t=erpQuickTable_(orders.get(name),0,4,false,true);
   if(!t||t.v.length<2)return;
   if(draft.action==='訂貨'&&draft.lines.some(l=>l.sheet===name&&!t.v.slice(2).some(row=>String(row[1]||'').trim()===l.code))){
    // Historical weeks beyond D may extend below the active roster. Check
    // the full last row before choosing an append position, even at commit.
    const sheet=SpreadsheetApp.openById(ERP.orders).getSheetByName(name);
    if(!sheet||sheet.getSheetId()!==t.id)return;
    const last=sheet.getLastRow();
    if(last<t.next||last>t.max||last>10000)return;
    while(t.v.length<last)t.v.push(['','','','']);
    t.next=last;
   }
   weekly.set(name,t);
  }
  tabs.set(name,tab);
 }
 let corrections=[];
 if(reverse){
  const loss=erpQuickTable_(inventory.get(LOSS3.log),3,14);
  if(!loss)return;
  corrections=loss.v.slice(1).map(r=>r.slice(3));
 }
 return {tabs,weekly,logId:ledger.id,events,corrections};
}

// Verify each persisted cell against the intended write in a separate Sheets
// request. Do not use a cached preview, batchUpdate replies or calculated values.
function erpQuickCheck_(s,values){
 const order=s.title===ERP.orderLog,cancel=s.draft.action==='取消訂貨';
 const index=s.events.length+1;
 const original=cancel?s.events.findIndex(e=>e.draft.id===s.draft.reverses)+1:index;
 const targets=order?s.weekly.changes:s.plan.lines;
 const ranges=[{name:s.title,a1:'A'+(original+1)+':I'+(index+1),row:original,col:0}];
 for(const name of new Set(targets.map(line=>line.sheet))){
  const rows=targets.filter(l=>l.sheet===name).map(l=>l.row);
  const row=Math.min(...rows),end=Math.max(...rows);
  ranges.push({name,row,col:1,a1:'B'+(row+1)+':'+(order?'D':'G')+(end+1)});
 }
 let tables;
 try{tables=erpQuickBundle_([{id:s.bookId,ranges}],true);}catch(error){return false;}
 if(!tables)return false;
 const tabs=tables[0];
 const fail=()=>{throw Error('入帳後交易或工作表讀回不一致，請核對同一交易，勿另建交易');};
 const read=(name,id,row)=>{
  const tab=tabs.get(name),range=ranges.find(r=>r.name===name);
  if(tab?.id!==id)fail();
  const cells=tab.rows[row-range.row]?.values;
  if(!cells)fail();
  return col=>cells[col-range.col]?.userEnteredValue||{};
 };
 const val=cell=>cell.stringValue??cell.numberValue??cell.boolValue??cell.formulaValue??'';
 const same=(actual,expected)=>JSON.stringify(actual)===JSON.stringify(expected);
 const ledger=read(s.title,s.logId,index);
 if(!values.every((value,col)=>val(ledger(col))===value&&ledger(col).formulaValue===undefined))fail();
 if(cancel){
  const prev=read(s.title,s.logId,original);
  if(prev(0).stringValue!==s.draft.reverses||prev(7).stringValue!=='已取消・未發送')fail();
 }
 for(const l of targets){
  const cell=read(l.sheet,l.sheetId,l.row);
  if(String(val(cell(1))).trim()!==l.code||String(val(cell(order?2:3))).trim()!==l.name)fail();
  if(order){
   if(val(cell(3))!==l.after||cell(3).formulaValue)fail();
   continue;
  }
  const price=s.draft.action==='進貨'&&l.unitPriceCents!==undefined?l.unitPriceCents/100:l.priceAfter;
  if(cell(6).numberValue!==l.after||(price!==undefined&&val(cell(4))!==price)||
     (l.updateDateAfter!==undefined&&!same(cell(5),l.updateDateAfter)))fail();
 }
 return true;
}
