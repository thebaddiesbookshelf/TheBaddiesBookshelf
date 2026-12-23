import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
// This test uses the existing Phase 05 route definitions in the site root.
const routes=fs.readFileSync(new URL('../js/social-routes.js',import.meta.url),'utf8');
const {workspaceTab}=await import('data:text/javascript;base64,'+Buffer.from(routes).toString('base64'));
const entry=fs.readFileSync(new URL('../my-storyline.html',import.meta.url),'utf8').match(/<script type="module">([\s\S]*?)<\/script>/)[1].replace(/import \{workspaceTab\} from .*?;/,'');
for(const [hash,search,expected] of [
 ['#profile','?user=abc','baddie-profile.html?user=abc'],
 ['#cover-story','?user=abc','cover-story.html'],
 ['#commons','','commons.html'],
 ['#unknown','','baddie-profile.html']
]){
 let destination;
 vm.runInNewContext(entry,{workspaceTab,URLSearchParams,location:{hash,search,replace:x=>destination=x}});
 assert.equal(destination,expected);
}
const source=fs.readFileSync(new URL('../js/storyline-page.js',import.meta.url),'utf8');
let click,navClick,scrolls=[];
const document={documentElement:{hasAttribute:()=>false},querySelector:()=>({addEventListener:(kind,fn)=>navClick=fn}),getElementById:()=>({addEventListener:(kind,fn)=>click=fn}),querySelectorAll:()=>[{type:'text',value:'draft'}]};
vm.runInNewContext(source,{document,window:{matchMedia:()=>({matches:false}),scrollTo:arg=>scrolls.push(arg)},location:{href:'https://example.com/baddie-profile.html',pathname:'/baddie-profile.html',search:''},URL,confirm:()=>false});
click();assert.equal(scrolls[0].top,0);assert.equal(scrolls[0].behavior,'smooth');
let prevented=false;
navClick({target:{closest:()=>({href:'https://example.com/cover-story.html'})},button:0,preventDefault:()=>prevented=true});
assert.equal(prevented,true);
console.log('7 entry routing, back-to-top and draft-protection assertions passed.');
