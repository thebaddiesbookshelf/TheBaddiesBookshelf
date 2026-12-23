// One reusable sub-navigation. Main <tbb-site-nav> and its implementation are untouched.
export function mountActivityNav(target, active='hub'){
  if(!target)return;
  document.body.classList.add('tbb-activity-page');
  const nav=document.createElement('nav');nav.className='tbb-activity-nav';nav.setAttribute('aria-label','Activity navigation');
  for(const [id,label,href] of [['hub','Activity Hub','activity-hub.html'],['monthly','Monthly','activity-hub.html?tab=monthly'],['bimonthly','BiMonthly','activity-hub.html?tab=bimonthly'],['annual','Annual','activity-hub.html?tab=annual']]){
    const a=document.createElement('a');a.textContent=label;a.href=href;
    if(id===active){a.dataset.active='true';if(location.pathname.endsWith('activity-hub.html'))a.setAttribute('aria-current','page')}
    nav.append(a);
  }
  target.replaceChildren(nav);
}
for(const target of document.querySelectorAll('[data-activity-subnav]'))mountActivityNav(target,target.dataset.activitySubnav);
export function dateCentral(){
 const d=new Intl.DateTimeFormat('en-US',{timeZone:'America/Chicago',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
 const p=Object.fromEntries(d.map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day;
}
export function safeURL(value){try{if(!value)return '';const u=new URL(value,location.href);return ['https:','http:'].includes(u.protocol)?u.href:''}catch{return ''}}
export function activityTheme(month){
 const m=String(month).slice(5,7);
 document.body.classList.toggle('theme-celestial',m==='02');
 // January is the approved detailed treatment; later months keep the neutral storybook shell until HQ supplies themes.
 return m==='01'?'Once Upon a New Year':m==='02'?'Written in the Stars':'Monthly reading challenge';
}
