// Sitewide chrome only. Member-specific data is loaded after the existing access check.
export function updateSiteFooter(){
  if(window.self!==window.top||document.documentElement.hasAttribute('data-tbb-social-frame')) return;
  const footer = [...document.querySelectorAll('footer,[role="contentinfo"],.site-footer')].filter(e=>!e.closest('article,dialog,aside')&&!e.parentElement?.closest('footer,[role="contentinfo"],.site-footer')).at(-1);
  if(!footer){
    const f=document.createElement('footer');
    f.className='tbb-established-footer';
    f.textContent='The Baddies Bookshelf · EST. 2023';
    Object.assign(f.style,{padding:'22px 12px',textAlign:'center',fontSize:'13px',color:'inherit',opacity:'.8',width:'100%',gridColumn:'1 / -1'});
    document.body.append(f);return;
  }
  const walk=document.createTreeWalker(footer,NodeFilter.SHOW_TEXT);
  let n;
  while((n=walk.nextNode())){
    if(n.parentElement?.closest('script,style,time'))continue;
    n.nodeValue=n.nodeValue.replace(/(?:©|\(c\)|copyright)\s*(?:2023\s*[-–—]\s*)?2026\b/gi,'EST. 2023').replace(/\b2026\b/g,'EST. 2023');
  }
  if(!/EST\.\s*2023/i.test(footer.textContent)){
    const est=document.createElement('span');est.textContent=' · EST. 2023';footer.append(est);
  }
}

export function mountPinkBell(shadow,db){
  const wrapper=document.createElement('div');wrapper.className='notification-wrap';wrapper.hidden=true;
  // Simple styled line icon rather than an OS-dependent emoji.
  wrapper.innerHTML=`<button type="button" class="notification-bell" aria-label="Notifications" aria-expanded="false" aria-controls="notification-center"><span aria-hidden="true" class="bell-glyph">♧</span><span class="bell-count" hidden></span></button>
  <section id="notification-center" class="notification-center" aria-label="Notifications" hidden>
  <div class="notification-heading"><strong>✧ Notifications</strong><button type="button" class="notification-close" aria-label="Close notifications">×</button></div>
  <a href="inner-circle.html#besties"><span><b>Friend requests</b><small>Incoming requests to review</small></span><output data-count="requests">—</output></a>
  <a href="member.html#baddiePost"><span><b>The Baddie Post™</b><small>New announcements</small></span><output data-count="announcements">—</output></a>
  <a href="vanity-mail.html"><span><b>Vanity Mail</b><small>Unread messages</small></span><output data-count="mail">—</output></a>
  <button type="button" class="announcement-read" disabled>Mark announcements read</button><p class="notification-note" role="status">Checking for updates…</p></section>`;
  const style=document.createElement('style');style.textContent=`
  .notification-wrap{position:relative;margin-left:auto;flex:none;z-index:21}
  .notification-bell{position:relative;display:grid;place-items:center;width:42px;height:42px;border:1px solid #ff91cc;border-radius:50%;background:linear-gradient(160deg,#ffd6ed,#fc76b7 48%,#ee3297 50%,#ff84cb);box-shadow:inset 0 1px 2px #fff,0 0 10px #ff14935e;color:#7b194c}
  .bell-glyph{display:block;width:20px;height:19px;font-size:0;position:relative;border:2px solid currentColor;border-radius:10px 10px 4px 4px;transform:scaleX(.94);margin-top:-3px}
  .bell-glyph::before{content:"";position:absolute;bottom:-5px;left:5px;width:6px;height:4px;border-radius:0 0 9px 9px;background:currentColor}
  .bell-glyph::after{content:"";position:absolute;top:-4px;left:6px;width:4px;height:3px;border-radius:4px;background:currentColor}
  .bell-count{position:absolute;top:-5px;right:-6px;min-width:19px;height:19px;padding:0 4px;background:#a6005f;color:#fff;border:1px solid #ffd5eb;border-radius:10px;font-size:11px;line-height:17px;font-weight:800}
  .notification-center{position:absolute;right:0;top:calc(100% + 9px);width:min(320px,calc(100vw - 26px));max-height:65vh;overflow:auto;overscroll-behavior:contain;background:#fff4fb;border:1px solid #f091ca;border-radius:14px;padding:0 9px 9px;color:#6c1949;box-shadow:0 12px 36px #0008}
  .notification-heading{display:flex;justify-content:space-between;align-items:center;background:linear-gradient(#fff,#ffd5ed 52%,#f9b4dc);margin:0 -9px 5px;padding:8px 12px;border-bottom:1px solid #e996c0;color:#75194f}
  .notification-close{border:0;background:transparent;font-size:22px;line-height:1;color:inherit}
  .notification-center a{display:flex;align-items:center;justify-content:space-between;padding:12px 6px;gap:8px;border-bottom:1px solid #efd0e1;color:#72184c}
  .notification-center a:hover{background:#fce1f0}
  .notification-center a small{display:block;color:#8a4e73;font-size:11px}
  .notification-center output{min-width:28px;border-radius:20px;padding:3px 6px;text-align:center;background:#f7d0e7;font-size:12px;font-weight:750}
  .announcement-read{display:block;width:100%;margin:8px 0 0;padding:7px;border-radius:20px;border:1px solid #e79fc8;background:linear-gradient(#fff,#ffd0e9);color:#72184c;font-weight:700;font-size:12px}
  .announcement-read:disabled{opacity:.5;cursor:not-allowed}
  .notification-note{margin:5px 2px 0;color:#8a4e73;font-size:11px}
  @media(max-width:900px){.notification-wrap{margin-left:auto}.notification-center{position:fixed;top:62px;right:12px}.notification-bell{width:35px;height:35px}.bell-glyph{transform:scale(.85)}}
  `;
  shadow.append(style);shadow.querySelector('.brand-row').insertBefore(wrapper,shadow.querySelector('.menu-toggle'));
  const button=wrapper.querySelector('.notification-bell'),panel=wrapper.querySelector('.notification-center'),badge=wrapper.querySelector('.bell-count'),note=wrapper.querySelector('.notification-note'),mark=wrapper.querySelector('.announcement-read');
  let user=null,counts={requests:null,announcements:null,mail:null},latest=null,volatileSeen='',sequence=0;
  const storedKey=()=> 'tbb-notifications-announcement-seen-v1:'+user;
  const seen=()=>{try{return localStorage.getItem(storedKey())||volatileSeen||''}catch{return volatileSeen||''}};
  function open(value){panel.hidden=!value;button.setAttribute('aria-expanded',String(value));if(!value)button.focus({preventScroll:true})}
  button.onclick=()=>open(panel.hidden);
  wrapper.querySelector('.notification-close').onclick=()=>open(false);
  shadow.addEventListener('keydown',e=>{if(e.key==='Escape'&&!panel.hidden){e.stopImmediatePropagation();open(false)}},true);
  document.addEventListener('pointerdown',e=>{if(!panel.hidden&&!e.composedPath().includes(wrapper)){panel.hidden=true;button.setAttribute('aria-expanded','false')}});
  function render(){
    for(const k of Object.keys(counts)){const out=wrapper.querySelector('[data-count="'+k+'"]');out.textContent=counts[k]==null?'—':counts[k]>99?'99+':String(counts[k]);}
    const total=Object.values(counts).reduce((n,x)=>n+(x??0),0);
    badge.hidden=total===0;badge.textContent=total>99?'99+':String(total);
    button.setAttribute('aria-label',total?'Notifications, '+total+' new updates':'Notifications');
    mark.disabled=!latest||!counts.announcements;
    note.textContent=Object.values(counts).some(x=>x===null)?'Some counts are unavailable. Try refreshing.':total?'You have new updates.':'You’re all caught up, Baddie!';
  }
  function setUser(id){
    if(id===user)return;
    sequence++;user=id;counts={requests:null,announcements:null,mail:null};latest=null;volatileSeen='';
    wrapper.hidden=!id;panel.hidden=true;button.setAttribute('aria-expanded','false');render();
  }
  async function refresh(id,social){
    if(id!==user||!id)return;
    const token=++sequence,last=seen();
    let announcement=db.from('tbb_post_announcements').select('published_at',{count:'exact'}).eq('status','published').order('published_at',{ascending:false}).limit(1);
    if(last)announcement=announcement.gt('published_at',last);
    const [requests,posts]=await Promise.allSettled([
      db.from('tbb_friend_requests').select('id',{count:'exact',head:true}).eq('receiver_id',id).eq('status','pending'),
      announcement
    ]);
    if(token!==sequence||id!==user)return;
    counts.mail=social?.mail??null;
    counts.requests=requests.status==='fulfilled'&&!requests.value.error?requests.value.count??0:null;
    counts.announcements=posts.status==='fulfilled'&&!posts.value.error?posts.value.count??0:null;
    latest=posts.status==='fulfilled'&&!posts.value.error?posts.value.data?.[0]?.published_at??null:null;
    render();
  }
  mark.onclick=()=>{
    if(!user||!latest)return;sequence++;volatileSeen=latest;
    try{localStorage.setItem(storedKey(),latest)}catch{}
    counts.announcements=0;latest=null;render();
  };
  return {setUser,refresh};
}
