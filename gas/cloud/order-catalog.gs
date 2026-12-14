// Read only: identify standard supplier sheets; optional registry pins IDs across renames.
function erpOrderSources_(ss,readHeaders=true){
 // Validate all enabled suppliers in a single fresh read. Never reuse a preview at commit.
 const batchHeaders=readHeaders&&typeof erpInventoryRangesById_==='function'&&
  typeof Sheets!=='undefined'&&typeof Sheets.Spreadsheets?.Values?.batchGetByDataFilter==='function'&&
  (ss===undefined||ss.getId?.()===ERP.inventory);
 if((!readHeaders||batchHeaders)&&typeof erpInventoryRegistry_==='function'){
  const config=erpInventoryRegistry_(true);
  if(config){
   if(batchHeaders){
    if(!config.sources.length)return [];
    const headers=erpInventoryRangesById_(config.sources.map(s=>({sheetId:s.gid,startRowIndex:0,endRowIndex:2,startColumnIndex:0,endColumnIndex:7})));
    return config.sources.map((source,i)=>{
     const {name,values}=headers[i];
     if(!/^.+(?:單方|複方|OTC)$/.test(name))throw Error('廠商名稱或分類無效');
     erpSupplierHeaders_(name,values);
     return {...source,name};
    });
   }
   // Period and daily reads validate the headers in their own grid batch.
   const metadata=Sheets.Spreadsheets.get(ERP.inventory,{fields:'sheets(properties(sheetId,title))'});
   const titles=new Map(metadata.sheets.map(({properties:p})=>[p.sheetId,p.title]));
   return config.sources.map(source=>{
    const name=titles.get(source.gid);
    if(!name)throw Error('廠商設定的工作表ID不存在');
    if(!/^.+(?:單方|複方|OTC)$/.test(name))throw Error('廠商名稱或分類無效');
    return {...source,name};
   });
  }
 }
 if(ss===undefined)ss=SpreadsheetApp.openById(ERP.inventory);
 const config=ss.getSheetByName('廠商設定'),tabs=ss.getSheets();let candidates;
 if(config){
  const v=config.getDataRange().getValues();if(v.length>1000||v[0].slice(0,5).join('|')!=='啟用|廠商|類別|工作表ID|顯示順序')throw Error('廠商設定欄位應為：啟用、廠商、類別、工作表ID、顯示順序');
  candidates=v.slice(1).filter(r=>r[0]===true||['是','啟用'].includes(String(r[0]).trim())).map(r=>{const sh=tabs.find(s=>s.getSheetId()===Number(r[3]));if(!sh)throw Error('廠商設定的工作表ID不存在');return {sh,brand:String(r[1]).trim(),category:String(r[2]).trim(),order:Number(r[4])||0};}).sort((a,b)=>a.order-b.order);
 }else candidates=tabs.flatMap(sh=>{const m=sh.getName().match(/^(.+?)(單方|複方|OTC)$/);return m&&!/備份|測試|副本|封存/.test(m[1])?[{sh,brand:m[1],category:m[2]}]:[];});
 const seen=new Set();return candidates.map(({sh,brand,category})=>{const name=sh.getName();if(!brand||!['單方','複方','OTC'].includes(category)||!/^.+(?:單方|複方|OTC)$/.test(name))throw Error('廠商名稱或分類無效');if(readHeaders)erpSupplierHeaders_(name,sh.getRange(1,1,2,7).getDisplayValues());const key=brand+'|'+category;if(seen.has(key))throw Error('廠商與類別設定重複');seen.add(key);return {name,brand,category,gid:sh.getSheetId()};});
}
function erpSupplierHeaders_(name,rows){
 if(rows[0]?.[1]!=='編號'||rows[0]?.[3]!=='藥品名稱'||rows[0]?.[4]!=='價格'||rows[1]?.[6]!=='未拆封')throw Error(name+' 欄位格式不符，請依標準庫存表建立');
}
function erpCatalogColumns_(includeVendorCodes){
 return [[1,2],[3,7],[10,includeVendorCodes?13:12]];
}
function erpVendorHeaders_(){
 return ['廠商品號（補登）','建檔廠商品號'];
}
function erpSupplierInventoryCatalog_(includeVendorCodes=false,readById=null,liveRegistry=null){
 // Standalone deployments without the overview module still discover suppliers by tab name.
 const config=liveRegistry||(typeof erpInventoryRegistry_==='function'?erpInventoryRegistry_(true):null);
 const sources=config?config.sources:erpOrderSources_(SpreadsheetApp.openById(ERP.inventory),false);
 const sheets={},vendorEditColumns={};
 if(!sources.length)return {sources,sheets};
 const title=name=>"'"+name.replace(/'/g,"''")+"'!";
 const vendorHeaders=erpVendorHeaders_();
 let headers=[];
 if(includeVendorCodes){
  headers=config?(readById||erpInventoryRangesById_)(sources.map(({gid})=>({sheetId:gid,startRowIndex:0,endRowIndex:1})))
   :erpBatchInventoryRanges_(sources.map(({name})=>title(name)+'1:1'));
 }
 const ranges=[];
 const plans=sources.map((source,i)=>{
  const start=ranges.length,columns=erpCatalogColumns_(includeVendorCodes);
  const vendorColumns=[];
  if(includeVendorCodes){
   for(const header of vendorHeaders){
    const position=(headers[i].values?.[0]||[]).indexOf(header);
    if(position<0)continue;
    vendorColumns.push({header,position});
    columns.push([position,position+1]);
   }
  }
  for(const [first,last] of columns){
   ranges.push(config?{sheetId:source.gid,startColumnIndex:first,endColumnIndex:last}
    :title(source.name)+erpCatalogColumn_(first+1)+':'+erpCatalogColumn_(last));
  }
  return {source,start,vendorColumns,headerName:headers[i]?.name};
 });
 const values=config?(readById||erpInventoryRangesById_)(ranges):erpBatchInventoryRanges_(ranges);
 for(const {source,start,vendorColumns,headerName} of plans){
  if(config)source.name=values[start].name;
  const name=source.name;
  if(headerName&&headerName!==name)throw Error('工作表名稱已變更，請重新讀取');
  if(!/^.+(?:單方|複方|OTC)$/.test(name))throw Error('廠商名稱或分類無效');
  const [codes,details,shortages]=values.slice(start,start+3).map(range=>range.values||[]);
  const vendors=vendorColumns.map(({header,position},i)=>{
   const col=values[start+3+i].values||[];
   if(col[0]?.[0]!==header)throw Error(name+' 廠商品號欄位已變更，請重新讀取');
   if(header===vendorHeaders[0])vendorEditColumns[name]=erpCatalogColumn_(position+1);
   return col;
  });
  // Retain the real row numbers, but pack far-right vendor codes directly after M.
  const rows=Array.from({length:Math.max(codes.length,details.length,shortages.length)},(_,i)=>{
   const [drug='',price='',updated='',stock='']=details[i]||[];
   const [flag='',rate='',arrival='']=shortages[i]||[];
   const row=['',codes[i]?.[0]??'','',drug,price,updated,stock,'','','',flag,rate];
   if(includeVendorCodes)row.push(arrival,...vendors.map(col=>col[i]?.[0]??''));
   return row;
  });
  erpSupplierHeaders_(name,rows);
  sheets[name]=rows;
 }
 return includeVendorCodes?{sources,sheets,vendorEditColumns}:{sources,sheets};
}
function erpCatalogColumn_(n){
 let letter='';
 while(n>0){n--;letter=String.fromCharCode(65+n%26)+letter;n=Math.floor(n/26);}
 return letter;
}
function erpBatchInventoryRanges_(ranges){
 const result=Sheets.Spreadsheets.Values.batchGet(ERP.inventory,{ranges,valueRenderOption:'FORMATTED_VALUE'});
 if(result.valueRanges?.length!==ranges.length)throw Error('庫存品項來源未完整讀取');
 return result.valueRanges;
}
function erpOrderCatalog_(){
 const sources=erpOrderSources_(),inv=SpreadsheetApp.openById(ERP.inventory),orders=SpreadsheetApp.openById(ERP.orders),sheets={},weekly={};
 for(const source of sources){sheets[source.name]=erpDirectValues_(inv.getSheetByName(source.name));const sh=orders.getSheetByName(source.name),map={};if(sh){const v=sh.getRange(1,1,Math.max(2,sh.getLastRow()),4).getValues();if(v[0][1]!=='編號'||v[0][2]!=='藥品名稱'||String(v[1][3]).replace(/\s/g,'')!=='本周訂貨量')throw Error(source.name+' 訂貨欄位格式不符');for(const r of v.slice(2)){const code=String(r[1]||'').trim();if(!code)continue;if(Object.prototype.hasOwnProperty.call(map,code))throw Error(source.name+' 訂貨編號重複');if(r[3]!==''&&(!Number.isInteger(r[3])||r[3]<0))throw Error(code+' 本周訂量格式不符');map[code]=r[3]===''?null:r[3];}}weekly[source.name]=map;}
 return {sources,sheets,weekly};
}
