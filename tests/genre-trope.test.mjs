import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const source=await readFile(new URL('../js/vault-tags-model.js',import.meta.url),'utf8');
const {tagValue,tagKind,tagMatchesKind,matchesTagFilters}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
const tags=[{id:'r',name:'Romance',tag_kind:'genre'},{id:'f',name:'Fantasy',tag_kind:'genre'},{id:'e',name:'Enemies to Lovers',tag_kind:'trope'},{id:'s',name:'Slow Burn',tag_kind:'trope'}];
assert.deepEqual(tags.filter(t=>tagMatchesKind(t,'genre')).map(t=>t.id),['r','f']);
assert.deepEqual(tags.filter(t=>tagMatchesKind(t,'trope')).map(t=>t.id),['e','s']);
assert.equal(tagKind({...tags[0],tag_kind:'trope'}),'trope');
const assignments=new Map([['1',['r','e']],['2',['r','s']],['3',['f','e']],['4',[]]]);
const matching=(g,t)=>[1,2,3,4].filter(id=>matchesTagFilters(id,g,t,assignments));
assert.deepEqual(matching(tagValue('r'),tagValue('e')),[1]);
assert.deepEqual(matching(tagValue('r'),'all'),[1,2]);
assert.deepEqual(matching('all',tagValue('e')),[1,3]);
assert.deepEqual(matching('all','all'),[1,2,3,4]);
assert.deepEqual(matching('18plus',tagValue('s')),[2]); // 18+ gating separately handled by filterBooks
assert.deepEqual(matching(tagValue('f'),tagValue('s')),[]);
console.log('PASS: separated genre/trope options, simultaneous AND filters, reset, type reassignment, and zero matches.');
