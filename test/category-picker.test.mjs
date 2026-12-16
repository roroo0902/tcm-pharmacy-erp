import test from 'node:test';
import assert from 'node:assert/strict';
import {categoryScope} from '../web/category-scope.mjs';
import {selectOrderExport} from '../web/order-export.mjs';

const rows=['單方','複方','OTC'].map((category,i)=>({brand:'甲',category,name:'甲'+category,code:String(i),drug:'藥'}));
rows.push({...rows[1],brand:'乙',name:'乙複方'});
test('all, mixed and unavailable categories stay within the supplier',()=>{
 const all=categoryScope(rows,'甲',[]);
 assert.equal(all.active.length,3);
 assert.equal(all.source,undefined);
 const mix=categoryScope(rows,'甲',['單方','OTC']);
 assert.equal(mix.source,undefined);
 assert.deepEqual(selectOrderExport(rows,new Map(),new Map(),mix).map(r=>r.category).sort(),['OTC','單方']);
 assert.equal(categoryScope(rows,'乙',[]).source.name,'乙複方');
 assert.equal(categoryScope(rows,'乙',['單方']).source,undefined);
 assert.equal(categoryScope(rows,'甲',['複方']).source.name,'甲複方');
});

test('mixed export keeps search and brand boundaries',()=>{
 const selected=categoryScope(rows,'甲',['單方','複方']);
 const result=selectOrderExport(rows,new Map(),new Map(),{...selected,query:'1'});
 assert.deepEqual(result.map(row=>row.name),['甲複方']);
 assert.equal(categoryScope([], '甲', []).active.length,0);
});
