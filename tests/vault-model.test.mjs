import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
// Import the exact browser module without requiring package.json/type:module.
const source=await readFile(new URL('../js/vault-model.js',import.meta.url),'utf8');
const {genreKeys,isAdult,ebookUrl,filterBooks,buildTiles,orderSeries}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
const books=[
 {id:1,title:'The Clockwork Door',author:'Avery Rose',series_id:7,book_number:'2',main_tag:'Fantasy',collection:'series',download_url:'https://example.test/2'},
 {id:2,title:'A Key of Stars',author:'Avery Rose',series_id:7,book_number:'1',main_tag:'Fantasy / Romantasy',collection:'series',download_url:'https://example.test/1'},
 {id:3,title:'The Glass Harbor',author:'Mila Ray',main_tag:'Thriller/Mystery',collection:'standalones',download_url:null},
 {id:4,title:'Moonlight Garden',author:'Avery Rose',main_tag:'Dark Romance',collection:'adult-standalones',download_url:'https://example.test/4'},
 {id:5,title:'Midnight Lake',author:'Mila Ray',main_tag:'Erotica',collection:'standalones',download_url:'https://example.test/5'},
 {id:6,title:'Letters to April',author:'Mila Ray',main_tag:'Cozy Romance',collection:'standalones',download_url:'https://example.test/6'}
];
const series=new Map([['7','The Clockwork Chronicles']]);
const tracks=new Map([['2',[{id:'a',track_no:1},{id:'b',track_no:2}]],['3',[{id:'c',track_no:1}]],['4',[{id:'d',track_no:1}]]]);
const f=opts=>filterBooks(books,series,tracks,{adultAllowed:true,...opts});
assert.deepEqual(f({adultAllowed:false}).map(b=>b.id),[1,2,3,6]);
assert.deepEqual(f({format:'both'}).map(b=>b.id),[2,4]);
assert.deepEqual(f({format:'audio',adultAllowed:false}).map(b=>b.id),[2,3]);
assert.deepEqual(f({format:'ebook'}).map(b=>b.id),[1,2,4,5,6]);
assert.deepEqual(f({genre:'thriller'}).map(b=>b.id),[3]);
assert.deepEqual(f({genre:'romantasy'}).map(b=>b.id),[2]);
assert.deepEqual(f({genre:'cozy'}).map(b=>b.id),[6]);
assert.deepEqual(f({genre:'18plus'}).map(b=>b.id),[4,5]);
assert.deepEqual(f({collection:'series',search:'clockwork chronicles'}).map(b=>b.id),[1,2]);
assert.deepEqual(f({search:'avery stars'}).map(b=>b.id),[2]);
const tiles=buildTiles(f({adultAllowed:false}),series,'grouped','title');
assert.equal(tiles.length,3);
const group=tiles.find(t=>t.kind==='series');
assert.deepEqual(group.items.map(b=>b.id),[2,1]);
assert.equal(group.title,'The Clockwork Chronicles');
assert.equal(buildTiles(f({adultAllowed:false}),series,'titles','author').length,4);
assert.deepEqual(orderSeries([{id:1,title:'A',book_number:null},{id:2,title:'B',book_number:2},{id:3,title:'C',book_number:1.5}]).map(b=>b.id),[3,2,1]);
assert.equal(ebookUrl({download_url:'javascript:alert(1)'}),null);
assert.equal(ebookUrl({download_url:'http://example.test'}),null);
assert.equal(isAdult({collection:'adult-series'}),true);
assert.equal(isAdult({collection:'series',main_tag:'18+'}),true);
for(const [tag,key] of Object.entries({'Romance':'romance','Dark Romance':'dark-romance','Mystery':'thriller','Fantasy':'fantasy','Memoir':'nonfiction','Erotica':'erotica','Urban':'urban','YA':'ya','Historical Fiction':'historicalfiction','Literary Fiction':'literaryfiction','Sci-Fi':'scifi','Horror':'horror','Graphic Novel':'manga','Classic':'classic'}))assert(genreKeys({main_tag:tag}).includes(key),tag);
console.log('PASS: series grouping, reading order, search, all genre families, collection, adult access, eBook/audio/both, and URL validation.');
