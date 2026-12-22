import test from 'node:test';
import assert from 'node:assert/strict';
import {shortageInventory,shortageMetric,delivery} from '../web/shortage-view.mjs';
import {selectInventory} from '../web/inventory-export.mjs';
import {arrivalFields,arrivalIndex} from '../web/arrival-fields.mjs';

const source={gid:10,name:'甲單方',brand:'甲',category:'單方'};
const other={gid:11,name:'乙複方',brand:'乙',category:'複方'};
const stock=(code,name,qty)=>['',code,'',name,'','',qty,'','','','缺藥','100%'];
const grid=(...rows)=>[['','編號','','藥品名稱'],['','','','','','','未拆封'],...rows];
const snapshot={sources:[source,other],sheets:{
  甲單方:grid(stock('X','甲藥','0'),stock('Y','乙藥','5'),stock('Z','丙藥',''),stock('','缺號','0'),stock('A','改名','0'),stock('D','重號1','0'),stock('D','重號2','1')),
  乙複方:grid(stock('X','甲藥','3'),stock('Z','丙藥','-1'))
}};
const group=(date,lines,extra={})=>({date,sheet:source.name,closed:true,lines,...extra});
const line=(code,name,quantity,received)=>({code,name,quantity,received});
const matches=(rows,key)=>rows.filter(row=>shortageMetric({row,open:true},key)).map(row=>row.id);
const read=(groups,instant='2026-12-22T09:00:00Z')=>shortageInventory(snapshot,groups,new Date(instant)).rows;

test('each overview zero row counts once including uncoded and duplicate IDs without borrowing other rows or stale L values',()=>{
 const rows=read([]);
 assert.deepEqual(matches(rows,'unavailable'),['10:3','10:6','10:7','10:8']);
 assert.deepEqual(new Set(matches(rows,'unavailable')),new Set(selectInventory(rows,{status:'zero'}).map(r=>r.id)));
 assert.deepEqual(matches(rows,'low'),[]);
 assert.deepEqual(matches(rows,'arrival'),[]);
});

test('same rate as overview, strict cutoff, no carryover after a new unconfirmed order or an ambiguous identity',()=>{
 const groups=[
  group('2026-12-22',[line('Z','丙藥',2,0)],{closed:false}),
  group('2026-12-21',[line('X','甲藥',10,7),line('Y','乙藥',3,2),line('Z','丙藥',3,0),line('A','舊名',2,1),line('D','重號1',3,0)]),
  group('2026-12-20',[line('X','甲藥',10,4),line('Z','丙藥',3,3)],{sheet:other.name})
 ];
 const rows=read(groups);
 assert.deepEqual(matches(rows,'low'),['10:4','11:3']);
 assert.deepEqual(matches(rows,'arrival'),['10:4']);
 assert.deepEqual(rows.map(r=>r.rate),rows.map(r=>arrivalFields(arrivalIndex(groups),r).rate));
 assert.equal(rows[1].shortage,'33.3%');
 assert.equal(rows[2].rate,null);
 assert.deepEqual(matches(read([group('2026-12-21',[line('Y','乙藥',3,3)])]),'arrival'),[]);
});

test('Taipei Monday rollover across years, future and invalid dates, and multiple orders per item',()=>{
 const prior=group('2026-12-27',[line('X','甲藥',5,0)]);
 const monday=group('2026-12-28',[line('Y','乙藥',5,1)]);
 const again=group('2026-12-31',[line('Y','乙藥',2,0)]);
 const items=[again,monday,prior];
 assert.deepEqual(matches(read([monday,prior],'2026-12-27T15:59:59Z'),'arrival'),['10:3']);
 assert.deepEqual(matches(read([monday,prior],'2026-12-27T16:00:00Z'),'arrival'),['10:4']);
 assert.deepEqual(matches(read(items,'2027-01-03T15:59:59Z'),'arrival'),['10:4']);
 assert.deepEqual(matches(read(items,'2027-01-03T16:00:00Z'),'arrival'),[]);
 assert.deepEqual(matches(read([group('2026-12-22oops',prior.lines)]),'arrival'),[]);
 assert.deepEqual(matches(read([group('2026-12-32',prior.lines)],'2027-01-02T10:00:00Z'),'arrival'),[]);
});

test('rate membership follows the numeric overview value before rounding, regardless of manual tracking settings',()=>{
 const rows=read([group('2026-12-22',[line('Y','乙藥',10000,6999)])]);
 assert.deepEqual(matches(rows,'low'),['10:4']);
 assert.equal(delivery(rows[1]),'部分缺藥 >30%');
 const tracked={row:rows[1],open:true,record:{threshold:1,status:'sufficient',supply:'available'},p:{outstanding:0}};
 assert.equal(shortageMetric(tracked,'arrival'),true);
 assert.equal(shortageMetric(tracked,'low'),true);
 assert.equal(shortageMetric(tracked,'unavailable'),false);
 assert.equal(shortageMetric({...tracked,open:false},'arrival'),false);
});
