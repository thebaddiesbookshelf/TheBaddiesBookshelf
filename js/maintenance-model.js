export const MAINTENANCE_TABLE='tbb_site_maintenance';
export const FEATURES={
  vault:{label:'Book Vault & Media Player',pages:['library.html','listening-room.html']},
  bookshelf:{label:'Personal Bookshelf',pages:['bookshelf.html']},
  activities:{label:'Activities & reading challenges',pages:['activity-hub.html','activity-program.html','alphabet-affair.html','annual-tracker.html','az.html','bingo.html','dreambook.html','events.html','january-bingo-preview.html','readingchallenges.html']},
  social:{label:'Community & social spaces',pages:['baddie-directory.html','baddie-profile.html','commons.html','communitygallery.html','cover-story.html','friends.html','inner-circle.html','my-storyline.html','vanity-mail.html']},
  brl:{label:'Baddie Reading League',pages:['brl-my-stats.html','brl-reading-reports.html','brl-scoreleader.html']},
  discord:{label:'Discord Hub',pages:['discord-hub.html']}
};
export const DEFAULT_MESSAGE='We are behind the shelf making a little magic happen. Some features may be temporarily unavailable.';
export function pageFeature(page){return Object.keys(FEATURES).find(key=>FEATURES[key].pages.includes(page))||null;}
export function isBlocked(state,key){return state?.mode==='limited'&&Object.hasOwn(FEATURES,key)&&(state.blocked_features||[]).includes(key);}
export function statusLabel(mode){return ({live:'Live',notice:'Maintenance notice',limited:'Limited access'})[mode]||'Unknown';}
export function expectedText(value){
  if(!value)return '';
  const date=new Date(value);
  return Number.isFinite(date.getTime())?date.toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'}):'';
}
export function describe(state){
  const details=[];
  if(state?.mode==='limited'){
    const names=(state.blocked_features||[]).map(key=>FEATURES[key]?.label).filter(Boolean);
    if(names.length)details.push('Temporarily unavailable: '+names.join(' · '));
  }
  const reopening=expectedText(state?.expected_reopen_at);
  if(reopening)details.push('Expected reopening: '+reopening+' (your local time).');
  return details.join(' ');
}
