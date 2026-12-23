// Shared social workspaces. Legacy feature routes still own their data and permissions.
export const WORKSPACES={
 storyline:{file:'my-storyline.html',title:'My Storyline™',defaultTab:'profile',tabs:[
  ['profile','My Storyline','baddie-profile.html'],
  ['cover-story','Cover Story','cover-story.html'],
  ['commons','Commons','commons.html']
 ]},
 circle:{file:'inner-circle.html',title:'The Inner Circle™',defaultTab:'besties',tabs:[
  ['besties','My Besties','friends.html'],
  ['requests','Friend Requests','friends.html'],
  ['mail','Vanity Mail','vanity-mail.html'],
  ['notifications','Notifications','friends.html'],
  ['settings','Settings','vanity-mail.html'],
  ['directory','Find Baddies','baddie-directory.html']
 ]}
};
export function workspaceTab(group,hash){
 const w=WORKSPACES[group];if(!w)throw Error('Unknown social workspace');
 const tab=String(hash||'').replace(/^#/,'');
 return w.tabs.find(t=>t[0]===tab)||w.tabs.find(t=>t[0]===w.defaultTab);
}
export function legacyDestination(input,base='https://tbb.invalid/'){
 const url=new URL(input,base),origin=new URL(base).origin;
 if(url.origin!==origin)return null;
 const page=url.pathname.split('/').pop(),params=new URLSearchParams(),hash=url.hash.slice(1);
 let group='storyline',tab='profile';
 if(page==='baddie-profile.html'){
  if(url.searchParams.get('user'))params.set('user',url.searchParams.get('user'));
 }else if(page==='cover-story.html')tab='cover-story';
 else if(page==='commons.html')tab='commons';
 else if(page==='friends.html'){
  group='circle';const view=url.searchParams.get('view')||hash;tab=['incoming','outgoing','requests'].includes(view)?'requests':view==='notifications'?'notifications':'besties';
  if(['incoming','outgoing'].includes(hash))params.set('request',hash);else if(url.searchParams.get('request')==='outgoing')params.set('request','outgoing');
 }else if(page==='vanity-mail.html'){
  group='circle';tab=(url.searchParams.get('view')||hash)==='settings'?'settings':'mail';
  if(url.searchParams.get('conversation'))params.set('conversation',url.searchParams.get('conversation'));
 }else if(page==='baddie-directory.html'){
  group='circle';tab='directory';
  if(url.searchParams.get('profile'))params.set('card',url.searchParams.get('profile'));
 }else return null;
 return WORKSPACES[group].file+(params.size?'?'+params:'')+'#'+tab;
}
export function frameSource(group,tabKey,query=''){
 const [tab,,file]=workspaceTab(group,tabKey),q=new URLSearchParams(query),p=new URLSearchParams({tbbSocial:'1',view:tab});
 if(tab==='profile'&&q.get('user'))p.set('user',q.get('user'));
 if(tab==='requests'&&q.get('request')==='outgoing')p.set('request','outgoing');
 if(tab==='mail'&&q.get('conversation'))p.set('conversation',q.get('conversation'));
 if(tab==='directory'&&q.get('card'))p.set('profile',q.get('card'));
 return file+'?'+p;
}
export function standaloneSource(group,tabKey,query=''){
 const url=new URL(frameSource(group,tabKey,query),'https://tbb.invalid/');
 url.searchParams.delete('tbbSocial');url.searchParams.set('standalone','1');
 return url.pathname.slice(1)+'?'+url.searchParams;
}
