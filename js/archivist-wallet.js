import {db} from './auth.js';
import {syncStatus,snapshotStale} from './bot-sync-health.js';
const $=id=>document.getElementById(id);
let mounted=false,deskMounted=false;
const make=(tag,cls,txt)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(txt!==undefined)el.textContent=txt;return el;};
const date=v=>v?new Date(v).toLocaleString():'—';
function badgeCard(b,detail){
  const item=make('article','archive-badge');
  const art=make('div','archive-medal');
  const fallback=make('span','archive-medal-fallback','✦'); art.append(fallback);
  if(b.image_url){try{
    const url=new URL(b.image_url);
    if(url.protocol==='https:'){
      const img=make('img');
      img.alt='';img.loading='lazy';img.referrerPolicy='no-referrer';
      img.addEventListener('load',()=>{fallback.hidden=true;},{once:true});
      img.addEventListener('error',()=>{img.remove();fallback.hidden=false;},{once:true});
      img.src=url.href;art.append(img);
    }
  }catch{}}
  item.append(art,make('strong','',b.name));
  if(detail&&b.description)item.append(make('p','archive-description',b.description));
  if(detail&&b.earned_at&&Number.isFinite(Date.parse(b.earned_at)))item.append(make('small','archive-date',new Date(b.earned_at).toLocaleDateString()));
  return item;
}
export function mountArchivist(userId){
  if(mounted||!$('archivistCollection'))return;
  mounted=true;
  const gallery=$('archivistBadges'),preview=$('archivistPreview'),status=$('archivistStatus'),summary=$('archivistPreviewStatus');
  let channel,timer,delay,busy=false,pending=false,stopped=false,epoch=0;
  function render(text,archive){
    gallery.replaceChildren();preview?.replaceChildren();
    status.textContent=text;if(summary)summary.textContent=text;
    $('archivistLastReceived').textContent=date(archive?.synced_at);
    if(!archive||!Array.isArray(archive.badges))return;
    for(const b of archive.badges)gallery.append(badgeCard(b,true));
    for(const b of archive.badges.slice(0,3))preview?.append(badgeCard(b,false));
    if(summary&&archive.badges.length)summary.textContent=archive.badges.length.toLocaleString()+' earned '+(archive.badges.length===1?'badge':'badges');
  }
  async function refresh(){
    if(stopped||document.hidden)return;
    if(busy){pending=true;return;}
    busy=true;const token=epoch;
    try{
      const {data:{session},error:authError}=await db.auth.getSession();
      if(stopped||token!==epoch)return;
      if(authError||session?.user.id!==userId){render('Sign in to view your archives.');return;}
      const {data,error}=await db.rpc('tbb_read_archivist_wallet');
      if(stopped||token!==epoch)return;
      if(error)throw error;
      if(!data?.linked)render('Connect Discord in The Baddie Vault to receive your badges.');
      else if(!data.archive)render('Waiting for your first collection from The Archivist.');
      else render(snapshotStale(data.archive.synced_at)?'Showing your last saved archive — awaiting a fresh sync.':data.archive.badges.length?'Your earned badges and achievements.':'No earned badges in your collection yet.',data.archive);
    }catch{if(!stopped&&token===epoch)render('Archives temporarily unavailable. Retrying automatically.');}
    finally{busy=false;if(pending&&!stopped){pending=false;schedule();}}
  }
  function schedule(){clearTimeout(delay);delay=setTimeout(refresh,250);}
  function start(){
    if(channel)return;stopped=false;
    channel=db.channel('tbb-archivist-'+userId);
    for(const event of ['INSERT','UPDATE'])channel.on('postgres_changes',{event,schema:'public',table:'tbb_bell_refresh_signals',filter:'topic=eq.'+userId},schedule);
    channel.subscribe(s=>{if(s==='SUBSCRIBED')schedule();});
    timer=setInterval(refresh,30000);schedule();
  }
  function stop(){stopped=true;epoch++;clearInterval(timer);clearTimeout(delay);if(channel){void db.removeChannel(channel);channel=null;}render('Sign in to view your archives.');}
  $('archivistRefresh').addEventListener('click',refresh);
  window.addEventListener('focus',schedule);document.addEventListener('visibilitychange',()=>{if(!document.hidden)schedule();});
  window.addEventListener('pagehide',stop);window.addEventListener('pageshow',start);
  db.auth.onAuthStateChange((_e,s)=>{if(s?.user.id!==userId)stop();});
  start();
}
export function mountArchivistDesk(){
  if(deskMounted||!$('archivistDeskStatus'))return;deskMounted=true;
  const button=$('archivistDeskRefresh');let busy=false;
  async function refresh(){
    if(busy)return;busy=true;button.disabled=true;
    try{
      const {data,error}=await db.rpc('tbb_archivist_sync_status');if(error)throw error;
      $('archivistDeskSynced').textContent=Number.isSafeInteger(data.synced)?data.synced.toLocaleString():'—';
      $('archivistDeskLast').textContent=date(data.last_received);
      $('archivistDeskStatus').textContent=syncStatus(data,'The Archivist');
    }catch{$('archivistDeskSynced').textContent='—';$('archivistDeskLast').textContent='—';$('archivistDeskStatus').textContent='Status unavailable. Check the database migration.';}
    finally{busy=false;button.disabled=false;}
  }
  button.addEventListener('click',refresh);
  setInterval(()=>{if(!document.hidden&&$('discordRewardsDesk').getClientRects().length)void refresh();},30000);
  void refresh();
}
