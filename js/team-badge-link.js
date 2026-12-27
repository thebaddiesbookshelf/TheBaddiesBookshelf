import {db} from './auth.js';
let sequence=0;
const make=(tag,content)=>{const n=document.createElement(tag);if(content!==undefined)n.textContent=content;return n;};
const btn=(text)=>{const n=make('button',text);n.type='button';return n;};
async function rpc(name,args){const {data,error}=await db.rpc(name,args);if(error)throw error;return data;}
const accountName=a=>[a.display_name,a.username?'@'+a.username:''].filter(Boolean).join(' · ')||'Linked member account';

export async function mountTeamBadgeLink(memberId){
 const version=++sequence;
 const anchor=document.getElementById('teamPositions');
 if(!anchor)return;
 let box=document.getElementById('teamBadgeLink');
 if(!box){box=make('fieldset');box.id='teamBadgeLink';box.style.cssText='border:1px solid #754568;border-radius:12px;padding:14px;margin:10px 0';anchor.after(box);}
 const legend=make('legend','Website account & role badges');
 const info=make('p','Link the actual Baddie account once. Published public department badges and colors follow this listing automatically. No permissions are granted.');
 const current=make('p',memberId?'Loading account link…':'Save this listing first, then link the Baddie account.');
 current.setAttribute('role','status');
 box.replaceChildren(legend,info,current);
 if(!memberId)return;
 const label=make('label','Search approved Baddies');label.htmlFor='teamBadgeSearch';
 const search=make('input');search.id='teamBadgeSearch';search.type='search';search.placeholder='Display name or @username';search.maxLength=100;
 const find=btn('Find account');
 const results=make('select');results.setAttribute('aria-label','Matching Baddie accounts');results.append(new Option('Find an account first',''));
 const link=btn('Link selected account');const unlink=btn('Unlink account');
 const feedback=make('p');feedback.setAttribute('role','status');
 const buttons=make('div');buttons.className='hq-actions';buttons.append(link,unlink);
 box.append(label,search,find,results,buttons,feedback);
 let held=null, candidates=[],working=false;
 const live=()=>version===sequence;
 const render=()=>{
   current.textContent=held?'Linked: '+accountName(held):'No account linked.';
   unlink.hidden=!held;
   link.disabled=working||!results.value;
   unlink.disabled=working;
   find.disabled=working;
   search.disabled=working;
   results.disabled=working;
 };
 async function refresh(){const rows=await rpc('tbb_team_badge_link_get',{p_member_id:memberId});if(!live())return;held=rows?.[0]||null;render();}
 async function run(task){if(working||!live())return;working=true;render();feedback.textContent='';try{await task();}catch(e){if(live())feedback.textContent=e.message||'Account link unavailable.';}finally{if(live()){working=false;render();}}}
 find.onclick=()=>run(async()=>{
   const term=search.value.trim().replace(/^@/,'');
   if(term.length<2){feedback.textContent='Enter at least two characters.';return;}
   candidates=await rpc('tbb_rd_search_members',{p_search:term})||[];
   if(!live())return;
   results.replaceChildren(new Option('Choose the correct account',''),...candidates.map(a=>new Option(accountName(a),a.user_id)));
   feedback.textContent=candidates.length?'Verify the username before linking.':'No approved Baddies matched.';
 });
 search.addEventListener('input',()=>{results.replaceChildren(new Option('Find an account first',''));candidates=[];render();});
 search.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();find.click();}});
 results.onchange=render;
 link.onclick=()=>run(async()=>{
   const chosen=candidates.find(a=>a.user_id===results.value);if(!chosen)return;
   if(!confirm('Link '+accountName(chosen)+' to this team listing? This displays public department badges only.'))return;
   await rpc('tbb_team_badge_link_set',{p_member_id:memberId,p_user_id:chosen.user_id});
   if(!live())return;await refresh();feedback.textContent='Account linked. Badges update when members refresh their pages.';
 });
 unlink.onclick=()=>run(async()=>{
   if(!held||!confirm('Unlink '+accountName(held)+'? Automatic team badges will disappear; separately assigned Role Desk roles stay intact.'))return;
   await rpc('tbb_team_badge_link_set',{p_member_id:memberId,p_user_id:null});
   if(!live())return;await refresh();feedback.textContent='Account unlinked.';
 });
 await run(refresh);
}
