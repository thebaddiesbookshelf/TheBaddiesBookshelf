import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import * as model from '../../js/phase09f-model.js';
class Elem {
 constructor(tag='div'){this.tagName=tag;this.children=[];this.dataset={};this.style={setProperty(){}};this.classList={toggle(){}};this.value='';this.textContent='';this.disabled=false;this.hidden=false;}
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
  const values=imports[spec];assert.ok(values,'unexpected import '+spec);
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
{
 const {ctx,$}=context('?track=27-prompts');let saved;
 const state={entries:[],reads:[],joined:[],prompts:{}};
 await run('../../js/phase09f-annual.js',ctx,{'./auth.js':{requireAccess:async()=>({user:{id:'member'}})},'./phase09f-subnav.js':{dateCentral:()=> '2027-01-01'},'./activity-launch.js':{refreshLaunch:async()=>{},launchMode:()=> 'open',launchMessage:()=>'',watchLaunch:()=>{}},'./phase09f-model.js':model,'./phase09f-data.js':{getAnnual:async()=>state,joinTrack:async()=>{},saveEntry:async(user,track,slot,row)=>{saved={user,track,slot,row};state.entries=[{track,slot,...row}]},clearEntry:async()=>{},saveRead:async()=>{},deleteRead:async()=>{},getLibrary:async()=>[]}});
 assert.equal($('slots').children.length,27);
 const form=$('selected').children.find(c=>c.tagName==='form');assert.ok(form,'unpublished square should render a personal form');
 const personal=form.children[0].children[0];personal.value='Read a fantasy debut';form.onsubmit({preventDefault(){}});await new Promise(r=>setImmediate(r));
 assert.equal(saved.track,'27-prompts');assert.equal(saved.row.personal_text,'Read a fantasy debut');assert.equal(saved.row.done,false);assert.equal(saved.row.read_id,null);
 assert.equal($('slots').children[0].children[0].textContent,'Read a fantasy debut');
}
console.log('PASS: Bingo automatic open/preview/closed, January date boundaries, free space, completion write, and 27 personal prompt save with no HQ publication or finished book.');
