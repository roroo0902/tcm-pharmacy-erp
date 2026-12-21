import {createXlsx} from './xlsx-export.mjs';
import {sortSheetRows} from './sheets-sort.mjs';
import {checkType,checksFor} from './inventory-checks.mjs';
export const inventoryLabels={all:'符合品項',filled:'已填瓶數合計',zero:'零庫存',warning:'待核對'};
function selectedValues(multiple,single){
 return multiple??(single?[single]:[]);
}
export function matchesInventoryScope(row,filters={}){
 const brands=selectedValues(filters.brands,filters.brand);
 const categories=selectedValues(filters.categories,filters.category);
 return (!brands.length||brands.includes(row.brand))&&(!categories.length||categories.includes(row.category));
}
export function filterInventory(rows,filters={}){
 const query=String(filters.q||'').toLowerCase();
 return rows.filter(row=>matchesInventoryScope(row,filters)&&[row.drug,row.code].join(' ').toLowerCase().includes(query));
}
export function selectInventory(rows,f={}){
 const selected=filterInventory(rows,f).filter(r=>{
  if(f.status==='filled')return Number.isFinite(r.bottles);
  if(f.status==='zero')return r.bottles===0;
  if(f.status==='warning')return f.check?checksFor(r).includes(f.check):Boolean(r.warning);
  return true;
 });
 return sortSheetRows(selected,f.sortKey,f.sortDirection,f.sortYear);
}
function checkText(row){
 const keys=checksFor(row);
 return keys.length>1?keys.map(key=>checkType(key).warning).join('；'):row.warning;
}
export function exportInventory(rows,f={},sources=[],now=new Date()){
 const selected=selectInventory(rows,f);if(!selected.length)throw Error('目前沒有符合條件的品項');
 const stamp=now.toLocaleString('sv-SE',{timeZone:'Asia/Taipei'});
 const check=f.status==='warning'&&checkType(f.check);
 const label=check?'待核對・'+check.label:inventoryLabels[f.status]||inventoryLabels.all;
 const brands=selectedValues(f.brands,f.brand),categories=selectedValues(f.categories,f.category);
 const sortLabels={code:'編號',drug:'藥品名稱',brand:'廠牌／類別',price:'單價',bottles:'未拆封瓶數',updated:'原表更新欄',stockout:'缺藥標記',shortage:'缺藥率',warning:'核對事項'};
 const sheets=[{name:'庫存明細',widths:[26,16,14,12,20,18,20,18,18,30,24],rows:[['藥品名稱','編號','廠牌','類別','單價（元／瓶）','未拆封瓶數','原表更新欄','缺藥標記','缺藥率','核對事項','單價核對'],...selected.map(r=>[r.drug,r.code,r.brand,r.category,Number.isFinite(r.unitPriceCents)?r.unitPriceCents/100:r.priceRaw||'',Number.isFinite(r.bottles)?r.bottles:r.stockRaw||'',r.updated,r.stockout,r.shortage,checkText(r),r.priceWarning||''])]},
 {name:'匯出條件',filter:false,widths:[26,90],rows:[['項目','內容'],['匯出時間（台北）',stamp],['明細分類',label],['搜尋藥名或編號',f.q||'不限'],['廠牌',brands.join('、')||'全部廠牌'],['類別',categories.join('、')||'全部類別'],['排序',(sortLabels[f.sortKey]||'編號')+'／'+(f.sortDirection==='desc'?'降冪':'升冪')],['匯出品項數',selected.length],['說明','匯出目前條件下全部品項，包含其他頁；僅讀取，不修改庫存或紀錄。'],['原表更新欄','保留原表文字，只有月／日不補年份；同步時間不代表盤點時間。'],...sources.map(s=>['來源同步：'+s.name,new Date(s.time).toLocaleString('sv-SE',{timeZone:'Asia/Taipei'})])]}];
 const filenameParts=['庫存總覽',label];
 if(brands.length>1)filenameParts.push(brands.length+'家廠商');
 if(categories.length>1)filenameParts.push(categories.length+'種類別');
 filenameParts.push(stamp.replace(/[-: ]/g,''));
 return {count:selected.length,filename:filenameParts.join('_')+'.xlsx',bytes:createXlsx(sheets)};
}
