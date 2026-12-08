import test from 'node:test';
import assert from 'node:assert/strict';
import {activateNavigation,wireSkipLink} from '../web/workspace-navigation.mjs';

test('skip link moves focus without changing the route, while modifier clicks keep native behavior',()=>{
 let click, prevent=0, focus=0, scroll=0;
 wireSkipLink({addEventListener(name,fn){assert.equal(name,'click');click=fn;}},{
  focus(opts){assert.deepEqual(opts,{preventScroll:true});focus++;},
  scrollIntoView(opts){assert.equal(opts.block,'start');scroll++;}
 });
 const normal={button:0,preventDefault(){prevent++;}};
 click(normal);click({...normal,ctrlKey:true});click({...normal,button:1});
 assert.deepEqual([prevent,focus,scroll],[1,1,1]);
});

test('batch planning highlights supplier orders without marking any other link current',()=>{
 const make=href=>{let current='', active=false;return {getAttribute:()=>href,setAttribute:(k,v)=>{current=v;},removeAttribute:()=>{current='';},classList:{toggle:(k,v)=>{active=v;}},state:()=>[active,current]};};
 const nodes=['#overview','#orders','#backup','https://example.com/#orders'].map(make);
 const nav={querySelectorAll:()=>nodes};
 activateNavigation(nav,'orderPlanning');
 assert.deepEqual(nodes.map(n=>n.state()),[[false,''],[true,'page'],[false,''],[false,'']]);
 activateNavigation(nav,'backup');
 assert.deepEqual(nodes.map(n=>n.state()),[[false,''],[false,''],[true,'page'],[false,'']]);
});