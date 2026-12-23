import {getSocialCounts} from './social-notifications.js';
import {db,requireAccess} from './auth.js';
import {WORKSPACES,workspaceTab,legacyDestination,frameSource,standaloneSource} from './social-routes.js';
const $=id=>document.getElementById(id),group=document.body.dataset.socialWorkspace,w=WORKSPACES[group];
const frameContainer=$('socialFrameContainer'),tabs=$('socialTabs'),status=$('socialStatus'),frameLink=$('socialStandalone');
let active=null,activeTab=null,activeUrl='',activeLocation='',authorized=false,unloadTimer=null;
const setStatus=(message)=>{status.textContent=message;status.hidden=!message;resize();};
function safeDraft(){
 if(!active)return false;
 try{
  const doc=active.contentDocument;
  return [...doc.querySelectorAll('#postBody,#profilePostBody,#messageInput,#postPhotos,#profilePostPhotos,#coverPhotoFile,#pollOptions input,#profilePollOptions input')]
   .some(e=>e.type==='file'?e.files?.length:typeof e.value==='string'&&e.value.trim()!=='');
 }catch{return false;}
}
function canSwitch(){return !safeDraft()||confirm('You have an unsent post, message, or photo. Leave this tab and discard the draft?');}
function resize(){
 if(!active)return;
 const available=window.innerHeight-active.getBoundingClientRect().top-14;
 active.style.height=Math.max(390,Math.floor(available))+'px';
}
function expectedPath(tab){return workspaceTab(group,tab)[2];}
function move(url){
 const target=new URL(url,location.href);
 if(target.origin!==location.origin)return;
 if(['my-storyline.html','inner-circle.html'].includes(target.pathname.split('/').pop())&&target.pathname===location.pathname){
  if(!canSwitch())return;
  history.pushState({},'',target.href);render();
 }else if(canSwitch())location.assign(target.href);
}
function frameLoaded(){
 clearTimeout(unloadTimer);
 try{
  const url=new URL(active.contentWindow.location.href);
  if(url.href==='about:blank')return;
  if(url.origin!==location.origin){setStatus('This view could not open inside the workspace. Use Open full page.');return;}
  const name=url.pathname.split('/').pop();
  if(name!==expectedPath(activeTab)||url.searchParams.get('tbbSocial')!=='1'){
   const target=legacyDestination(url.href,location.href)||url.href;
   location.assign(target);return;
  }
  setStatus('');resize();
 }catch{setStatus('Could not load this view here. Use Open full page.');}
}
function render(){
 if(!authorized)return;
 const tab=workspaceTab(group,location.hash)[0],path=frameSource(group,tab,location.search);
 if(active&&path===activeUrl)return;
 activeTab=tab;activeUrl=path;activeLocation=location.href;
 for(const tabLink of tabs.querySelectorAll('a[data-tab]')){
  if(tabLink.dataset.tab===tab)tabLink.setAttribute('aria-current','page');else tabLink.removeAttribute('aria-current');
 }
 frameLink.href=standaloneSource(group,tab,location.search);
 const next=document.createElement('iframe');next.title=w.tabs.find(t=>t[0]===tab)[1]+' workspace';next.className='social-frame';next.referrerPolicy='same-origin';
 next.addEventListener('load',()=>{if(active===next)frameLoaded();});
 active=next;frameContainer.replaceChildren(next);next.src=path;resize();
 setStatus('Loading '+next.title+'…');
 clearTimeout(unloadTimer);unloadTimer=setTimeout(()=>{if(active===next&&!status.hidden)setStatus('Still loading? Open the full page if this takes too long.');},12000);
}
for(const [id,label] of w.tabs){
 const a=document.createElement('a');a.href='#'+id;a.dataset.tab=id;a.textContent=label;
 if(id==='notifications'||id==='mail'){
  const badge=document.createElement('span');badge.hidden=true;badge.className='social-badge';badge.dataset.badge=id;a.append(badge);
 }
 a.addEventListener('click',e=>{
  if(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
  e.preventDefault();if(id===activeTab)return;
  if(!canSwitch())return;
  // Keep only route-specific parameters; navigating to a different tab clears selected targets.
  history.pushState({},'',w.file+'#'+id);render();
 });tabs.append(a);
}
window.addEventListener('popstate',()=>{
 if(frameSource(group,location.hash,location.search)===activeUrl)return;
 if(!canSwitch()){history.pushState({},'',activeLocation||w.file+'#'+activeTab);return;}render();
});
window.addEventListener('hashchange',()=>{if(workspaceTab(group,location.hash)[0]!==activeTab){if(canSwitch())render();else history.replaceState({},'',activeLocation||w.file+'#'+activeTab);}});
window.addEventListener('resize',resize);new ResizeObserver(resize).observe($('socialHeader'));
window.addEventListener('message',event=>{
 if(event.origin!==location.origin||event.source!==active?.contentWindow||!event.data||typeof event.data!=='object')return;
 if(event.data.type==='tbb-social-navigate'&&typeof event.data.href==='string')move(event.data.href);
 if(event.data.type==='tbb-social-refresh-badges')void refreshBadges();
});
let user=null,badgeBusy=false,refreshTimer=null;
function badge(kind,n){
 const b=tabs.querySelector('[data-badge="'+kind+'"]');if(!b)return;
 b.hidden=n===0;b.textContent=n>99?'99+':String(n);b.setAttribute('aria-label',n+' unread '+(kind==='mail'?'messages':'notifications'));
}
async function refreshBadges(){
 if(group!=='circle'||!user||document.hidden||badgeBusy)return;badgeBusy=true;
 try{
  const counts=await getSocialCounts(db,user.id);
  for(const [kind,n] of Object.entries(counts))if(n!==null)badge(kind,n);
 }catch(e){console.warn('Social badge refresh:',e.message);}
 finally{badgeBusy=false;}
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)void refreshBadges();});
window.addEventListener('pagehide',()=>{clearInterval(refreshTimer);clearTimeout(unloadTimer);});
try{
 const access=await requireAccess(false);
 if(access?.user){
  authorized=true;user=access.user;render();
  if(group==='circle'){void refreshBadges();refreshTimer=setInterval(refreshBadges,20000);}
  db.auth.onAuthStateChange(event=>{if(event==='SIGNED_OUT'){authorized=false;frameContainer.replaceChildren();location.replace('login.html');}});
 }
}catch(error){setStatus('Could not open the social workspace. '+(error.message||'Please refresh.'));}
