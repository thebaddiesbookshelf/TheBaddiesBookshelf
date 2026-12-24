import './phase8-pocket.js';
import { db, getAccess } from './auth.js';
import {getSocialCounts} from './social-notifications.js';
import {updateSiteFooter,mountPinkBell} from './site-polish.js';

// A single site-wide header. Shadow DOM keeps old page-specific styles from
// changing the navigation; old controls stay in the DOM for their listeners.
const brlRetired = Date.now() >= Date.parse('2027-01-01T18:00:00Z');
const groups = [
  ['Activities', [
    ['Events', 'events.html'],
    ['Reading Challenges', 'readingchallenges.html'],
    ['Activity Hub', 'activity-hub.html'],
    ...(brlRetired ? [] : [['Baddie Reading League', 'brl-scoreleader.html']]),
  ]],
  ['Community', [
    ['My Storyline™', 'my-storyline.html#cover-story'],
    ['Pink Press™', 'pink-press.html'],
    ['Baddie Directory™', 'baddie-directory.html'],
    ['Community Gallery', 'communitygallery.html'],
  ]],
  ['About', [
    ['About TBB', 'about.html'],
    ['Meet the Team', 'meet-team.html'],
    ['Partners', 'partners.html'],
    ['Join Us', 'joinus.html'],
    ['Newsletter', 'https://the-baddies-newsletter.beehiiv.com/'],
  ]],
];

const logoUrl = new URL("../assets/images/tbb-logo.png", import.meta.url).href;

const css = `
  :host { display:block; width:100%; color:#fff4fa; font: 15px/1.45 system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif; isolation:isolate; position:relative; z-index:80; }
  *, *::before, *::after { box-sizing:border-box; }
  [hidden] { display:none !important; }
  .frame { background:#17101d; border-bottom:1px solid #654058; box-shadow:0 5px 18px #09050b36; }
  .inner { max-width:1200px; margin:auto; padding:0 24px; }
  .brand-row { display:flex; align-items:center; justify-content:space-between; min-height:70px; padding:4px 0; border-bottom:1px solid #4b344c; gap:12px; }
  a, button, summary { color:inherit; font:inherit; text-decoration:none; }
  button, summary { cursor:pointer; }
  .brand { display:inline-flex; align-items:center; flex-shrink:1; min-width:0; }
  .brand img { display:block; width:auto; height:62px; max-width:100%; object-fit:contain; filter:drop-shadow(0 0 6px rgba(255,20,147,.65)) drop-shadow(0 0 13px rgba(255,20,147,.25)); }
  .brand:hover img { filter:drop-shadow(0 0 8px rgba(255,20,147,.9)) drop-shadow(0 0 18px rgba(255,20,147,.45)); }
  nav { display:flex; align-items:center; justify-content:center; gap:18px; min-height:51px; }
  .nav-item { position:relative; }
  .top-link, summary { display:flex; align-items:center; gap:8px; padding:9px 13px; border-radius:7px; font-weight:650; white-space:nowrap; list-style:none; }
  summary::-webkit-details-marker { display:none; }
  summary::after { content:""; width:6px; height:6px; border:solid currentColor; border-width:0 1.5px 1.5px 0; transform:rotate(45deg); margin:0 0 3px 2px; }
  details[open] > summary::after { transform:rotate(225deg); margin-top:5px; }
  .top-link:hover, summary:hover, .dropdown a:hover, .dropdown button:hover { background:#40233d; color:#ffd4eb; }
  .active, [aria-current="page"] { color:#ff82c7; }
  a:focus-visible, button:focus-visible, summary:focus-visible { outline:2px solid #ffb2db; outline-offset:3px; }
  .account { margin-left:0; }
  .sign-in, .account summary { background:#f8eaf4; color:#281429; border:1px solid #f1d1e4; padding:7px 15px; border-radius:999px; font-weight:750; }
  .account summary:hover, .sign-in:hover { background:#f9bcde; color:#281429; }
  .dropdown { position:absolute; z-index:10; top:calc(100% + 7px); left:0; min-width:218px; max-width:min(300px,calc(100vw - 32px)); padding:6px; background:#261a2d; border:1px solid #78546e; border-radius:11px; box-shadow:0 12px 32px #09050b80; }
  .account .dropdown { left:auto; right:0; }
  .dropdown { max-height:min(65vh,440px); overflow-y:auto; overscroll-behavior:contain; }
  .dropdown a, .dropdown button { display:flex; width:100%; gap:8px; justify-content:space-between; align-items:center; border:0; background:transparent; text-align:left; border-radius:6px; padding:10px 12px; font-size:14px; font-weight:550; }
  .dropdown hr { border:0; border-top:1px solid #694b62; margin:5px; }
  .dropdown .sign-out { color:#ffd3e9; }
  .badge { min-width:20px; height:20px; padding:1px 5px; border-radius:10px; background:#a93275; color:#fff; text-align:center; font-size:12px; }
  .menu-toggle { display:none; align-items:center; justify-content:center; gap:8px; padding:8px 10px; border-radius:7px; border:1px solid #725069; background:#27182a; }
  .menu-toggle span { color:#ff9bd4; font-size:20px; line-height:1; }
  .status { color:#ffbcd9; font-size:13px; padding:6px 0; }
  @media (max-width:900px) {
    .inner { padding:0 14px; }
    .brand img { height:52px; max-width:min(220px,calc(100vw - 110px)); }
    .brand-row { min-height:60px; }
    .menu-toggle { display:flex; font-size:13px; }
    nav { display:flex; flex-direction:column; align-items:stretch; gap:5px; padding:9px 0 12px; max-height:calc(100dvh - 85px); overflow-y:auto; overscroll-behavior:contain; }
    .nav-item, .account { width:100%; margin:0; }
    .top-link, summary, .account summary { min-height:44px; justify-content:space-between; padding:10px 12px; }
    .dropdown, .account .dropdown { position:static; min-width:0; max-width:none; max-height:none; overflow:visible; margin:3px 6px 6px; box-shadow:none; }
    .dropdown a, .dropdown button { min-height:44px; }
    .sign-in { justify-content:center; }
  }
`;

const page = () => location.pathname.split('/').pop() || 'home.html';
const isCurrent = href => !href.includes('://') &&
  href.split('#')[0] === page() && (!href.includes('#') || location.hash === '#' + href.split('#')[1]);

function link([label, href]) {
  const a = document.createElement('a');
  a.textContent = label;
  a.href = href;
  if (isCurrent(href)) a.setAttribute('aria-current', 'page');
  if (href.startsWith('https://')) {
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
  }
  return a;
}

function dropdown(label, items, className = '') {
  const details = document.createElement('details');
  details.className = 'nav-item ' + className;
  const summary = document.createElement('summary');
  summary.textContent = label;
  if (items.some(([, href]) => isCurrent(href))) summary.classList.add('active');
  const panel = document.createElement('div');
  panel.className = 'dropdown';
  for (const item of items) panel.append(link(item));
  details.append(summary, panel);
  return details;
}

function mount(host) {
  const shadow = host.attachShadow({ mode:'open' });
  shadow.innerHTML = `<style>${css}</style>
    <div class="frame"><div class="inner">
      <div class="brand-row">
        <a class="brand" href="home.html" aria-label="The Baddies Bookshelf home"><img src="${logoUrl}" alt="The Baddies Bookshelf Logo"></a>
        <button class="menu-toggle" type="button" aria-controls="primary" aria-expanded="false"><span aria-hidden="true">☰</span> Menu</button>
      </div>
      <nav id="primary" aria-label="Main navigation"></nav>
      <div class="status" role="status" hidden></div>
    </div></div>`;
  const bell = mountPinkBell(shadow,db);
  const nav = shadow.querySelector('nav');
  const toggle = shadow.querySelector('.menu-toggle');
  const status = shadow.querySelector('.status');
  const narrow = matchMedia('(max-width:900px)');
  const top = item => {
    const a = link(item);
    a.className = 'top-link';
    return a;
  };
  nav.append(top(['Home','home.html']), top(['Book Vault','library.html']));
  groups.forEach(group => nav.append(dropdown(...group)));
  const account = document.createElement('div');
  account.className = 'account';
  nav.append(account);

  function closeGroups(except) {
    for (const d of nav.querySelectorAll('details[open]'))
      if (d !== except) d.open = false;
  }
  function mobileMenu(open) {
    if (!narrow.matches) open = true;
    nav.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    if (!open) closeGroups();
  }
  mobileMenu(!narrow.matches);
  narrow.addEventListener('change', () => mobileMenu(!narrow.matches));
  toggle.addEventListener('click', () => mobileMenu(nav.hidden));
  nav.addEventListener('click', e => { if (narrow.matches && e.target.closest('a')) mobileMenu(false); });
  nav.addEventListener('toggle', e => {
    if (e.target.tagName === 'DETAILS' && e.target.open) closeGroups(e.target);
  }, true);
  document.addEventListener('pointerdown', e => {
    if (!e.composedPath().includes(host)) {
      closeGroups();
      if (narrow.matches) mobileMenu(false);
    }
  });
  shadow.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    const opened = nav.querySelector('details[open]');
    if (opened) {
      opened.open = false;
      opened.querySelector('summary').focus();
    } else if (narrow.matches && !nav.hidden) {
      mobileMenu(false);
      toggle.focus();
    }
  });

  const showStatus = message => {
    status.textContent = message;
    status.hidden = !message;
  };
  let accountKey = '';
  function setAccount(access) {
    const key = JSON.stringify(access);
    if (key === accountKey) return;
    accountKey = key;
    account.replaceChildren();
    if (!access.signedIn) {
      const a = top(['Sign In','login.html']);
      a.classList.add('sign-in');
      account.append(a);
      return;
    }
    const items = access.approved ? [
      ['My Vanity™', 'member.html'],
      ['My Storyline™', 'my-storyline.html#profile'],
      ['My Bookshelf', 'bookshelf.html'],
      ['The Baddie Vault', 'member.html#discordConnection'],
      ['The Inner Circle™', 'inner-circle.html#besties'],
      ...(brlRetired ? [] : [['My Reading Stats', 'brl-my-stats.html']]),
      ['Settings', 'member.html#profilePrivacy'],
      ...(access.golden ? [['Golden Shelf™', 'golden-shelf.html']] : []),
      ...(access.admin ? [['Doll Headquarters', 'admin.html']] : []),
      ...(access.staff ? [['Staff Desk', 'staff.html']] : []),
    ] : [['Membership Status','pending.html']];
    const details = dropdown('My Account', items);
    const panel = details.querySelector('.dropdown');
    const signOut = document.createElement('button');
    signOut.type = 'button';
    signOut.className = 'sign-out';
    signOut.textContent = 'Sign Out';
    signOut.addEventListener('click', async () => {
      signOut.disabled = true;
      try {
        const { error } = await db.auth.signOut();
        if (error) throw error;
        location.assign('login.html');
      } catch {
        showStatus('Unable to sign out. Please try again.');
        signOut.disabled = false;
      }
    });
    panel.append(document.createElement('hr'), signOut);
    account.append(details);
    copyBadges();
  }

  let socialUser=null,socialBusy=false,socialCount=null,socialTimer=null,socialPending=false,socialDebounce=null,socialChannel=null,socialChannelSerial=0;
  function copyBadges(){
    if(socialCount===null)return;
    const link=account.querySelector('a[href="inner-circle.html#besties"]');
    if(!link)return;
    for(const target of [link,account.querySelector('summary')]){
      if(!target)continue;let badge=target.querySelector('.badge');
      if(!badge){badge=document.createElement('span');badge.className='badge';target.append(badge);}
      badge.hidden=socialCount===0;badge.textContent=socialCount>99?'99+':String(socialCount);
      badge.setAttribute('aria-label',socialCount+' unread social updates');
    }
  }
  // TBB live bell: private refresh signals, original RLS-protected counts.
  function queueSocialRefresh(){
    if(!socialUser||document.hidden)return;
    if(socialDebounce!==null)return;
    socialDebounce=setTimeout(()=>{
      socialDebounce=null;
      void refreshSocialCount();
    },250);
  }
  async function refreshSocialCount(){
    if(!socialUser||document.hidden)return;
    if(socialBusy){socialPending=true;return;}
    const id=socialUser;socialBusy=true;
    try{
      const c=await getSocialCounts(db,id);
      if(id===socialUser){
        if(c.notifications!==null&&c.mail!==null){
          socialCount=c.notifications+c.mail;copyBadges();
        }
        await bell.refresh(id,c);
      }
    }catch(error){
      console.warn('TBB notification refresh unavailable:',error?.message||error);
    }finally{
      socialBusy=false;
      if(socialPending){socialPending=false;queueSocialRefresh();}
    }
  }
  function stopSocialLive(){
    const previous=socialChannel;
    socialChannel=null;
    if(previous)void db.removeChannel(previous).catch(()=>{});
    if(socialDebounce!==null)clearTimeout(socialDebounce);
    socialDebounce=null;
    socialPending=false;
  }
  function startSocialLive(){
    if(!socialUser||socialChannel)return;
    const id=socialUser;
    try{
      const channel=db.channel('tbb-bell-'+id+'-'+(++socialChannelSerial));
      socialChannel=channel;
      for(const topic of [id,'announcements']){
        for(const event of ['INSERT','UPDATE']){
          channel.on('postgres_changes',{
            event,schema:'public',table:'tbb_bell_refresh_signals',
            filter:'topic=eq.'+topic
          },()=>{
            if(socialUser===id&&socialChannel===channel)queueSocialRefresh();
          });
        }
      }
      channel.subscribe(state=>{
        if(socialUser!==id||socialChannel!==channel)return;
        if(state==='SUBSCRIBED')queueSocialRefresh();
        // Supabase reconnects automatically; polling covers disconnects.
      });
    }catch(error){
      stopSocialLive();
      console.warn('TBB live bell unavailable; polling remains active.');
    }
  }
  function setSocialUser(id){
    if(socialUser!==id){
      stopSocialLive();
      socialUser=id;
      socialCount=null;
      account.querySelectorAll('.badge').forEach(b=>b.remove());
    }
    bell.setUser(id);
    if(id)startSocialLive();
  }
  const startSocialTimer=()=>{
    if(socialTimer===null)socialTimer=setInterval(refreshSocialCount,25000);
  };
  document.addEventListener('visibilitychange',()=>{
    if(!document.hidden){startSocialLive();queueSocialRefresh();}
  });
  window.addEventListener('focus',queueSocialRefresh);
  window.addEventListener('online',()=>{startSocialLive();queueSocialRefresh();});
  window.addEventListener('storage',e=>{
    if(socialUser&&e.key==='tbb-notifications-announcement-seen-v1:'+socialUser)
      queueSocialRefresh();
  });
  window.addEventListener('pagehide',()=>{
    clearInterval(socialTimer);socialTimer=null;stopSocialLive();
  });
  window.addEventListener('pageshow',()=>{
    startSocialTimer();startSocialLive();queueSocialRefresh();
  });
  startSocialTimer();

  setAccount({ signedIn:false });
  let sequence = 0;
  async function refreshAccount() {
    const version = ++sequence;
    let signedIn = false;
    try {
      const { data, error } = await db.auth.getSession();
      if (error) throw error;
      signedIn = Boolean(data?.session);
      if (version !== sequence) return;
      if (!signedIn) {
        setSocialUser(null);
        if (version === sequence) setAccount({ signedIn:false });
        return;
      }
      const access = await getAccess();
      if (version !== sequence) return;
      if (!access.user || access.status !== 'approved') {
        setSocialUser(null);
        setAccount({ signedIn:true, approved:false });
        return;
      }
      setSocialUser(access.user.id);
      setAccount({ signedIn:true, approved:true, admin:access.admin });
      void refreshSocialCount();
      // These optional routes are exposed only if their own existing checks pass.
      const [golden, staff] = await Promise.allSettled([
        db.rpc('tbb_can_access_golden'),
        db.rpc('tbb_is_staff_moderator'),
      ]);
      if (version === sequence) setAccount({
        signedIn:true, approved:true, admin:access.admin,
        golden:golden.status === 'fulfilled' && !golden.value.error && golden.value.data === true,
        staff:staff.status === 'fulfilled' && !staff.value.error && staff.value.data === true,
      });
    } catch {
      if (version !== sequence) return;
      setSocialUser(null);
      setAccount({ signedIn, approved:false });
      if (signedIn) showStatus('Account access could not be verified. Refresh to try again.');
    }
  }
  // Do not await Supabase calls inside its auth-state callback.
  db.auth.onAuthStateChange(event => {
    if (['SIGNED_IN','SIGNED_OUT','USER_UPDATED'].includes(event))
      setTimeout(refreshAccount, 0);
  });
  void refreshAccount();
  document.documentElement.classList.add('tbb-nav-ready');
}

updateSiteFooter();
const host = document.querySelector('tbb-site-nav');
if (document.documentElement.hasAttribute('data-tbb-social-frame')) document.documentElement.classList.add('tbb-nav-ready');
else if (host && !host.shadowRoot) mount(host);
