import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import * as model from '../../js/phase09f-model.js';
class Elem {
 constructor(tag='div'){this.tagName=tag;this.children=[];this.dataset={};this.style={setProperty(){}};this.classList={toggle(){},add(){}};this.value='';this.textContent='';this.disabled=false;this.hidden=false;}
 setAttribute(k,v){this[k]=v} append(...items){this.children.push(...items)} replaceChildren(...items){this.children=[...items]}
 querySelectorAll(){return this.children.flatMap(c=>c instanceof Elem?[c,...c.querySelectorAll()]:[])}
 scrollIntoView(){} focus(){}
}
function context(track='') {
 const elems=new Map(),doc={getElementById:id=>{if(!elems.has(id))elems.set(id,new Elem());return elems.get(id)},createElement:t=>new Elem(t),createTextNode:x=>x,querySelector:()=>null,addEventListener(){}};
 const ctx=vm.createContext({document:doc,location:{search:track},URLSearchParams,console,innerWidth:1200,confirm:()=>true,setInterval:()=>{},window:{}});
 return {ctx,$:id=>doc.getElementById(id)};
}
async function run(path,ctx,imports){
 const mod=new vm.SourceTextModule(await readFile(new URL(path,import.meta.url),'utf8'),{context:ctx});
 await mod.link(async spec=>{
  const values=imports[spec.split('?')[0]];assert.ok(values,'unexpected import '+spec);
  return new vm.SyntheticModule(Object.keys(values),function(){for(const [k,v] of Object.entries(values))this.setExport(k,v)},{context:ctx});
 });
 await mod.evaluate();
}
function mockDb(){
 let written=[];
 const db={from:table=>{const chain={select(){return this},eq(){return this},single(){return Promise.resolve({data:{published:true,free_center:true}})},then(resolve){resolve({data:[]})},upsert(row){written.push(row);return Promise.resolve({data:row})},delete(){return this}};return chain}};
 return {db,written};
}
for(const [mode,date,expected] of [['open','2027-01-01',true],['preview','2027-01-01',false],['closed','2027-01-01',false],['open','2026-12-31',false],['open','2027-02-01',false]]){
 const {ctx,$}=context();const {db,written}=mockDb();
 await run('../../js/phase09f-bingo.js',ctx,{
 './monthly-activity-themes.js':{applyBoardTheme:()=>''},'./activity-launch.js':{refreshLaunch:async()=>{},launchMode:()=>mode,launchMessage:()=>mode,watchLaunch:()=>{}},
 './auth.js':{db,requireAccess:async()=>({user:{id:'member'}})},'./phase09f-subnav.js':{dateCentral:()=>date},'./phase09f-model.js':{BINGO:model.BINGO,activityIcon:()=>new Elem()},'./phase09f-data.js':{result:r=>r.data}
 });
 assert.equal($('bingoBoard').children.length,25);
 assert.equal($('selected').children.some(c=>c.tagName==='form'),expected,mode+' '+date);
 assert.equal($('count').textContent,'1 / 25 completed');
 if(expected){const form=$('selected').children.find(c=>c.tagName==='form');const title=form.children[0].children[0],author=form.children[1].children[0];title.value='Original book';author.value='Original author';form.onsubmit({preventDefault(){}});await new Promise(r=>setImmediate(r));assert.equal(written[0].slot,1);assert.equal(written[0].title,'Original book');}
}
for(const mode of ['open','preview']){
 const {ctx,$}=context('?track=27-prompts');let saved;let deletes=0;let writes=0;
 const state={entries:[],reads:[{id:'book-1',title:'An original book',author:'An author'}],joined:[],prompts:{}};
 await run('../../js/phase09f-annual.js',ctx,{'./auth.js':{requireAccess:async()=>({user:{id:'member'}})},'./phase09f-subnav.js':{dateCentral:()=> '2027-01-01'},'./activity-launch.js':{refreshLaunch:async()=>{},launchMode:()=> mode,launchMessage:()=>mode,watchLaunch:()=>{}},'./phase09f-model.js':model,'./phase09f-data.js':{getAnnual:async()=>state,joinTrack:async()=>{},saveEntry:async(user,track,slot,row)=>{writes++;saved={user,track,slot,row};state.entries=state.entries.filter(e=>e.slot!==slot);state.entries.push({track,slot,...row})},clearEntry:async(user,track,slot)=>{deletes++;state.entries=state.entries.filter(e=>e.slot!==slot)},saveRead:async()=>{},deleteRead:async()=>{},getLibrary:async()=>[]}});
 assert.equal($('slots').children.length,27);
 $('slots').children[3].onclick();
 const form=()=> $('selected').children.find(c=>c.tagName==='form');
 const personal=()=> form().children[0].children[0];
 const actions=()=>form().children.find(x=>x.className==='personal-prompt-actions');
 const button=label=>actions().children.find(x=>x.textContent===label);
 const settle=()=>new Promise(r=>setImmediate(r));
 assert.ok(form(),'unpublished slot has a personal form');
 assert.equal($('selected').children[0].textContent,'♡ My Prompt 04');
 if(mode==='preview'){assert.ok(personal().disabled);form().onsubmit({preventDefault(){}});await settle();assert.equal(writes,0);continue}
 personal().value='Read a fantasy debut';form().onsubmit({preventDefault(){}});await settle();
 assert.equal(saved.slot,4);assert.equal(saved.row.personal_text,'Read a fantasy debut');assert.equal(saved.row.done,false);assert.equal(saved.row.read_id,null);
 assert.equal($('slots').children[3].children[1].textContent,'Read a fantasy debut');
 personal().value='Read an indie fantasy debut';form().onsubmit({preventDefault(){}});await settle();
 assert.equal(saved.row.personal_text,'Read an indie fantasy debut');
 button('✓ Mark complete').onclick();await settle();
 assert.equal(saved.row.done,true);assert.equal(saved.row.read_id,null);assert.equal($('boardCount').textContent,'1 / 27 completed');
 button('↶ Mark incomplete').onclick();await settle();
 assert.equal(saved.row.done,false);assert.equal($('boardCount').textContent,'0 / 27 completed');
 const select=form().children.find(x=>x.tagName==='label'&&x.children.some(c=>c.tagName==='select')).children[0];select.value='book-1';
 button('✓ Mark complete').onclick();await settle();assert.equal(saved.row.read_id,'book-1');assert.equal(saved.row.done,true);
 button('Delete prompt').onclick();await settle();assert.equal(deletes,1);assert.equal(state.entries.length,0);assert.equal(state.reads.length,1);assert.equal($('slots').children[3].children[1].textContent,'Add your prompt');
}
console.log('PASS: 25 Bingo squares and date/launch states; 27 personal slots — click, add, edit, mark complete with no book, undo, link optional book, delete without touching Reading Log, and preview is read-only.');
