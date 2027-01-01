import {db,getAccess} from './auth.js';
import {MAINTENANCE_TABLE,FEATURES,DEFAULT_MESSAGE,pageFeature,isBlocked,describe} from './maintenance-model.js?v=20270101-retire';
const page=location.pathname.split('/').pop()||'home.html';
const feature=pageFeature(page),homeOrVanity=['home.html','member.html'].includes(page);
const maintenancePage=page==='maintenance.html';
let initial=true,busy=false,redirecting=false;
const $=id=>document.getElementById(id);
function ensureBanner(){
  let banner=$('tbbMaintenanceBanner');
  if(banner)return banner;
  banner=document.createElement('aside');banner.id='tbbMaintenanceBanner';banner.className='tbb-maintenance-banner';banner.setAttribute('role','status');banner.hidden=true;
  const title=document.createElement('strong');title.id='tbbMaintenanceBannerTitle';
  const message=document.createElement('span');message.id='tbbMaintenanceBannerMessage';
  const details=document.createElement('small');details.id='tbbMaintenanceBannerDetails';
  banner.append(title,message,details);
  const nav=document.querySelector('tbb-site-nav');
  if(nav)nav.after(banner);else document.body.prepend(banner);
  return banner;
}
function showBanner(state,existing=false){
  const banner=ensureBanner();banner.hidden=!state||state.mode==='live';
  if(banner.hidden)return;
  $('tbbMaintenanceBannerTitle').textContent='✦ Bookshelf Maintenance';
  $('tbbMaintenanceBannerMessage').textContent=state.message||DEFAULT_MESSAGE;
  $('tbbMaintenanceBannerDetails').textContent=describe(state)+(existing?' Save any unfinished work; this feature will be unavailable on your next visit.':'');
}
function showMaintenancePage(state){
  const params=new URLSearchParams(location.search),key=params.get('feature');
  const selected=Object.hasOwn(FEATURES,key)?key:null;
  const blocked=selected?isBlocked(state,selected):state.mode==='limited';
  $('maintenancePageTitle').textContent=blocked?(FEATURES[selected]?.label||'This feature')+' temporarily unavailable':"You're welcome back, Baddie!";
  $('maintenancePageMessage').textContent=blocked?(state.message||DEFAULT_MESSAGE):'This destination is available again. Continue browsing TBB.';
  $('maintenancePageDetail').textContent=blocked?describe(state):'';
  const back=$('maintenanceReturn');
  const requested=params.get('return');
  if(!blocked&&selected&&requested&&FEATURES[selected].pages.includes(requested)){
    back.href=requested;back.hidden=false;
  }else{back.removeAttribute('href');back.hidden=true;}
}
async function check(){
  if(busy||redirecting)return;
  busy=true;
  try{
    const {data:state,error}=await db.from(MAINTENANCE_TABLE).select('mode,message,expected_reopen_at,blocked_features').eq('id',1).maybeSingle();
    if(error||!state)throw error||new Error('Site maintenance settings not found.');
    if(maintenancePage){showMaintenancePage(state);return;}
    if(homeOrVanity){showBanner(state);return;}
    if(!feature)return;
    if(!isBlocked(state,feature)){
      if($('tbbMaintenanceBanner'))$('tbbMaintenanceBanner').hidden=true;
      return;
    }
    let admin=false;
    try{const access=await getAccess();admin=access.user&&access.status==='approved'&&access.admin;}catch{}
    if(admin)return;
    if(initial){
      redirecting=true;
      const url=new URL('maintenance.html',location.href);
      url.searchParams.set('feature',feature);
      url.searchParams.set('return',page);
      // If this page is already within a listening workspace, redirect only
      // its embedded page; never reload the audio host.
      location.replace(url.href);return;
    }
    // Do not discard work in a page already open at the time of activation.
    if(page==='listening-room.html'){return;}
    showBanner(state,true);
  }catch{
    // Optional maintenance UI must not cause a site-wide outage if networking
    // or the status migration is unavailable.
    if(maintenancePage)$('maintenancePageDetail').textContent='Could not verify the current status. Return Home or try again.';
  }finally{initial=false;busy=false;}
}
if(feature||homeOrVanity||maintenancePage){
  void check();
  setInterval(()=>{if(!document.hidden)void check()},30000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)void check()});
}
