import {db,getAccess} from './auth.js';
const $=id=>document.getElementById(id);
const make=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
const columns='slot,label,title,detail,artwork_url,button_label,button_url,rating,card_type,enabled';
const TABLE='tbb_home_shelf_cards';
export function safeShelfUrl(raw,image=false){
 const value=String(raw||'').trim();
 if(!value||value.length>2000||/\s/.test(value))return '';
 if(image&&/^assets\/(?:images|bookcovers)\/[\w./%-]+$/i.test(value)&&!value.includes('..')&&!/%2e|%2f|%5c/i.test(value))return value;
 if(!image&&/^[\w-]+\.html(?:[?#][^\s]*)?$/i.test(value))return value;
 try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password?u.href:''}catch{return ''}
}
export function renderShelfCard(row,{preview=false}={}){
 const card=make('article',undefined,'book-feature-card'+(row.card_type==='event'?' event-feature-mini':''));
 const cover=make('div',undefined,'book-cover-wrap');
 let src=safeShelfUrl(row.artwork_url,true);
 const placeholder=()=>cover.replaceChildren(make('span','♡','shelf-art-placeholder'));
 if(src){const img=make('img');img.src=src;img.alt=row.title;img.loading='lazy';img.referrerPolicy='no-referrer';img.onerror=placeholder;cover.append(img)}else placeholder();
 const content=make('div',undefined,'book-feature-content');
 content.append(make('span',row.label,'card-label'),make('h3',row.title));
 if(row.detail)content.append(make('p',row.detail,row.card_type==='event'?'event-mini-date':'book-author'));
 const stars=Number(row.rating);
 if(Number.isInteger(stars)&&stars>0&&stars<=5){
   const rating=make('div',undefined,'book-rating');rating.setAttribute('aria-label',stars+' out of 5 stars');
   for(let i=0;i<5;i++)rating.append(make('i',undefined,(i<stars?'fa-solid':'fa-regular')+' fa-star'));
   content.append(rating);
 }
 const url=safeShelfUrl(row.button_url);
 if(row.button_label&&url){
   const link=make(preview?'span':'a',row.button_label,'card-btn');
   if(!preview){link.href=url;if(url.startsWith('https://')){link.target='_blank';link.rel='noopener noreferrer';}}
   link.append(make('i',undefined,'fa-solid fa-arrow-right'));content.append(link);
 }
 card.append(cover,content);return card;
}
async function publicShelves(){
 const grid=$('homeShelfCards');if(!grid)return;
 try{
  const {data,error}=await db.from(TABLE).select(columns).eq('enabled',true).order('slot');
  if(error)throw error;
  grid.replaceChildren(...(data||[]).map(row=>renderShelfCard(row)));
  if(!data?.length){const section=grid.closest('section');if(section)section.hidden=true;}
 }catch(e){console.warn('Homepage shelves unavailable; showing built-in cards.',e.message);}
}
const specs=[
 ['label','Card label',80],['title','Book / event title',160],['detail','Author, date or subtitle',200],
 ['artwork_url','Cover / artwork image link',2000],['button_label','Button text',80],['button_url','Button destination',2000]
];
let mounted=false;
function editor(row,report){
 const form=make('form',undefined,'home-shelf-editor');
 const heading=make('h3','Card '+row.slot+' · '+row.title);
 const preview=make('div',undefined,'home-shelf-preview');
 const fields=make('div',undefined,'home-shelf-fields');
 const inputs={};
 for(const [key,label,max] of specs){
  const wrap=make('label',label),input=make('input');input.type='text';input.name=key;input.maxLength=max;input.value=row[key]||'';
  input.required=key==='label'||key==='title';wrap.append(input);fields.append(wrap);inputs[key]=input;
 }
 const typeLabel=make('label','Card style'),type=make('select');type.append(new Option('Book','book'),new Option('Event / readathon','event'));type.value=row.card_type;typeLabel.append(type);fields.append(typeLabel);
 const ratingLabel=make('label','Star rating (optional)'),rating=make('select');for(let i=0;i<=5;i++)rating.append(new Option(i?i+' stars':'No stars',String(i)));rating.value=String(row.rating);ratingLabel.append(rating);fields.append(ratingLabel);
 const enabledLabel=make('label',undefined,'home-shelf-enabled'),enabled=make('input');enabled.type='checkbox';enabled.checked=row.enabled;enabledLabel.append(enabled,make('span','Show on homepage'));
 const save=make('button','Save card');save.type='submit';
 const local=make('p',undefined,'hq-small');local.setAttribute('role','status');
 const read=()=>({...Object.fromEntries(specs.map(([key])=>[key,inputs[key].value.trim()])),card_type:type.value,rating:Number(rating.value),enabled:enabled.checked});
 const draw=()=>preview.replaceChildren(renderShelfCard({...read(),slot:row.slot},{preview:true}));
 form.append(heading,preview,fields,enabledLabel,save,local);draw();
 // Artwork preview refreshes after completed input rather than fetching on every keystroke.
 form.addEventListener('change',draw);
 form.addEventListener('submit',async e=>{
  e.preventDefault();if(save.disabled||!form.reportValidity())return;
  const payload=read();
  if(!payload.title||!payload.label){local.textContent='A label and title are required.';return;}
  if(payload.artwork_url&&!safeShelfUrl(payload.artwork_url,true)){local.textContent='Use a public HTTPS image link or a local assets/bookcovers or assets/images path.';return;}
  if((payload.button_label||payload.button_url)&&(!payload.button_label||!safeShelfUrl(payload.button_url))){local.textContent='Enter both button text and a valid HTTPS or website page link, or leave both blank.';return;}
  save.disabled=true;local.textContent='Saving…';
  try{
   const access=await getAccess();if(!access?.admin||access.status!=='approved')throw Error('Approved admin access required.');
   const {data,error}=await db.from(TABLE).update(payload).eq('slot',row.slot).select('slot').maybeSingle();
   if(error)throw error;if(!data)throw Error('No card saved. Check permissions.');
   heading.textContent='Card '+row.slot+' · '+payload.title;draw();local.textContent='Saved! Refresh Home to see your changes.';report('Card '+row.slot+' saved.');
  }catch(err){local.textContent=err.message||'Could not save this card.';}finally{save.disabled=false;}
 });
 return form;
}
export async function initHomeShelfStudio(){
 const list=$('homeShelfStudioCards'),status=$('homeShelfStudioStatus'),reload=$('homeShelfStudioReload');
 if(!list||mounted)return;mounted=true;
 const report=text=>{status.textContent=text};
 async function load(){
  reload.disabled=true;report('Loading shelf cards…');
  try{
   const access=await getAccess();if(!access?.admin||access.status!=='approved')throw Error('Approved admin access required.');
   const {data,error}=await db.from(TABLE).select(columns).order('slot');if(error)throw error;
   list.replaceChildren(...(data||[]).map(row=>editor(row,report)));
   report(data?.length?'Edit any of the four cards, then save individually.':'No cards installed. Run the shelf card SQL.');
  }catch(e){report(e.message||'Could not load shelf cards.');}finally{reload.disabled=false;}
 }
 reload.onclick=()=>{if(confirm('Reload saved cards and discard unsaved edits?'))void load();};
 await load();
}
void publicShelves();
