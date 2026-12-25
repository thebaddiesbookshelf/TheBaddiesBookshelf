import { db, getAccess } from './auth.js';
import { centralMonth, getScheduledTheme, monthLabel, showThemeArtwork } from './monthly-activity-themes.js';

const fields = {
  hero_description: '.hero-description',
  theme_month: '.monthly-theme-content .theme-month',
  theme_title: '.monthly-theme-content h2',
  theme_description: '.monthly-theme-content p',
};
const columns = Object.keys(fields).join(',') + ',community_count';
async function fetchContent() {
  const {data,error} = await db.from('tbb_homepage_content').select(columns).eq('id',1).maybeSingle();
  if (error) throw error;
  if (!data) throw new Error('Homepage content row is missing.');
  return data;
}

// Public text only: unchanged HTML is the fallback if migration is not installed.
async function renderHomepage() {
  try {
    const row = await fetchContent(); if(Number.isInteger(row.community_count)) document.querySelectorAll('[data-community-count]').forEach(el=>{el.textContent=(Math.floor(row.community_count / 50) * 50).toLocaleString('en-US') + '+';});
    for(const [key,selector] of Object.entries(fields)) {
      const el=document.querySelector(selector);
      if(el && typeof row[key]==='string' && row[key].trim()) el.textContent=row[key];
    }
    if(document.querySelector('.monthly-theme-content')){
      const month=centralMonth(),theme=month<'2027-01-01'?null:await getScheduledTheme(month);
      if(theme&&month===centralMonth()){
        document.querySelector('.monthly-theme-card')?.classList.toggle('january-storybook',month==='2027-01-01');
        const target=document.querySelector('.monthly-theme-content h2'),date=document.querySelector('.monthly-theme-content .theme-month'),description=document.querySelector('.monthly-theme-content p');
        const sameTitle=target?.textContent.trim().toLowerCase()===theme.title.trim().toLowerCase();
        if(target)target.textContent=theme.title;
        if(date)date.textContent=monthLabel(month);
        if(description){if(theme.description)description.textContent=theme.description;else if(!sameTitle)description.textContent='';}
        const content=document.querySelector('.monthly-theme-content');
        let artwork=document.getElementById('monthlyThemeArtwork');
        if(!artwork){artwork=document.createElement('img');artwork.id='monthlyThemeArtwork';artwork.alt='';artwork.hidden=true;if(target)target.after(artwork);else content.prepend(artwork);}
        showThemeArtwork(artwork,theme.image_url);
      }
    }
  } catch { /* The original homepage remains available. */ }
}
if(document.querySelector('.monthly-theme-content, [data-community-count]')) void renderHomepage();

export function mountHomepageEditor() {
  const form=document.getElementById('homepageContentForm');
  const status=document.getElementById('homepageContentStatus');
  const save=document.getElementById('saveHomepageContent');
  const refresh=document.getElementById('refreshHomepageContent');
  let loaded=false, busy=false;
  const setStatus=(text,error=false)=>{status.textContent=text;status.className=error?'error':'hq-small';};
  const disable=()=>{save.disabled=busy||!loaded;refresh.disabled=busy;};
  async function load() {
    if(busy) return;
    busy=true;loaded=false;disable();setStatus('Loading homepage content…');
    try {
      const row=await fetchContent();
      for(const key of Object.keys(fields)) form.elements.namedItem(key).value=row[key]??'';
      form.elements.namedItem('community_count').value=row.community_count; loaded=true;setStatus('Ready to edit. Save to publish your changes.');
    } catch(error) {setStatus('Homepage Studio is unavailable. Run the included SQL migration, then reload. '+error.message,true);}
    finally {busy=false;disable();}
  }
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if(busy||!loaded||!form.reportValidity()) return;
    busy=true;disable();setStatus('Saving…');
    try {
      const access=await getAccess();
      if(!access.user||access.status!=='approved'||!access.admin) throw new Error('Admin access is required.');
      const count=Number(form.elements.namedItem('community_count').value); if(!Number.isInteger(count)||count<0||count>2147483647) throw new Error('Enter a valid Baddie count.'); const payload={community_count:count};
      for(const key of Object.keys(fields)) payload[key]=form.elements.namedItem(key).value.trim()||null;
      const {data,error}=await db.from('tbb_homepage_content').update(payload).eq('id',1).select('id').maybeSingle();
      if(error) throw error;
      if(!data) throw new Error('No changes were saved. Check admin permissions.');
      setStatus('Saved! Reload Home to view the published text.');
    } catch(error) {setStatus(error.message||'Save failed.',true);}
    finally {busy=false;disable();}
  });
  refresh.addEventListener('click',()=>void load());
  return {load};
}
