// Existing RLS governs every read; no new permissions or public data.
const bindings=new Map();
const tables={tbb_post_comments:['moderation_status','active'],tbb_commons_comments:['is_deleted',false]};
let serial=0,timer,checking=false,styleAdded=false,dialog=null;
const node=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e};
function style(){
 if(styleAdded)return;styleAdded=true;
 const s=node('style');s.textContent=`
 .tbb-comment-count{display:inline-flex;align-items:center;gap:.4em;white-space:nowrap}
 .tbb-count-badge{display:inline-flex;align-items:center;justify-content:center;min-width:1.45em;padding:.06em .28em;border-radius:999px;background:rgba(255,131,197,.18);font-weight:700;font-variant-numeric:tabular-nums}
 .tbb-count-badge.has-comments{background:#f5a1cd;color:#40102e}
 .tbb-reaction-view{white-space:nowrap}
 .tbb-reaction-dialog{position:fixed;inset:0;margin:auto;width:min(420px,calc(100% - 32px));max-height:min(72vh,560px);overflow:auto;padding:20px;background:#251729;color:#fceaf7;border:1px solid #a96290;border-radius:20px;box-shadow:0 12px 48px #0009;z-index:9999;font:inherit}
 .tbb-reaction-dialog::backdrop{background:#0d0715b8}
 .tbb-reaction-head{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:14px}
 .tbb-reaction-head h2{font-size:1.17rem;color:#f9badc;margin:0}
 .tbb-reaction-tabs{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px}
 .tbb-reaction-tabs button{display:inline-flex;align-items:center;gap:6px;border:1px solid #90567b;background:#35233b;color:#fceaf7;padding:7px 10px;border-radius:999px;cursor:pointer;font:inherit}
 .tbb-reaction-tabs button[aria-pressed=true]{background:#a83b78;border-color:#f7a6d3}
 .tbb-reaction-tabs img{width:22px;height:22px;object-fit:contain}
 .tbb-reaction-names{list-style:none;padding:0;margin:0}
 .tbb-reaction-names li{padding:9px 3px;border-top:1px solid #51344e;overflow-wrap:anywhere}
 .tbb-reaction-names small{display:block;color:#e3b9d4;font-size:.83em}
 .tbb-reaction-dialog button:focus-visible{outline:2px solid #ffb4de;outline-offset:3px}
 `;document.head.append(s);
}
function paint(entry,count){
 const n=Number.isInteger(count)&&count>=0?count:null;
 entry.badge.textContent=n===null?'—':String(n);
 entry.badge.classList.toggle('has-comments',n>0);
 entry.button.setAttribute('aria-label',n===null?'Comments (count unavailable)':n+' '+(n===1?'comment':'comments'));
}
export function updateCommentCount(section,count){const entry=bindings.get(section);if(entry&&Number.isInteger(count)){entry.version++;paint(entry,count)}}
async function countEntry(e){
 if(e.busy)return;e.busy=true;const v=e.version;
 try{const [col,value]=tables[e.table];const {count,error}=await e.db.from(e.table).select('id',{count:'exact',head:true}).eq('post_id',e.id).eq(col,value);
 if(!error&&v===e.version&&bindings.get(e.section)===e)paint(e,count);
 }catch{}finally{e.busy=false}
}
async function refreshCounts(){
 if(checking||document.hidden)return;checking=true;
 try{const selected=[];for(const [section,e] of bindings){
  if(section.isConnected){e.seen=true;selected.push(e)}else if(e.seen||Date.now()-e.created>120000)bindings.delete(section);
 }
 for(let i=0;i<selected.length;i+=4)await Promise.all(selected.slice(i,i+4).map(countEntry));
 }finally{checking=false}
}
export function bindCommentCount(db,table,id,section,button){
 if(!tables[table])return;style();
 const badge=node('span','tbb-count-badge','—');badge.setAttribute('aria-hidden','true');
 button.replaceChildren(document.createTextNode('💬 Comments'),badge);button.classList.add('tbb-comment-count');
 if(!section.id)section.id='tbb-comment-thread-'+(++serial);
 button.setAttribute('aria-controls',section.id);
 button.setAttribute('aria-expanded',String(!section.hidden));
 button.addEventListener('click',()=>queueMicrotask(()=>button.setAttribute('aria-expanded',String(!section.hidden))));
 const e={db,table,id,section,button,badge,busy:false,version:0,created:Date.now(),seen:false};
 bindings.set(section,e);paint(e,null);void countEntry(e);
 if(!timer){timer=setInterval(refreshCounts,30000);window.addEventListener('focus',refreshCounts);document.addEventListener('visibilitychange',()=>{if(!document.hidden)void refreshCounts()})}
}
function button(text,cls,fn){const b=node('button',cls,text);b.type='button';b.addEventListener('click',fn);return b}
function openViewer(trigger,loadGroups,getProfiles){
 style();if(dialog?.open)dialog.close();dialog?.remove();
 const d=node('dialog','tbb-reaction-dialog');dialog=d;const head=node('header','tbb-reaction-head');
 const title=node('h2','','♡ Reactions');title.id='tbb-reaction-title-'+(++serial);d.setAttribute('aria-labelledby',title.id);
 const close=button('Close','btn ghost small',()=>d.close());head.append(title,close);
 const tabs=node('div','tbb-reaction-tabs'),body=node('div');body.append(node('p','','Loading reactions…'));d.append(head,tabs,body);
 d.addEventListener('close',()=>{d.remove();if(dialog===d)dialog=null;if(trigger.isConnected)trigger.focus()});
 d.addEventListener('click',e=>{if(e.target===d){const r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close()}});
 document.body.append(d);d.showModal();close.focus();
 (async()=>{
  try{
   const groups=(await loadGroups()).filter(g=>g.ids.length);
   if(!d.open)return;
   if(!groups.length){body.replaceChildren(node('p','','No reactions yet. ♡'));return}
   const ids=[...new Set(groups.flatMap(g=>g.ids))],profiles={};
   // Keep PostgREST URL lengths bounded for large reaction lists.
   for(let i=0;i<ids.length;i+=75)Object.assign(profiles,await getProfiles(ids.slice(i,i+75)));
   if(!d.open)return;
   const options=[{label:'All',ids,all:true},...groups];let active=0;
   function select(index){
    active=index;[...tabs.children].forEach((b,i)=>b.setAttribute('aria-pressed',String(i===active)));
    const g=options[index],list=node('ul','tbb-reaction-names');
    for(const id of g.ids){
     const p=profiles[id],li=node('li');
     li.append(node('strong','',p?.display_name||p?.username||'TBB Baddie'));
     if(p?.username)li.append(node('small','','@'+p.username.replace(/^@/,'')));
     if(g.all){const labels=groups.filter(x=>x.ids.includes(id)).map(x=>x.label).join(' · ');li.append(node('small','',labels))}
     list.append(li);
    }
    body.replaceChildren(list);
   }
   options.forEach((g,i)=>{const b=button('','',()=>select(i));b.setAttribute('aria-label',g.label+', '+g.ids.length+' members');if(g.icon)b.append(g.icon());else b.append(document.createTextNode(g.label));b.append(node('span','',String(g.ids.length)));tabs.append(b)});
   select(0);
  }catch(e){if(d.open)body.replaceChildren(node('p','','Reactions could not be loaded. Try again.'))}
 })();
}
export function addReactionViewer(container,loadGroups,getProfiles){
 style();const b=button('♡ View reactions','btn ghost small tbb-reaction-view',()=>openViewer(b,loadGroups,getProfiles));b.setAttribute('aria-haspopup','dialog');container.append(b);
}
export async function storyReactionGroups(db,postId,emojis){
 const {data,error}=await db.from('tbb_post_reactions').select('user_id,reaction_type').eq('post_id',postId);if(error)throw error;
 return Object.entries(emojis).map(([key,label])=>({label,ids:[...new Set((data||[]).filter(r=>r.reaction_type===key).map(r=>r.user_id))]}));
}
export async function commonsReactionGroups(db,type,id,emojis,emojiImg){
 const col=type==='post'?'post_id':'comment_id';
 const {data,error}=await db.from('tbb_commons_reactions').select('user_id,emoji_id').eq(col,id);if(error)throw error;
 return emojis.map(em=>({label:em.name,icon:()=>emojiImg(em),ids:[...new Set((data||[]).filter(r=>r.emoji_id===em.id).map(r=>r.user_id))]}));
}
