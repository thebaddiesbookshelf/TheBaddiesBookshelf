import {db} from './auth.js';
import {AUDIO_BUCKET} from './vault-model.js';

// Playback stays inside the Vault. Only local chapter/time are stored; never signed URLs.
export function createVaultPlayer(userId) {
  const $=id=>document.getElementById(id), panel=$('vault-player'),audio=$('vault-audio');
  const status=$('player-status'),chapter=$('player-chapter'),speed=$('player-speed');
  let currentBook=null,tracks=[],index=0,serial=0,pending=null,expiresAt=0,retried=false,loading=false,lastSaved=0,failed=false;
  const key=book=>'tbb-vault-audio-progress:'+userId+':'+book.id;
  const readProgress=book=>{try{return JSON.parse(localStorage.getItem(key(book))||'null');}catch{return null;}};
  function saveProgress(force=false){
    if(!currentBook||!tracks[index]||loading||failed||!Number.isFinite(audio.currentTime))return;
    if(!force&&Date.now()-lastSaved<3000)return;
    lastSaved=Date.now();
    try{localStorage.setItem(key(currentBook),JSON.stringify({trackId:tracks[index].id,seconds:audio.currentTime}));}catch{}
  }
  function updateButtons(){
    $('player-prev').disabled=loading||index<=0;$('player-next').disabled=loading||index>=tracks.length-1;
    $('player-back').disabled=loading;$('player-forward').disabled=loading;chapter.disabled=loading;
    chapter.value=String(index);
    $('player-track-name').textContent=tracks[index]?.label||'';
  }
  async function loadTrack(next,{offset=0,autoplay=false,recovery=false}={}){
    if(!currentBook||!tracks[next])return;
    saveProgress(true);
    const request=++serial;
    loading=true;failed=false;pending=null;index=next;retried=recovery;expiresAt=0;updateButtons();
    audio.pause();audio.removeAttribute('src');audio.load();
    status.textContent='Loading chapter…';
    try {
      const {data,error}=await db.storage.from(AUDIO_BUCKET).createSignedUrl(tracks[index].storage_path,3600);
      if(request!==serial)return;
      if(error||!data?.signedUrl)throw error||new Error('Playback URL unavailable.');
      expiresAt=Date.now()+3600000;
      pending={request,offset:Math.max(0,Number(offset)||0),autoplay};
      audio.src=data.signedUrl;audio.load();
    } catch(error) {
      if(request!==serial)return;
      loading=false;failed=true;pending=null;updateButtons();status.textContent='Could not play this chapter. '+(error.message||'Try again.');
    }
  }
  audio.addEventListener('loadedmetadata',async()=>{
    if(!pending||pending.request!==serial)return;
    const start=pending;pending=null;
    const duration=Number.isFinite(audio.duration)?audio.duration:Infinity;
    try{audio.currentTime=Math.min(start.offset,Math.max(0,duration-.25));}catch{}
    audio.playbackRate=Number(speed.value)||1;loading=false;failed=false;updateButtons();status.textContent='';
    if(start.autoplay)try{await audio.play();}catch{if(start.request===serial)status.textContent='Press Play to start listening.';}
  });
  audio.addEventListener('timeupdate',()=>saveProgress());
  audio.addEventListener('pause',()=>saveProgress(true));
  audio.addEventListener('error',()=>{
    if(!currentBook||!audio.getAttribute('src'))return;
    if(!retried){
      const offset=Number.isFinite(audio.currentTime)&&audio.currentTime>0?audio.currentTime:pending?.offset||0;
      const autoplay=!audio.paused||pending?.autoplay===true;
      void loadTrack(index,{offset,autoplay,recovery:true});
    }else{
      loading=false;failed=true;pending=null;updateButtons();status.textContent='This file could not be played by your browser. Try another chapter or contact TBB staff.';
    }
  });
  audio.addEventListener('ended',()=>{
    if(index+1<tracks.length)void loadTrack(index+1,{autoplay:true});
    else{saveProgress(true);status.textContent='You finished this audiobook!';}
  });
  chapter.addEventListener('change',()=>void loadTrack(Number(chapter.value),{autoplay:!audio.paused}));
  speed.addEventListener('change',()=>{audio.playbackRate=Number(speed.value);});
  $('player-prev').onclick=()=>void loadTrack(index-1,{autoplay:!audio.paused});
  $('player-next').onclick=()=>void loadTrack(index+1,{autoplay:!audio.paused});
  function skip(delta){if(loading||failed)return;try{audio.currentTime=Math.min(Number.isFinite(audio.duration)?audio.duration:Infinity,Math.max(0,audio.currentTime+delta));}catch{}}
  $('player-back').onclick=()=>skip(-15);$('player-forward').onclick=()=>skip(15);
  function close(){
    saveProgress(true);++serial;currentBook=null;tracks=[];pending=null;expiresAt=0;loading=false;
    audio.pause();audio.removeAttribute('src');audio.load();panel.hidden=true;document.body.classList.remove('vault-playing');
  }
  $('player-close').onclick=close;
  function open(book,bookTracks,coverUrl){
    if(!bookTracks?.length)return;
    if(currentBook?.id===book.id&&!panel.hidden){if(failed||!audio.getAttribute('src')||audio.error){const saved=readProgress(book);void loadTrack(index,{offset:String(saved?.trackId)===String(tracks[index]?.id)?saved.seconds:0});}return;}
    saveProgress(true);currentBook=book;tracks=[...bookTracks].sort((a,b)=>a.track_no-b.track_no);
    $('player-title').textContent=book.title;const cover=$('player-cover');
    cover.hidden=!coverUrl;if(coverUrl){cover.src=coverUrl;cover.onerror=()=>{cover.hidden=true;};}else cover.removeAttribute('src');
    chapter.replaceChildren(...tracks.map((t,i)=>{const o=document.createElement('option');o.value=String(i);o.textContent=t.label||'Chapter '+t.track_no;return o;}));
    const saved=readProgress(book);const savedIndex=tracks.findIndex(t=>String(t.id)===String(saved?.trackId));
    index=savedIndex<0?0:savedIndex;panel.hidden=false;document.body.classList.add('vault-playing');
    // Avoid saving the previously selected audiobook's time into the new book.
    loading=true;
    void loadTrack(index,{offset:savedIndex<0?0:saved.seconds,autoplay:true});
  }
  function renewIfNeeded(){
    if(currentBook&&!loading&&!failed&&expiresAt>0&&Date.now()>expiresAt-60000){
      void loadTrack(index,{offset:audio.currentTime,autoplay:!audio.paused});
    }
  }
  const timer=setInterval(renewIfNeeded,30000);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)saveProgress(true);else renewIfNeeded();});
  window.addEventListener('pagehide',()=>saveProgress(true));
  window.addEventListener('unload',()=>clearInterval(timer),{once:true});
  return {open,close};
}
