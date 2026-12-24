import test from 'node:test';import assert from 'node:assert/strict';import {substitutionChoices,substitutionPicker,medicineLabel,matchingMedicines} from '../web/substitution-picker.mjs';
import {shortageStyle} from '../web/shortage-style.mjs';

test('drug fields offer a wrap-capable chooser without changing the original form field names',()=>{
 for(const field of ['item','from','to']){
  const html=substitutionPicker(field,'藥品',String);
  assert.ok(html.includes('select name="'+field+'"'));
  assert.match(html,/type="button"[^>]*data-pick-toggle/);
  assert.ok(html.includes('aria-controls="sh-options-'+field+'"'));
  assert.ok(html.includes('id="sh-options-'+field+'"'));
  assert.match(html,/type="search"/);
 }
});
test('long labels keep the complete escaped identity, unit and stock without ellipses',()=>{
 const code='AB12'.repeat(16), name='測試藥名 (大包裝) <樣本> 500g';
 const escape=value=>String(value).replaceAll('<','&lt;').replaceAll('>','&gt;');
 const html=medicineLabel({name,code,sheet:'示範單方'},0,escape);
 assert.ok(html.includes('測試藥名 (大包裝) &lt;樣本&gt; 500g'));
 assert.ok(html.includes('編號 '+code));
 assert.ok(html.includes('示範單方 · 未拆封 0 瓶'));
 assert.doesNotMatch(html,/…|<樣本>/);
});

test('desktop substitutions show the multiline control for both fields and keep the native form values',()=>{
 const common=shortageStyle.split('@media')[0];
 for(const side of ['from','to']){
  const html=substitutionPicker(side,'藥品',String);
  assert.ok(html.includes('class="sh-native-drug"')&&html.includes('select name="'+side+'"'));
  assert.ok(html.includes('class="sh-mobile-drug"')&&html.includes('id="sh-value-'+side+'"'));
 }
 assert.match(common,/#sub-edit \.sh-native-drug\s*{[^}]*display:\s*none/);
 assert.match(common,/#sub-edit \.sh-mobile-drug\s*{[^}]*display:\s*block/);
 assert.match(common,/\[data-pick-toggle\][^{]*{[^}]*height:\s*auto/);
 assert.match(common,/\.sh-medicine > \*[^{]*{[^}]*white-space:\s*normal[^}]*overflow-wrap:\s*anywhere/);
});

test('an unknown stock level stays distinct from zero in the multiline choice',()=>{
 const item={name:'驗收藥品',code:'QA-2026'};
 for(const [count,expected] of [[0,'0 瓶'],[125,'125 瓶'],[null,'待核對']]){
  const label=medicineLabel(item,count,String);
  assert.ok(label.includes('<strong class="sh-drug-name">驗收藥品</strong>'));
  assert.ok(label.includes('<span class="sh-drug-code">編號 QA-2026</span>'));
  assert.ok(label.includes('<span class="sh-drug-stock">未拆封 '+expected+'</span>'));
 }
});

test('drug search narrows the current choices by name or code, without merging names',()=>{
 const items=[{drug:'同名品 (大)',code:'AB00123'},{drug:'同名品 (大)',code:'A1123'}];
 assert.deepEqual(matchingMedicines(items,' ab00 '),[items[0]]);
 assert.deepEqual(matchingMedicines(items,'同名品'),items);
 assert.deepEqual(matchingMedicines(items,'未知'),[]);
 assert.deepEqual(matchingMedicines(items,''),items);
});

test('both substitution selectors can filter all supplier categories and discover new suppliers',()=>{
 const rows=['科達','天明','富田','新增廠商'].flatMap(brand=>['單方','複方'].flatMap(category=>[{brand,category,code:'A1',drug:'有效藥'},{brand,category,code:'',drug:'缺編號'},{brand,category,code:'A2',warning:'同分頁編號重複'}]));const before=JSON.stringify(rows);
 assert.equal(substitutionChoices(rows).brands.length,4);for(const brand of ['科達','天明','富田','新增廠商']){assert.deepEqual(substitutionChoices(rows,brand).categories,['單方','複方']);for(const category of ['單方','複方'])assert.deepEqual(substitutionChoices(rows,brand,category).items.map(r=>r.drug),['有效藥']);}assert.equal(substitutionChoices(rows,'不存在','單方').items.length,0);assert.equal(JSON.stringify(rows),before);
});
