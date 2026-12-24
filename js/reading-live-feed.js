// Detect new visible stories via the existing RLS-protected posts query.
// No raw private post streams or new broad data permissions.
export function attachLiveStoryFeed({db,feed,authorId=null,currentId,isBusy,canAuto,refresh,canView=null}){
  if(!feed)return ()=>{};
  const button=document.createElement('button');
  button.type='button';
  button.className='btn secondary';
  button.textContent='New stories available · Show updates';
  button.hidden=true;
  button.style.display="none";
  button.style.margin='10px 0';
  button.style.width='100%';
  feed.before(button);
  let checking=false,disposed=false,timer=null;
  const showButton=show=>{button.hidden=!show;button.style.display=show?"block":"none";};
  const visible=()=>!document.hidden&&feed.getClientRects().length>0;
  const safeToRefresh=()=>canAuto()&&!feed.contains(document.activeElement)
    &&!feed.querySelector('.comments:not([hidden]),form:focus-within')
    &&!document.querySelector('dialog[open]')
    &&feed.getBoundingClientRect().top>=-80;
  async function update(){
    if(disposed||isBusy())return;
    button.disabled=true;
    try{await refresh();showButton(false);}
    catch(e){console.warn('TBB story refresh unavailable:',e?.message);}
    finally{button.disabled=false;}
  }
  button.onclick=()=>{
    const draft=[...feed.querySelectorAll("textarea,input[type=text]")].some(n=>n.value.trim());
    if(draft&&!confirm("Show new stories and discard your unsent comment draft?"))return;
    void update();
  };
  async function check(){
    if(disposed||checking||isBusy()||!visible())return;
    checking=true;
    try{
      // The profile timeline already uses this authorization check.
      if(canView&&!(await canView())){
        showButton(false);
        if(currentId()!==null&&!isBusy())await update();
        return;
      }
      let q=db.from('tbb_posts').select('id')
        .eq('moderation_status','active').eq('media_status','ready')
        .order('created_at',{ascending:false}).limit(1);
      if(authorId)q=q.eq('author_id',authorId);
      const {data,error}=await q;
      if(error)throw error;
      if(disposed||isBusy()||!visible())return;
      const newest=data?.[0]?.id??null;
      if(newest===currentId()){
        showButton(false);
        return;
      }
      if(safeToRefresh())await update();
      else showButton(true);
    }catch(e){console.warn('TBB story check unavailable:',e?.message);}
    finally{checking=false;}
  }
  function start(){
    if(timer===null&&!disposed)timer=setInterval(check,15000);
  }
  function pause(){clearInterval(timer);timer=null;}
  function resume(){start();void check();}
  start();
  window.addEventListener('focus',check);
  window.addEventListener('online',check);
  document.addEventListener('visibilitychange',check);
  window.addEventListener('pagehide',pause);
  window.addEventListener('pageshow',resume);
  return ()=>{
    disposed=true;pause();button.remove();
    window.removeEventListener('focus',check);
    window.removeEventListener('online',check);
    document.removeEventListener('visibilitychange',check);
    window.removeEventListener('pagehide',pause);
    window.removeEventListener('pageshow',resume);
  };
}
