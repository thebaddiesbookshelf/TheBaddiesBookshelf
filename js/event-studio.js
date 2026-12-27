import {db} from './auth.js';
import {icons,safeEventUrl,renderEvent,renderSpotlight} from './event-cards.js';
const $=id=>document.getElementById(id),make=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
let mounted=false,editing=null,busy=false,rows=[],previewUrl=null;
const form=()=>$('eventStudioForm'),field=n=>form().elements.namedItem(n);
function msg(text,error=false){const el=$('eventStudioStatus');el.textContent=text;el.className=error?'error':'notice'}
function rowFromForm(){
  return {title:field('title').value.trim(),category:field('category').value.trim(),date_label:field('date_label').value.trim(),description:field('description').value.trim(),tags:field('tags').value.split(',').map(t=>t.trim()).filter(Boolean).slice(0,12),image_url:field('image_url').value.trim()||null,button_label:field('button_label').value.trim()||null,button_url:field('button_url').value.trim()||null,placement:field('placement').value,published:field('published').checked,is_featured:field('placement').value==='upcoming'&&field('is_featured').checked,home_visible:field('placement').value==='upcoming'&&field('home_visible').checked,sort_order:Number(field('sort_order').value),home_order:Number(field('home_order').value),icon:field('icon').value};
}
function preview(){
  const r=rowFromForm();r.title||='Event title';r.category||='Community event';r.date_label||='Event date';r.description||='A little something to look forward to…';
  const box=$('eventStudioPreview');box.replaceChildren(r.placement==='spotlight'?renderSpotlight(r):renderEvent(r,r.placement));
  if(previewUrl){URL.revokeObjectURL(previewUrl);previewUrl=null}
  const file=field('artwork').files?.[0];
  if(file){previewUrl=URL.createObjectURL(file);const img=box.querySelector('.event-art img,.highlight-image img,.event-spotlight-art img')||make('img');img.src=previewUrl;img.alt='Selected artwork';if(!img.isConnected){const art=box.querySelector('.event-art,.highlight-image,.event-spotlight-art');if(art)art.replaceChildren(img)}}
}
function clear(){editing=null;form().reset();field('sort_order').value='10';field('home_order').value='10';$('eventStudioSave').textContent='Save event';$('eventStudioCurrent').textContent='New event';preview()}
function edit(item){editing=item;for(const key of Object.keys(item)){const e=field(key);if(!e)continue;if(e.type==='checkbox')e.checked=Boolean(item[key]);else if(key==='tags')e.value=(item.tags||[]).join(', ');else e.value=item[key]??''}
  field('artwork').value='';$('eventStudioCurrent').textContent='Editing: '+item.title;$('eventStudioSave').textContent='Update event';preview();form().scrollIntoView({behavior:'smooth',block:'start'});
}
function action(label,fn){const b=make('button',label);b.type='button';b.onclick=fn;return b}
async function load(){
  const list=$('eventStudioList');list.replaceChildren(make('p','Loading event cards…'));
  try{
    const {data,error}=await db.from('tbb_event_cards').select('*').order('sort_order',{ascending:true}).order('title');if(error)throw error;
    rows=data||[];list.replaceChildren();
    const filter=$('eventStudioFilter').value;
    const display=rows.filter(r=>filter==='all'||(filter==='draft'?!r.published:r.placement===filter));
    if(!display.length)list.append(make('p','No cards in this view.'));
    for(const item of display){
      const card=make('article',undefined,'item tbb-event-admin-card');
      const locations=make('div',undefined,'tbb-event-card-meta');
      function chip(label,kind,hint){const n=make('span',label,'tbb-event-page-chip '+kind);if(hint)n.title=hint;locations.append(n);}
      if(item.published){
        chip('Events','is-events','Visible on the Events page');
        if(item.placement==='upcoming'&&item.home_visible)chip('Home','is-home','Also visible on the homepage');
      }else{
        chip('Draft','is-draft','Unpublished — not visible on public pages');
      }
      if(item.is_featured&&item.placement==='upcoming')chip('Featured','is-featured','Featured event placement');
      const placement={upcoming:'Upcoming',past:'Past highlight',spotlight:'Monthly spotlight'}[item.placement]||item.placement;
      locations.append(make('span',placement,'tbb-event-placement-label'));
      card.append(locations);
      const display=make('div',undefined,'tbb-event-preview');display.append(item.placement==='spotlight'?renderSpotlight(item):renderEvent(item,item.placement));
      display.querySelectorAll('a').forEach(a=>{a.removeAttribute('href');a.setAttribute('aria-disabled','true')});card.append(display);
      const actions=make('div',undefined,'hq-item-actions');actions.append(action('Edit / replace',()=>edit(item)));
      actions.append(action(item.published?'Unpublish':'Publish',async()=>{if(item.published&&!confirm('Hide this event from the public pages?'))return;const {error}=await db.from('tbb_event_cards').update({published:!item.published}).eq('id',item.id);if(error)msg(error.message,true);else{if(editing?.id===item.id)clear();await load()}}));
      actions.append(action('Delete',async()=>{if(!confirm('Permanently delete “'+item.title+'”?'))return;const {data,error}=await db.from('tbb_event_cards').delete().eq('id',item.id).select('id');if(error||!data?.length)msg(error?.message||'Delete not allowed.',true);else{if(editing?.id===item.id)clear();await load()}}));
      card.append(actions);list.append(card);
    }
  }catch(e){list.replaceChildren(make('p','Event cards could not be loaded: '+(e.message||'Unknown error')+'. Check that the Event Studio SQL has been applied, then refresh.','error'))}
}
async function save(e){
  e.preventDefault();if(busy)return;
  const row=rowFromForm(),file=field('artwork').files?.[0];
  if(!row.title||!row.date_label||!row.description||!row.category)return msg('Title, category, dates and description are required.',true);
  if(row.image_url&&!safeEventUrl(row.image_url,{image:true}))return msg('Use an HTTPS image link or existing assets/images path.',true);
  if(row.button_url&&!safeEventUrl(row.button_url))return msg('Use an HTTPS link or a local .html page.',true);
  if(row.button_url&&!row.button_label)return msg('Add a button label for the link.',true);
  if(file&&!['image/png','image/jpeg','image/webp','image/gif'].includes(file.type))return msg('Choose PNG, JPEG, WebP or GIF.',true);
  if(file&&file.size>10*1024*1024)return msg('Image must be 10 MB or smaller.',true);
  busy=true;$('eventStudioSave').disabled=true;
  try{
    if(file){
      const {data:{user},error}=await db.auth.getUser();if(error||!user)throw new Error('Sign in as an admin first.');
      const ext={'image/png':'png','image/jpeg':'jpg','image/webp':'webp','image/gif':'gif'}[file.type];
      const path=user.id+'/'+crypto.randomUUID()+'.'+ext;
      const upload=await db.storage.from('tbb-event-artwork').upload(path,file,{contentType:file.type,upsert:false});if(upload.error)throw upload.error;
      row.image_url=db.storage.from('tbb-event-artwork').getPublicUrl(path).data.publicUrl;
    }
    const result=editing?await db.from('tbb_event_cards').update(row).eq('id',editing.id).select('id').single():await db.from('tbb_event_cards').insert(row).select('id').single();
    if(result.error)throw result.error;
    clear();msg('Event saved! Public pages update on refresh.');await load();
  }catch(err){msg(err.message||'Save could not finish.',true)}
  finally{busy=false;$('eventStudioSave').disabled=false}
}
export function mountEventStudio(){
  if(!mounted){mounted=true;form().addEventListener('submit',save);form().addEventListener('input',preview);form().addEventListener('change',preview);
    $('eventStudioClear').onclick=clear;$('eventStudioNew').onclick=()=>{clear();form().scrollIntoView({behavior:'smooth',block:'start'})};$('eventStudioFilter').onchange=load;$('eventStudioRefresh').onclick=load;
    $('eventStudioRestore').onclick=async()=>{if(!confirm('Restore missing original October events and highlights? Existing edits are retained.'))return;const b=$('eventStudioRestore');b.disabled=true;try{const {data,error}=await db.rpc('tbb_restore_october_event_cards');if(error)throw error;await load();msg('Restored '+data+' missing cards.')}catch(e){msg(e.message||'Recovery failed',true)}finally{b.disabled=false}};
    $('eventStudioRemoveImage').onclick=()=>{field('image_url').value='';field('artwork').value='';preview()};clear();
  }
  return load();
}
