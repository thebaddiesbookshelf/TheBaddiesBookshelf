// Layout only: existing forms and data containers are moved, never recreated.
// The caller must verify its existing member/admin access before mounting.
const byId = id => document.getElementById(id);
const node = (tag, text, className) => {
  const el = document.createElement(tag);
  if (text) el.textContent = text;
  if (className) el.className = className;
  return el;
};
const anchor = (text, href, className) => {
  const el = node('a', text, className);
  el.href = href;
  return el;
};
const button = (text, className) => {
  const el = node('button', text, className);
  el.type = 'button';
  return el;
};
const hash = () => {
  try { return decodeURIComponent(location.hash.slice(1)); } catch { return ''; }
};
const target = href => href.startsWith('#') ? href.slice(1) : null;

export function revealEditor(id) {
  const el = byId(id);
  const details = el?.closest('details.workspace-editor');
  if (details) details.open = true;
}

function collapseEditor(formId, label) {
  const form = byId(formId);
  if (!form || form.closest('details.workspace-editor')) return;
  const details = node('details', '', 'workspace-editor');
  const summary = node('summary', label);
  form.before(details);
  details.append(summary, form);
}

// Each navigation link resolves to a single owning panel. All old #deep links,
// including one targeting a nested editor, continue to open that panel.
function panelRouter({ main, panels, defaultId, onSelect }) {
  const panelSet = new Set(panels);
  let active = null;
  function resolve(id) {
    const el = byId(id);
    if (!el) return null;
    return panels.find(panel => panel === el || panel.contains(el)) || null;
  }
  function activate(id, { scroll = false } = {}) {
    const panel = resolve(id) || resolve(defaultId);
    if (!panelSet.has(panel)) return;
    for (const p of panels) p.hidden = p !== panel;
    active = panel.id;
    onSelect(active);
    if (scroll) {
      const el = byId(id);
      if (el && panel.contains(el) && el !== panel) {
        const editor = el.closest('details.workspace-editor');
        if (editor) editor.open = true;
        requestAnimationFrame(() => el.scrollIntoView({block:'start'}));
      } else {
        window.scrollTo({top:0, behavior:'instant'});
      }
    }
  }
  function navigate(id) {
    if (hash() !== id) history.pushState(null, '', '#' + encodeURIComponent(id));
    activate(id, { scroll:true });
  }
  main.addEventListener('click', e => {
    const a = e.target.closest('a[href^="#"]');
    if (!a || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.button !== 0) return;
    const id = target(a.getAttribute('href'));
    if (!resolve(id)) return;
    e.preventDefault();
    navigate(id);
  });
  window.addEventListener('hashchange', () => activate(hash(), {scroll:true}));
  window.addEventListener('popstate', () => activate(hash(), {scroll:true}));
  return { start:() => activate(hash() || defaultId, {scroll:Boolean(hash())}), navigate, get active(){return active;} };
}

const adminGroups = [
  { label:'Control Room', icon:'⌂', links:[['Overview','#controlRoom']] },
  { label:'Members', icon:'♙', links:[['Guest List','#memberships'],['Role Desk','#roleDesk'],['Staff Desk','#staffDesk'],['Team Studio','#teamStudio']] },
  { label:'Book Vault', icon:'▤', links:[['Library Management','#libraryManagement'],['Book Entry Studio','#bookEditor'],['Cover Closet','#coverCloset'],['Audiobook Studio','#audiobookStudio'],['Tag Studio','#tagStudio'],['CSV Import Studio','#csvImportStudio']] },
  { label:'Activities', icon:'◈', links:[['Activities Studio','#activitiesStudio'],['Activity Launch Controls','#activityLaunchDesk'],['Event Studio','#eventStudio'],['Challenge Design Studio','#challengeDesignStudio'],['Fred’s Mission Control','#brlMissionControl']] },
  { label:'Moderation', icon:'◫', links:[['Moderation Desk','#moderationSuite']] },
  { label:'Communications', icon:'✉', links:[['Baddie Post','#baddiePost'],['Pink Press','#pinkPressStudio']] },
  { label:'Creative Studio', icon:'✦', links:[['Emoji Vault','#emojiVault'],['Homepage Studio','#homepageStudio']] },
  { label:'Headquarters', icon:'⚙', links:[['Doll HQ Shortcuts','#headquarters'],['Site Maintenance','#maintenanceControl'],['Discord Hub & Rewards','#discordRewardsDesk'],['My Vanity','member.html']] },
];

export function mountAdminWorkspace({ onPanel } = {}) {
  const main = document.querySelector('main.admin-shell');
  if (!main || main.classList.contains('workspace-ready')) return;
  const header = main.querySelector('header.admin-card');
  const panels = [...main.querySelectorAll(':scope > section.admin-card')];
  const expected = adminGroups.flatMap(g => g.links.map(([,href]) => target(href))).filter(Boolean);
  if (!header || expected.some(id => !panels.some(p => p.id === id))) return;

  const layout = node('div', '', 'hq-workspace');
  const sidebar = node('aside', '', 'hq-sidebar');
  sidebar.setAttribute('aria-label','Admin tools');
  const sidebarHead = node('div', '', 'hq-sidebar-head');
  const sidebarTitle = node('strong','Doll Headquarters', 'workspace-label');
  const toggle = button('☰', 'hq-sidebar-toggle');
  toggle.setAttribute('aria-label','Toggle admin navigation');
  toggle.setAttribute('aria-controls','hqWorkspaceNav');
  toggle.setAttribute('aria-expanded','true');
  sidebarHead.append(sidebarTitle,toggle);
  const nav = node('nav','','hq-workspace-nav');
  nav.id = 'hqWorkspaceNav';
  nav.setAttribute('aria-label','Doll Headquarters workspaces');
  const content = node('div','','hq-workspace-content');
  const context = node('div','','hq-workspace-context');
  const groupName = node('span','Control Room','workspace-context-group');
  const panelName = node('strong','Overview');
  context.append(groupName,node('span','/','workspace-context-slash'),panelName);
  content.append(context,...panels);

  const groupNodes = new Map();
  let router;
  const media = matchMedia('(max-width: 760px)');
  const sidebarState = () => toggle.setAttribute('aria-expanded',String(!layout.classList.contains(media.matches?'mobile-closed':'sidebar-collapsed')));
  function setGroup(group, expand) {
    const entry = groupNodes.get(group);
    entry.button.setAttribute('aria-expanded',String(expand));
    entry.links.hidden = !expand;
  }
  for (const [index, group] of adminGroups.entries()) {
    const item = node('div','','hq-nav-group');
    const groupButton = button('', 'hq-group-btn');
    groupButton.setAttribute('aria-label', group.label);
    groupButton.setAttribute('aria-controls','hq-submenu-' + index);
    const icon = node('span',group.icon,'hq-group-icon');
    icon.setAttribute('aria-hidden','true');
    groupButton.append(icon,node('span',group.label,'workspace-label'));
    const chevron = node('span','⌄','hq-chevron');
    chevron.setAttribute('aria-hidden','true');
    groupButton.append(chevron);
    const links = node('div','','hq-submenu');
    links.id = 'hq-submenu-' + index;
    for (const [label, href] of group.links) {
      links.append(anchor(label, href,'hq-submenu-link'));
    }
    item.append(groupButton,links);
    nav.append(item);
    groupNodes.set(group,{button:groupButton,links});
    setGroup(group,false);
    groupButton.addEventListener('click',() => {
      if (layout.classList.contains('sidebar-collapsed')) {
        layout.classList.remove('sidebar-collapsed');
        sidebarState();
      }
      const first = group.links.find(([,href])=>target(href));
      const selected = group.links.some(([,href])=>target(href)===router.active);
      if (selected) {
        setGroup(group,links.hidden);
      } else if (first) {
        router.navigate(target(first[1]));
        // A mobile user may still choose another submenu before closing.
        if (media.matches) layout.classList.remove('mobile-closed');
        sidebarState();
      }
    });
  }
  sidebar.append(sidebarHead,nav);
  layout.append(sidebar,content);
  main.append(layout);
  header.querySelector('.hq-nav')?.setAttribute('hidden','');
  header.querySelector('#logout')?.setAttribute('hidden','');
  const oldTitle = header.querySelector('h1');
  if (oldTitle) oldTitle.textContent = 'Doll Headquarters';

  function syncWidth() {
    layout.classList.toggle('mobile-closed',media.matches);
    if (media.matches) layout.classList.remove('sidebar-collapsed');
    sidebarState();
  }
  media.addEventListener('change',syncWidth);
  syncWidth();
  toggle.addEventListener('click',() => {
    layout.classList.toggle(media.matches?'mobile-closed':'sidebar-collapsed');
    sidebarState();
  });
  nav.addEventListener('click',e => {
    if (e.target.closest('a') && media.matches) {
      layout.classList.add('mobile-closed');
      sidebarState();
    }
  });
  const initialized = new Set();
  router = panelRouter({
    main, panels, defaultId:'controlRoom',
    onSelect(id) {
      for (const group of adminGroups) {
        const row = groupNodes.get(group);
        const activeLink = group.links.find(([,href])=>target(href)===id);
        row.button.classList.toggle('selected',Boolean(activeLink));
        setGroup(group,Boolean(activeLink));
        for (const a of row.links.querySelectorAll('a')) {
          if (target(a.getAttribute('href'))===id) a.setAttribute('aria-current','page');
          else a.removeAttribute('aria-current');
        }
        if (activeLink) {
          groupName.textContent = group.label;
          panelName.textContent = activeLink[0];
          if (media.matches) sidebarTitle.textContent = activeLink[0];
          else sidebarTitle.textContent = 'Doll Headquarters';
        }
      }
      if (!initialized.has(id)) {
        initialized.add(id);
        onPanel?.(id);
      }
    },
  });
  // These existing forms keep their inputs, save handlers, status elements and
  // unsaved values. Editing a record calls revealEditor() to open the form.
  collapseEditor('activityForm','Create or edit activity');
  collapseEditor('postAnnouncementForm','Create or edit announcement');
  collapseEditor('postMailForm','Compose a private message');
  collapseEditor('emojiUploadForm','Upload a custom reaction');
  main.classList.add('workspace-ready');
  router.start();
}

const memberGroups = [
  { label:'Overview', links:[['Overview','#campus']] },
  { label:'Profile & Library Card', links:[['Library Card','#libraryCard'],['Baddie Era','#baddieEra']] },
  { label:'Shared Pages', links:[['Shared Pages','#sharedPagesLanding'],['Between Her Pages','#vanityDiarySection'],['Words Worth Keeping','#vanityQuoteSection'],['Her Written World','#vanityWritingSection']] },
  { label:'The Baddie Vault™', links:[['The Baddie Vault','#discordConnection']] },
  { label:'Settings', links:[['Settings','#vanitySettingsLanding'],['Friendship Preferences','#friendshipPreferences'],['Profile Privacy','#profilePrivacy']] },
  { label:'Baddie Post', links:[['Announcements','#baddiePost']] },
];

function shortcut(title, text, links, icon) {
  const card = node('article','','panel vanity-quick-tile');
  const titleRow = node('div','','vanity-tile-title');
  const decor = node('span',icon,'vanity-tile-icon');
  decor.setAttribute('aria-hidden','true');
  titleRow.append(decor,node('h3',title));
  card.append(titleRow,node('p',text,'muted'));
  const actions = node('div','','vanity-tile-actions');
  for (const [label, href] of links) actions.append(anchor(label,href,'vanity-quick-link'));
  card.append(actions);
  return card;
}

function buildVanityOverview(campus) {
  const grid = campus.querySelector('.dashboard-grid');
  const golden = byId('goldenShelfCard');
  if (!grid || !golden) return null;
  const mini = node('article','','panel vanity-quick-tile vanity-profile-tile');
  const identity = node('div','','vanity-mini-identity');
  const avatar = node('img');
  avatar.alt = '';
  avatar.hidden = true;
  const fallback = node('span','✦','vanity-mini-avatar');
  const words = node('div');
  const name = node('p','Your Baddie Name','muted');
  const username = node('p','@username','muted');
  words.append(node('h3','My Library Card™'),name,username);
  name.className='vanity-overview-real-name';
  identity.append(avatar,fallback,words);
  mini.append(identity,node('p','My reader identity, favorites and personal profile.','muted'));
  const profileActions = node('div','','vanity-tile-actions');
  profileActions.append(anchor('View / edit library card','#libraryCard','vanity-quick-link'),anchor('My Profile','baddie-profile.html','vanity-quick-link'));
  mini.append(profileActions);
  const updateMini = () => {
    name.textContent = byId('cardName')?.textContent || 'Your Baddie Name';
    username.textContent = byId('cardUsername')?.textContent || '@username';
    const src = byId('avatarPreview')?.getAttribute('src');
    avatar.hidden = !src;
    fallback.hidden = Boolean(src);
    if (src) avatar.src = src;
    else avatar.removeAttribute('src');
  };
  for (const id of ['cardName','cardUsername','avatarPreview']) {
    const source = byId(id);
    if (source) new MutationObserver(updateMini).observe(source,{attributes:true,childList:true,characterData:true,subtree:true});
  }
  updateMini();
  const bookshelf = shortcut('My Bookshelf™','Your reads, shelves, tags and journal.',[
    ['Open My Bookshelf','bookshelf.html'],['Explore Book Vault','library.html'],
  ],'▤');
  const social = shortcut('Social Hubs','Find your people and catch up with the Baddies.',[
    ['My Besties','friends.html'],['Vanity Mail','vanity-mail.html'],['Find Baddies','baddie-directory.html'],
    ['Cover Story','cover-story.html'],['The Commons','commons.html'],['Pink Press','pink-press.html'],
  ],'✉');
  // Preserve the existing unread counters in the new dashboard links.
  const mailLink = social.querySelector('a[href="vanity-mail.html"]');
  const bestiesLink = social.querySelector('a[href="friends.html"]');
  const oldMailLink = byId('vanityMailNav');
  const mailBadge = byId('mailUnreadBadge');
  const friendBadge = document.querySelector('[data-friend-notification-badge]');
  if (mailLink && mailBadge) mailLink.append(mailBadge);
  if (bestiesLink && friendBadge) bestiesLink.append(friendBadge);
  if (mailLink && oldMailLink) {
    const syncLabel = () => mailLink.setAttribute('aria-label',oldMailLink.getAttribute('aria-label') || 'Vanity Mail inbox');
    new MutationObserver(syncLabel).observe(oldMailLink,{attributes:true,attributeFilter:['aria-label']});
    syncLabel();
  }
  const league = shortcut('Baddie Reading League','Your season tools, all together.',[],'🏆');
  const details = node('details','','vanity-league-links');
  details.append(node('summary','Open Reading League'));
  const leagueLinks = node('div','','vanity-league-grid');
  for (const [label,href] of [
    ['Reading Reports','brl-reading-reports.html'],
    ['Live Scoreleader','brl-scoreleader.html'],
    ['My Reading Casefile','brl-my-stats.html'],
  ]) leagueLinks.append(anchor(label,href,'vanity-quick-link'));
  details.append(leagueLinks);
  league.querySelector('.vanity-tile-actions').remove();
  league.append(details);
  const activity = shortcut('Activity Hub','Upcoming events and reading challenges.',[
    ['Explore activities','activity-hub.html'],['Request a role','role-requests.html'],
  ],'◈');
  // Keep the actual gated Golden Shelf node; its original auth check still owns
  // its hidden state. The old long description is intentionally shortened.
  golden.classList.add('vanity-quick-tile');
  const description = golden.querySelector('p');
  if (description) description.textContent = 'Your invite-only space for exclusive conversations and polls.';
  const wallet = node('article','','panel tbb-wallet vanity-rewards-overview');
  const walletHeader = node('div','','tbb-wallet-header');
  const walletTitle = node('div');
  walletTitle.append(node('h3','The Baddie Vault™'),node('p','My little stash of TBB treasures.','muted'));
  walletHeader.append(walletTitle,anchor('Open Vault →','#discordConnection','tbb-wallet-action'));
  const balances = node('div','','tbb-wallet-grid');
  for (const [label,key] of [['Bookmarks','bookmarks'],['Charms','charms'],['Trinkets','trinkets']]) {
    const tile=node('div','','tbb-wallet-tile');
    const value=node('strong','—');value.id='summary-reward-'+key;
    const tileLabel=node('span',({'bookmarks':'♧ ','charms':'♡ ','trinkets':'◇ '})[key]+label);
    tile.append(tileLabel,value);balances.append(tile);
  }
  const walletStatus=node('p','Checking your vault…','tbb-wallet-meta');walletStatus.id='summaryRewardStatus';
  const walletMeta=node('div','','wallet-meta-row');walletMeta.append(node('p','♡ Powered by The Book Fairy','tbb-wallet-meta'),walletStatus);
  wallet.append(walletHeader,balances,walletMeta);
  const archives=node('article','','panel vanity-quick-tile vanity-archive-overview');
  const archiveStatus=node('p','Checking your archives…','muted');archiveStatus.id='archivistPreviewStatus';
  const archivePreview=node('div','','archive-grid');archivePreview.id='archivistPreview';
  const archiveActions=node('div','','vanity-tile-actions');
  archiveActions.append(anchor('View all badges →','#archivistCollection','vanity-quick-link'));
  archives.append(node('h3','My Archives™'),node('p','Badges, achievements & keepsakes from The Archivist.','muted'),archiveStatus,archivePreview,archiveActions);
  const pages=shortcut('Shared Pages','My diary, saved quotes and writing space.',[
    ['Between Her Pages','#vanityDiarySection'],['Words Worth Keeping','#vanityQuoteSection'],['Her Written World','#vanityWritingSection']
  ],'✧');
  const legacy=byId('legacyTile');
  const retired=Date.now()>=Date.parse('2027-01-01T18:00:00Z');
  league.hidden=retired;
  if(legacy)legacy.hidden=!retired;
  grid.replaceChildren(wallet,mini,archives,bookshelf,social,activity,league,...(legacy?[legacy]:[]),pages,golden);
  campus.querySelector('h2').textContent = 'My Baddie Universe';
  return mini;
}

export function mountVanityWorkspace() {
  const main = document.querySelector('main.shell');
  if (!main || main.classList.contains('workspace-ready')) return;
  const panels = memberGroups.flatMap(g => g.links.map(([,href])=>byId(target(href))));
  if (panels.some(p=>!p || p.parentElement!==main)) return;
  const overview = byId('campus');
  if (!buildVanityOverview(overview)) return;

  const tabs = node('nav','','vanity-tabs');
  tabs.setAttribute('aria-label','Vanity workspaces');
  const subtabs = node('nav','','vanity-subtabs');
  subtabs.setAttribute('aria-label','Current workspace sections');
  const body = node('div','','vanity-workspace-content');
  const hero = main.querySelector('.hero');
  const originalFeature = main.querySelector('.vanity-featured');
  if (originalFeature) originalFeature.hidden = true;
  body.append(subtabs,...panels);
  main.append(tabs,body);
  for (const group of memberGroups) {
    tabs.append(anchor(group.label,group.links[0][1],'vanity-tab'));
  }

  // Keep the live card visible while making the original long edit form on-demand.
  const originalPanel = byId('profileForm')?.closest('.panel');
  if (originalPanel) {
    const editor = node('details','','workspace-editor vanity-profile-editor');
    editor.append(node('summary','Edit Library Card'));
    const customizer=node('article','','panel profile-customizer');
    customizer.append(node('h3','Personalize My Card'),node('p','Profile picture, display name, username, bio, reader type, favorites and current read.','muted'));
    originalPanel.before(customizer);
    editor.append(originalPanel);
    const era=node('div','','profile-customizer-era');
    era.append(node('h3','Choose Your Baddie Era™'),node('p','Five Baddies. Five aesthetics. One family.','muted'),anchor('Change your aesthetic','#baddieEra','vanity-quick-link'));
    customizer.append(editor,era);
  }
  if (hero) {
    hero.classList.add('vanity-compact-hero');
    const greeting=node('div','','vanity-hero-greeting');
    const mark=node('span','✧','vanity-hero-avatar');mark.setAttribute('aria-hidden','true');
    const greetingText=node('div');
    greetingText.append(node('strong','Hey, Baddie!'),node('span','Welcome home','muted'));
    greeting.append(mark,greetingText);
    hero.append(greeting);
  }
  main.classList.add('workspace-ready');
  panelRouter({
    main, panels, defaultId:'campus',
    onSelect(id) {
      const group = memberGroups.find(g=>g.links.some(([,href])=>target(href)===id));
      [...tabs.children].forEach((a,i)=>{
        if (memberGroups[i]===group) a.setAttribute('aria-current','page');
        else a.removeAttribute('aria-current');
      });
      subtabs.replaceChildren();
      subtabs.hidden = group.links.length<2 || ['libraryCard','sharedPagesLanding','vanitySettingsLanding'].includes(id);
      for (const [label,href] of group.links) {
        const a = anchor(label,href,'vanity-subtab');
        if (target(href)===id) a.setAttribute('aria-current','page');
        subtabs.append(a);
      }
    },
  }).start();
}
