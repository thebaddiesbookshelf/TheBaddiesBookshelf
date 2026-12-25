import { db, getAccess } from './auth.js';

export const PALETTES = {
  'pink-gold':'Pink & gold',
  celestial:'Celestial violet',
  rose:'Rose romance',
  blue:'Icy blue',
  mint:'Mint garden',
  peach:'Peach glow'
};
const columns='theme_month,title,description,palette,published,updated_at,image_url';
const cache=new Map(),pending=new Map();
export function centralMonth() {
  const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/Chicago',year:'numeric',month:'2-digit'}).formatToParts(new Date());
  return parts.find(p=>p.type==='year').value+'-'+parts.find(p=>p.type==='month').value+'-01';
}
function monthKey(value) {
  const m=String(value??'').slice(0,7);
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(m)?m+'-01':null;
}
export function monthLabel(month) {
  return new Date(month+'T12:00:00Z').toLocaleDateString('en-US',{month:'long',year:'numeric',timeZone:'UTC'});
}
export async function getScheduledTheme(month=centralMonth()) {
  const key=monthKey(month);
  if(!key)return null;
  const prior=cache.get(key);
  if(prior&&Date.now()-prior.at<60000)return prior.row;
  if(pending.has(key))return pending.get(key);
  const request=(async()=>{
    try {
      const {data,error}=await db.from('tbb_monthly_activity_themes').select(columns).eq('theme_month',key).eq('published',true).maybeSingle();
      if(error)throw error;
      const row=data&&Object.hasOwn(PALETTES,data.palette)?data:null;
      cache.set(key,{row,at:Date.now()});return row;
    }catch {
      // The pre-existing activity remains usable if this migration is not installed or the connection fails.
      cache.set(key,{row:prior?.row??null,at:Date.now()});return prior?.row??null;
    }
  })();
  pending.set(key,request);
  try{return await request;}finally{pending.delete(key)}
}
function setPalette(palette) {
  document.body.dataset.monthTheme=Object.hasOwn(PALETTES,palette)?palette:'pink-gold';
}
export function applyBoardTheme(month,target,fallback) {
  const key=monthKey(month);
  if(!key||!target)return fallback;
  const prior=cache.get(key);
  const row=prior?.row;
  setPalette(row?.palette??'pink-gold');
  target.dataset.themeMonth=key;
  if(!prior||Date.now()-prior.at>=60000) {
    void getScheduledTheme(key).then(next=>{
      if(target.dataset.themeMonth!==key)return;
      setPalette(next?.palette??'pink-gold');
      target.textContent=next?.title??fallback;
    });
  }
  return row?.title??fallback;
}
export async function showMonthlyHubTheme(target) {
  if(!target)return;
  const key=centralMonth(),row=await getScheduledTheme(key);
  if(row&&key===centralMonth())target.textContent=row.title+' · '+monthLabel(key);
}

// Only direct HTTPS URLs are accepted. No HTML or credentials are inserted.
export function themeImageURL(value) {
  const raw=String(value??'').trim();
  if(!raw||raw.length>2000||/\s/.test(raw))return '';
  try{
    const url=new URL(raw);
    return url.protocol==='https:'&&!url.username&&!url.password&&url.href.length<=2000?url.href:'';
  }catch{return ''}
}
export function showThemeArtwork(img,value,status=null) {
  if(!img)return;
  const url=themeImageURL(value),raw=String(value??'').trim();
  if(!url){
    img.hidden=true;img.removeAttribute('src');delete img.dataset.artworkUrl;
    if(status)status.textContent=raw?'Enter a valid HTTPS image URL.':'';
    return;
  }
  if(img.dataset.artworkUrl===url)return;
  img.dataset.artworkUrl=url;img.hidden=true;
  if(status)status.textContent='Loading image…';
  img.referrerPolicy='no-referrer';
  img.onload=()=>{if(img.dataset.artworkUrl===url){img.hidden=false;if(status)status.textContent='Image preview ready.'}};
  img.onerror=()=>{if(img.dataset.artworkUrl===url){img.hidden=true;if(status)status.textContent='Image could not load. Check that the link points to a publicly accessible image.'}};
  img.src=url;
}
let editor;
export function mountMonthlyThemeStudio() {
  if(editor)return editor.load();
  const form=document.getElementById('monthlyThemeForm');
  if(!form)return;
  const month=form.elements.namedItem('month'),title=form.elements.namedItem('title'),description=form.elements.namedItem('description'),palette=form.elements.namedItem('palette'),published=form.elements.namedItem('published'),image=form.elements.namedItem('image_url');
  const status=document.getElementById('monthlyThemeStatus'),preview=document.getElementById('monthlyThemePreview'),save=document.getElementById('monthlyThemeSave'),reload=document.getElementById('monthlyThemeLoad');
  let activeMonth=null,busy=false,previewTimer;
  month.value=(centralMonth()<'2027-01-01'?'2027-01-01':centralMonth()).slice(0,7);
  const report=(message,error=false)=>{status.textContent=message;status.classList.toggle('error',error)};
  function updatePreview(){
    preview.dataset.monthTheme=palette.value;
    preview.querySelector('strong').textContent=title.value.trim()||'Your monthly theme';
    preview.querySelector('span').textContent=description.value.trim()||'Theme preview';
    showThemeArtwork(document.getElementById('monthlyThemeImagePreview'),image.value,document.getElementById('monthlyThemeImageStatus'));
  }
  function controls(){
    month.disabled=busy;reload.disabled=busy;save.disabled=busy||activeMonth!==monthKey(month.value);
    for(const field of [title,description,palette,published,image])field.disabled=busy||!activeMonth;
  }
  async function load(){
    if(busy)return;
    const key=monthKey(month.value);
    activeMonth=null;
    if(!key){controls();report('Choose a valid month.',true);return;}
    busy=true;controls();report('Loading selected month…');
    try {
      const access=await getAccess();
      if(!access.user||access.status!=='approved'||!access.admin)throw new Error('Administrator access required.');
      const {data,error}=await db.from('tbb_monthly_activity_themes').select(columns).eq('theme_month',key).maybeSingle();
      if(error)throw error;
      title.value=data?.title??'';description.value=data?.description??'';palette.value=data?.palette??'pink-gold';published.checked=data?.published??false;image.value=data?.image_url??'';activeMonth=key;
      report(data?(data.published?(key>centralMonth()?'Scheduled for '+monthLabel(key)+' (Central time).':'Published theme for '+monthLabel(key)+'.'):'Saved draft · not published.'):'New month · save as a draft or schedule publication.');
    }catch(e){report(e.message||'Could not load the month.',true)}
    finally{busy=false;controls();updatePreview()}
  }
  month.addEventListener('change',()=>{activeMonth=null;controls();void load()});
  reload.addEventListener('click',()=>void load());
  for(const e of [title,description,palette])e.addEventListener('input',updatePreview);
  image.addEventListener('input',()=>{clearTimeout(previewTimer);previewTimer=setTimeout(updatePreview,350)});
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    const key=monthKey(month.value);
    if(busy||!key||key!==activeMonth||!form.reportValidity())return;
    if(!title.value.trim()){report('Enter a theme title.',true);return;}
    const imageURL=themeImageURL(image.value);
    if(image.value.trim()&&!imageURL){report('Enter a valid HTTPS image URL or leave it blank.',true);return;}
    const row={theme_month:key,title:title.value.trim(),description:description.value.trim(),palette:palette.value,published:published.checked,image_url:imageURL,updated_at:new Date().toISOString()};
    busy=true;controls();report('Saving theme…');
    try{
      const access=await getAccess();
      if(!access.user||access.status!=='approved'||!access.admin)throw new Error('Administrator access required.');
      const {data,error}=await db.from('tbb_monthly_activity_themes').upsert(row,{onConflict:'theme_month'}).select('theme_month').single();
      if(error||!data)throw error||new Error('No theme was saved.');
      cache.delete(key);
      report(row.published?(key>centralMonth()?'Scheduled! Automatically available on the first of '+monthLabel(key)+' at midnight Central time.':'Published! Reload the matching activity to see the theme.'):'Draft saved. It will not appear to members.');
    }catch(e){report(e.message||'Save failed.',true)}
    finally{busy=false;controls();}
  });
  editor={load};return load();
}
