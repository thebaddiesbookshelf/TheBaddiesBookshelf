import assert from 'node:assert/strict';
import fs from 'node:fs';

const source = fs.readFileSync(new URL('../js/discord-link.js', import.meta.url), 'utf8');
const moduleBody = source.replace("import { db } from './auth.js';", 'const db = globalThis.mockDb;');
const makeElement = () => ({
  disabled:false, textContent:'', hidden:false, listeners:{},
  addEventListener(event, fn) { this.listeners[event]=fn; },
});

async function linkCase({user='existing', linked=false, failure=false}={}) {
  const button=makeElement(), status=makeElement(), calls=[];
  globalThis.document={getElementById:id=>id==='connectDiscord'?button:status};
  globalThis.location={href:'https://example.test/member.html'};
  globalThis.mockDb={auth:{
    getUser:async()=>({data:{user:{id:user}},error:null}),
    getUserIdentities:async()=>({data:{identities:linked?[{provider:'discord'}]:[]},error:null}),
    linkIdentity:async options=>{calls.push(options);return {error:failure?new Error('Provider disabled'):null}},
  }};
  const {initializeDiscordLink}=await import('data:text/javascript,'+encodeURIComponent(moduleBody)+'#'+Math.random());
  await initializeDiscordLink('existing');
  return {button,status,calls};
}
let result=await linkCase();
assert.equal(result.button.disabled,false);
await result.button.listeners.click();
assert.equal(result.calls.length,1);
assert.equal(result.calls[0].provider,'discord');
assert.equal(result.calls[0].options.redirectTo,'https://example.test/member.html');
result=await linkCase({linked:true});
assert.equal(result.button.disabled,true);
assert.match(result.button.textContent,/connected/);
assert.equal(result.calls.length,0);
result=await linkCase({user:'different'});
assert.equal(result.button.disabled,true);
assert.equal(result.calls.length,0);
result=await linkCase({failure:true});
await result.button.listeners.click();
assert.equal(result.button.disabled,false);
assert.match(result.status.textContent,/Could not connect Discord/);

const login=fs.readFileSync(new URL('../login.html',import.meta.url),'utf8');
const start=login.indexOf('async function showSession()');
const end=login.indexOf("    signinForm.addEventListener('submit'",start);
assert(start>=0&&end>start);
const showSessionCode=login.slice(start,end);
for (const [access, destination] of [
  [{user:{id:'existing'},status:'approved',admin:true},'admin.html'],
  [{user:{id:'existing'},status:'approved',admin:false},'member.html'],
  [{user:{id:'existing'},status:'pending',admin:false},'pending.html'],
  [{user:{id:'existing'},status:'rejected',admin:true},'pending.html'],
]) {
  let redirected=null;
  const elements=new Map();
  const $=id=>{if(!elements.has(id))elements.set(id,makeElement());return elements.get(id);};
  const doc={querySelector:()=>makeElement()};
  const win={location:{href:'https://example.test/login.html',replace:x=>redirected=x}};
  const auth={auth:{getUser:async()=>({data:{user:access.user}})}};
  const run=new Function('supabase','getAccess','$','signinForm','signupForm','document','window',
    showSessionCode+'\nreturn showSession()');
  await run(auth,async()=>access,$,$('signinForm'),$('signupForm'),doc,win);
  assert.equal(new URL(redirected).pathname,'/'+destination);
}
console.log('Passed Discord link, existing identity, mismatched user, provider failure, and role/status login routing.');
