import {db,getAccess} from './auth.js';
import {AUDIO_TABLE,AUDIO_REDIRECT_TABLE,isAdult,safeAudioUrl} from './vault-model.js';
import {createVaultPlayer} from './vault-player.js';

const $=id=>document.getElementById(id);
const frame=$('listening-page'),status=$('listening-status'),popoutButton=$('listening-popout');
const roomUrl=new URL(location.href), popup=roomUrl.searchParams.get('mode')==='popup';
const siteBase=new URL('./',roomUrl);
let player=null,accountId=null,activeBook=null,activeBookDetails=null,activeTracks=[],requestSerial=0,exiting=false,checking=false;

function cleanPage(candidate){
  try{
    const url=new URL(candidate||'library.html',siteBase);
    if(url.origin!==siteBase.origin||url.username||url.password||!url.pathname.startsWith(siteBase.pathname))return null;
    const relative=url.pathname.slice(siteBase.pathname.length);
    if(!/^[a-z0-9][a-z0-9-]*\.html$/i.test(relative)||relative.toLowerCase()==='listening-room.html')return null;
    return url.pathname+url.search+url.hash;
  }catch{return null;}
}
let currentPage=cleanPage(roomUrl.searchParams.get('page'))||new URL('library.html',siteBase).pathname;
const isAuthPage=path=>/\/(?:login|pending|register|forgot-password|reset|reset-password|update-password)\.html(?:[?#]|$)/i.test(path||'');
if(isAuthPage(currentPage))currentPage=new URL('library.html',siteBase).pathname;

function say(text){status.textContent=text;}
function updateRoomUrl(){
  if(exiting)return;
  const url=new URL(location.href);
  url.searchParams.set('page',currentPage);
  if(activeBook)url.searchParams.set('book',activeBook);
  if(url.href!==location.href)history.replaceState(history.state,'',url.href);
}
function leave(target=currentPage){
  if(exiting)return;
  exiting=true;++requestSerial;
  player?.close();
  if(popup&&target===currentPage){
    window.close();
    // Browsers may refuse to close a manually opened tab.
    setTimeout(()=>location.replace(cleanPage(target)||'library.html'),100);
  }else location.replace(cleanPage(target)||'library.html');
}
function showCurrentPage(){
  if(popup)return;
  try{
    const next=cleanPage(frame.contentWindow.location.href);
    if(!next){
      $('listening-open-page').hidden=false;
      say('An external page may need its own tab. Your audiobook remains here.');
      return;
    }
    if(isAuthPage(next)){leave(next);return;}
    currentPage=next;updateRoomUrl();
    $('listening-open-page').hidden=true;
  }catch{
    $('listening-open-page').hidden=false;
    say('An external page may need its own tab. Your audiobook remains here.');
  }
}
function bindFrame(){
  if(exiting)return;
  showCurrentPage();
  try{
    const child=frame.contentDocument;
    if(!child||!cleanPage(frame.contentWindow.location.href))return;
    // External listening pages and external resources should not replace the
    // embedded site or stop the player. Internal links keep their normal behavior.
    child.addEventListener('click',event=>{
      const link=event.target.closest?.('a[href]');
      if(!link||event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||link.hasAttribute('download'))return;
      const url=new URL(link.href,frame.contentWindow.location.href);
      if(!['https:','http:'].includes(url.protocol))return;
      if(url.origin!==location.origin){
        if(!link.target||['_self','_top','_parent'].includes(link.target)){
          link.target='_blank';link.rel='noopener noreferrer';
        }
      }else if(['_top','_parent'].includes(link.target)&&cleanPage(url.href)){
        link.target='_self';
      }
    },true);
    frame.contentWindow.addEventListener('hashchange',showCurrentPage);
    frame.contentWindow.addEventListener('popstate',showCurrentPage);
  }catch{}
}
function getCover(book){
  if(book.cover_storage_path)return db.storage.from('tbb-book-covers').getPublicUrl(book.cover_storage_path).data?.publicUrl||'';
  return safeAudioUrl(book.cover_url)||'';
}
async function authorize(book){
  const access=await getAccess();
  if(!access.user||access.status!=='approved'||access.user.id!==accountId)throw new Error('Your approved TBB membership is required.');
  if(book&&isAdult(book)&&!access.admin){
    const {data,error}=await db.from('tbb_member_age_groups').select('age_group').eq('user_id',accountId).maybeSingle();
    if(error||data?.age_group!=='adult')throw new Error('This title is restricted to verified adult members.');
  }
  return access;
}
async function fetchTracks(id){
  const {data,error}=await db.from(AUDIO_TABLE).select('id,book_id,track_no,label,storage_path,external_url').eq('book_id',id).order('track_no',{ascending:true});
  if(error)throw error;
  return (data||[]).filter(t=>t.storage_path||safeAudioUrl(t.external_url));
}
async function selectBook(id,options={}){
  id=String(id||'').trim();
  if(!id||id.length>128)return;
  if(activeBook===id&&!$('vault-player').hidden){player.open(activeBookDetails,activeTracks,getCover(activeBookDetails));say('Keep listening as you browse TBB.');return;}
  const request=++requestSerial;
  say('Opening audiobook…');popoutButton.disabled=true;
  try{
    await authorize(null);
    const {data:book,error}=await db.from('tbb_books').select('id,title,author,collection,main_tag,cover_url,cover_storage_path').eq('id',id).maybeSingle();
    if(error||!book)throw error||new Error('Title unavailable.');
    await authorize(book);
    const [tracks,redirect]=await Promise.all([fetchTracks(id),db.from(AUDIO_REDIRECT_TABLE).select('listening_url').eq('book_id',id).maybeSingle()]);
    if(request!==requestSerial||exiting)return;
    if(!tracks.length)throw new Error('No playable chapters are available for this title.');
    book.audio_redirect_url=redirect.error?null:safeAudioUrl(redirect.data?.listening_url);
    activeBook=id;activeBookDetails=book;activeTracks=tracks;updateRoomUrl();
    player.open(book,tracks,getCover(book),options);
    popoutButton.disabled=popup;
    say(popup?'TBB Media Player • pop-out':'Keep listening as you browse TBB.');
  }catch(error){
    if(request!==requestSerial||exiting)return;
    say('Could not open audiobook. '+(error.message||'Try again.'));
    popoutButton.disabled=popup||!activeBook;
  }
}
function handoffOptions(){
  const rate=Number(roomUrl.searchParams.get('rate'));
  const deadline=Number(roomUrl.searchParams.get('sleepUntil'));
  return {
    autoplay:roomUrl.searchParams.get('paused')!=='1',
    rate:[.75,1,1.25,1.5,1.75,2].includes(rate)?rate:1,
    sleepAtChapter:roomUrl.searchParams.get('sleepChapter')==='1',
    sleepSelection:roomUrl.searchParams.get('sleepSelection')||'0',
    sleepDeadline:deadline&&deadline>0&&deadline<=Date.now()+3600000?deadline:0
  };
}
function popOut(){
  if(!activeBook||!player||popup||exiting)return;
  const state=player.handoffState();
  const target=new URL('listening-room.html',siteBase);
  target.searchParams.set('mode','popup');target.searchParams.set('book',activeBook);
  target.searchParams.set('page',currentPage);target.searchParams.set('rate',String(state.rate));
  if(!state.playing)target.searchParams.set('paused','1');
  if(state.sleepAtChapter)target.searchParams.set('sleepChapter','1');
  if(state.sleepDeadline){target.searchParams.set('sleepUntil',String(state.sleepDeadline));target.searchParams.set('sleepSelection',state.sleepSelection);}
  // Only open a same-origin page after a direct user gesture. If blocked, keep
  // the original player and its sleep timer running.
  const child=window.open(target.href,'tbb-listening-'+crypto.randomUUID(),'popup,width=460,height=690,resizable=yes,scrollbars=yes');
  if(!child){say('Pop-up blocked. Allow pop-ups or continue listening here.');return;}
  try{child.opener=null;}catch{}
  leave(currentPage);
}
$('listening-exit').onclick=()=>leave();
$('listening-popout').onclick=popOut;
$('listening-open-page').onclick=()=>window.open(new URL(currentPage,siteBase).href,'_blank','noopener,noreferrer');
frame.addEventListener('load',bindFrame);
window.addEventListener('message',event=>{
  if(exiting||popup||event.origin!==location.origin||event.source!==frame.contentWindow||event.data?.type!=='tbb-listen-book'||typeof event.data.bookId!=='string')return;
  void selectBook(event.data.bookId);
});
document.body.classList.toggle('is-popout',popup);
if(popup){frame.hidden=true;popoutButton.hidden=true;$('listening-exit').textContent='Close player';}
try{
  const access=await getAccess();
  if(!access.user||access.status!=='approved'){
    leave(new URL(access.user?'pending.html':'login.html',siteBase).pathname);
  }else{
    accountId=access.user.id;player=createVaultPlayer(accountId);
    // Closing the player returns to the last page the Baddie was browsing.
    $('player-close').onclick=()=>leave();
    db.auth.onAuthStateChange((event,session)=>{
      if(event==='SIGNED_OUT'||(session?.user&&session.user.id!==accountId))setTimeout(()=>leave(new URL('login.html',siteBase).pathname),0);
    });
    if(!popup){frame.src=new URL(currentPage,siteBase).href;frame.hidden=false;}
    await selectBook(roomUrl.searchParams.get('book'),popup?handoffOptions():{});
    if(!activeBook&&roomUrl.searchParams.get('book')===null)say('Open the Book Vault and select Listen to begin.');
    // Detect account/age changes and keep the current page in the address bar.
    setInterval(async()=>{
      if(exiting||checking)return;
      if(!popup)showCurrentPage();
      checking=true;
      try{
        const access=await getAccess();
        if(!access.user||access.user.id!==accountId||access.status!=='approved'){leave(new URL('login.html',siteBase).pathname);return;}
        if(activeBookDetails&&isAdult(activeBookDetails)&&!access.admin){
          const {data,error}=await db.from('tbb_member_age_groups').select('age_group').eq('user_id',accountId).maybeSingle();
          if(!error&&data?.age_group!=='adult'){player.close();activeBook=null;activeBookDetails=null;activeTracks=[];popoutButton.disabled=true;say('This title is no longer available for your age group.');}
        }
      }catch{/* temporary connectivity problems do not reset a working player */}
      finally{checking=false;}
    },30000);
  }
}catch(error){say('Could not start listening workspace. '+(error.message||'Try opening the Book Vault again.'));}
