import {db,getAccess} from './auth.js';
import {isAdult,normalize} from './vault-model.js';
import {mountAudioEntry} from './vault-audio-entry.js';
import {DETAILS,TAGS,LINKS,GENRE_MAP,HEX,tagLabel,paintTag,contrast,tagKind} from './vault-tags-model.js';
const $=id=>document.getElementById(id);
const n=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e;};
const button=(text,fn)=>{const b=n('button',text);b.type='button';b.onclick=fn;return b;};
const say=(id,text,error=false)=>{$(id).textContent=text;$(id).className=error?'error':'hq-small';};
const fields=(form,name)=>form.elements.namedItem(name);
const read=(form,name)=>fields(form,name).value.trim();
const normalizeSeries=v=>String(v??'').trim().toLowerCase().replace(/\s+/g,' ');
const bookColumns='id,title,author,collection,main_tag,download_url,series_id,book_number';
async function requireAdmin(){
 const access=await getAccess();if(!access.user||access.status!=='approved'||!access.admin)throw new Error('Approved admin access required.');
 return access;
}
async function all(table,columns,order='id'){
 const rows=[];for(let offset=0;;offset+=500){
  const {data,error}=await db.from(table).select(columns).order(order,{ascending:true}).range(offset,offset+499);
  if(error)throw error;rows.push(...(data||[]));if(!data||data.length<500)return rows;
 }
}
const tagColumns='id,name,emoji,background_start,background_end,text_color,adult_only,active,tag_kind';
function badge(tag){return paintTag(n('span',null,'vault-custom-tag'),tag);}
function fail(error){return error?.message||String(error||'Unknown error');}

export function mountTagStudio(){
 const form=$('vaultTagForm'),list=$('vaultTagList');
 let tags=[],editing=null,busy=false,ready=false,serial=0;
 const field=name=>fields(form,name);
 function draft(){return {
  name:read(form,'name')||'Your new tag',emoji:read(form,'emoji'),tag_kind:field('tag_kind').value,
  background_start:field('background_start').value,
  background_end:field('gradient').checked?field('background_end').value:null,
  text_color:field('text_color').value,adult_only:field('adult_only').checked
 };}
 function preview(){
  const tag=draft();$('vaultTagGradientEnd').hidden=!field('gradient').checked;
  paintTag($('vaultTagPreview'),tag);
  const ratio=Math.min(contrast(tag.text_color,tag.background_start),tag.background_end?contrast(tag.text_color,tag.background_end):Infinity);
  say('vaultTagContrast',ratio<4.5?'Tip: choose a lighter or darker text color for better readability.':'');
 }
 function reset(){
  editing=null;form.reset();$('vaultTagMode').textContent='Create a new tag';preview();say('vaultTagStatus','');
 }
 function edit(tag){
  if(busy||!ready)return;
  editing=tag.id;say('vaultTagStatus','');
  for(const k of ['name','emoji','background_start','text_color'])field(k).value=tag[k]||'';
  field('tag_kind').value=tagKind(tag);
  field('gradient').checked=Boolean(tag.background_end);field('background_end').value=tag.background_end||'#a83e7d';
  field('adult_only').checked=tag.adult_only===true;
  $('vaultTagMode').textContent='Edit '+tag.name;preview();form.scrollIntoView({block:'start',behavior:'smooth'});
 }
 function sync(){
  for(const e of form.querySelectorAll('input,select,button'))e.disabled=busy||!ready;
  $('vaultTagRefresh').disabled=busy;
  for(const e of list.querySelectorAll('button'))e.disabled=busy||!ready;
 }
 function render(){
  const term=normalize($('vaultTagListSearch').value);
  const kind=$('vaultTagKindFilter').value;
  list.replaceChildren();const visible=tags.filter(t=>(kind==='all'||tagKind(t)===kind)&&(!term||normalize(t.name).includes(term)));
  if(!visible.length){list.append(n('p','No tags match this search.','hq-small'));return;}
  for(const tag of visible){
   const row=n('article',null,'vault-tag-list-row');
   const info=n('div');info.append(badge(tag),n('p',`${tagKind(tag)==='genre'?'Genre':'Trope'} · ${tag.active?'Published':'Archived'} · ${tag.adult_only?'Verified adults only':'All eligible members'}`,'hq-small'));
   const actions=n('div',null,'vault-tag-row-actions');
   actions.append(button('Edit',()=>edit(tag)),button(tag.active?'Archive':'Restore',async()=>{
    if(busy||!ready)return;
    if(tag.active&&!confirm('Archive '+tag.name+'? It will be hidden from the Vault without deleting assignments.'))return;
    busy=true;sync();
    try{
     await requireAdmin();
     const {data,error}=await db.from(TAGS).update({active:!tag.active}).eq('id',tag.id).select('id').maybeSingle();
     if(error||!data)throw error||new Error('Tag status could not be saved.');
     await load();say('vaultTagStatus',tag.active?'Tag archived.':'Tag restored.');
     document.dispatchEvent(new Event('tbb-vault-tags-changed'));
    }catch(error){say('vaultTagStatus',fail(error),true);}finally{busy=false;sync();}
   }));
   const del=button('Delete',async()=>{
    if(busy||!ready)return;
    if(!confirm('Permanently delete "'+tag.name+'" from the Vault and every book? Book records will be preserved. This tag deletion cannot be undone.'))return;
    busy=true;sync();
    try{
     await requireAdmin();
     const {data,error}=await db.from(TAGS).delete().eq('id',tag.id).select('id').maybeSingle();
     if(error||!data)throw error||new Error('Tag could not be deleted.');
     if(editing===tag.id)reset();
     await load();say('vaultTagStatus','Tag deleted. Book records are unchanged.');
     document.dispatchEvent(new Event('tbb-vault-tags-changed'));
    }catch(error){say('vaultTagStatus',fail(error),true);}finally{busy=false;sync();}
   });
   del.classList.add('vault-tag-delete');actions.append(del);
   row.append(info,actions);list.append(row);
  }
  sync();
 }
 async function load(){
  const run=++serial;ready=false;sync();
  try{
   await requireAdmin();
   const [rows,mapCheck]=await Promise.all([all(TAGS,tagColumns,'name'),db.from(GENRE_MAP).select('source_key',{head:true,count:'exact'})]);
   if(mapCheck.error)throw mapCheck.error;
   if(run!==serial)return;tags=rows;ready=true;render();sync();
  }catch(error){if(run===serial){list.replaceChildren(n('p','Tag setup unavailable. Run the Phase 03D SQL migration. '+fail(error),'error'));sync();}}
 }
 form.addEventListener('input',preview);
 $('vaultTagNew').onclick=reset;$('vaultTagListSearch').oninput=render;$('vaultTagKindFilter').onchange=render;$('vaultTagRefresh').onclick=()=>void load();
 form.onsubmit=async event=>{
  event.preventDefault();if(busy||!ready||!form.reportValidity())return;
  const tag=draft();tag.name=read(form,'name');
  if(!tag.name||!HEX.test(tag.background_start)||!HEX.test(tag.text_color)||(tag.background_end&&!HEX.test(tag.background_end))){say('vaultTagStatus','Enter a name and valid colors.',true);return;}
  busy=true;sync();
  try{
   await requireAdmin();
   let query=editing?db.from(TAGS).update(tag).eq('id',editing):db.from(TAGS).insert({...tag,active:true});
   const {data,error}=await query.select('id').maybeSingle();
   if(error||!data)throw error||new Error('No tag was saved.');
   const edited=Boolean(editing);reset();await load();say('vaultTagStatus',edited?'Tag updated.':'Tag created and available in Book Entry Studio.');
   document.dispatchEvent(new Event('tbb-vault-tags-changed'));
  }catch(error){say('vaultTagStatus',fail(error),true);}finally{busy=false;sync();}
 };
 preview();sync();return {load};
}

export function mountBookEntry({onContinue}={}){
 const form=$('bookEntryForm'),core=$('bookEntryCore'),tagWrap=$('bookEntryTags');
 let selected=null,tagCatalog=[],assigned=new Set(),series=[],busy=false,setup=false,selectionSerial=0,searchSerial=0,loadingSetup=null;
 const audioEntry=mountAudioEntry();
 const field=name=>fields(form,name);
 function sync(){
  core.disabled=busy||Boolean(selected);
  audioEntry.setBusy(busy);
  const seriesMode=field('collection').value.endsWith('series');
  $('bookEntrySeriesWrap').hidden=!seriesMode;$('bookEntryNumberWrap').hidden=!seriesMode;
  field('series_name').required=seriesMode&&!selected;
  for(const id of ['bookEntrySave','bookEntryNew','bookEntryFindExisting','bookEntrySearchButton','bookEntryOpenCover','bookEntryOpenAudio','bookEntrySynopsis','bookEntryTagSearch'])$(id).disabled=busy;
  $('bookEntrySave').disabled=busy||!setup;
  $('bookEntryOpenCover').hidden=!selected;$('bookEntryOpenAudio').hidden=!selected;
  $('bookEntrySave').textContent=selected?'Save book details':'Create book';
  for(const checkbox of tagWrap.querySelectorAll('input'))checkbox.disabled=busy;
 }
 function renderTags(){
  const term=normalize($('bookEntryTagSearch').value);
  tagWrap.replaceChildren();
  const filtered=tagCatalog.filter(t=>(t.active||assigned.has(String(t.id)))&&(!term||normalize(t.name).includes(term)));
  if(!filtered.length){tagWrap.append(n('p','No matching tags. Create tags in Tag Studio.','hq-small'));return;}
  for(const [kind,heading] of [['genre','Genres'],['trope','Tropes']]){
   const group=filtered.filter(t=>tagKind(t)===kind);if(!group.length)continue;
   tagWrap.append(n('h4',heading,'vault-tag-group-heading'));
   for(const tag of group){
   const id=String(tag.id),label=n('label',null,'vault-tag-assignment');
   const check=n('input');check.type='checkbox';check.checked=assigned.has(id);check.disabled=busy;
   check.onchange=()=>{
    if(check.checked&&assigned.size>=60){check.checked=false;say('bookEntryStatus','A title can have up to 60 genres and tags.',true);return;}
    if(check.checked)assigned.add(id);else assigned.delete(id);
   };
   label.append(check,badge(tag));
   if(!tag.active)label.append(n('small','Archived','hq-small'));
   if(tag.adult_only)label.append(n('small','18+','hq-small'));
   tagWrap.append(label);
   }
  }
 }
 function pruneAssigned(){const valid=new Set(tagCatalog.map(t=>String(t.id)));assigned=new Set([...assigned].filter(id=>valid.has(id)));}
 async function refreshTags(){
  try{await requireAdmin();tagCatalog=await all(TAGS,tagColumns,'name');pruneAssigned();renderTags();}
  catch(error){tagWrap.replaceChildren(n('p','Tags unavailable. '+fail(error),'error'));}
 }
 async function load(){
  if(loadingSetup)return loadingSetup;
  loadingSetup=(async()=>{
   setup=false;sync();
   try{
    await requireAdmin();
    const [tagData,seriesData,detailsCheck,mapCheck]=await Promise.all([all(TAGS,tagColumns,'name'),all('tbb_book_series','id,name','name'),db.from(DETAILS).select('book_id',{count:'exact',head:true}),db.from(GENRE_MAP).select('source_key',{count:'exact',head:true})]);
    if(detailsCheck.error||mapCheck.error)throw detailsCheck.error||mapCheck.error;
    series=seriesData;tagCatalog=tagData;pruneAssigned();
    $('bookEntrySeries').replaceChildren(...series.map(s=>{const o=n('option');o.value=s.name;return o;}));
    setup=true;renderTags();sync();
   }catch(error){say('bookEntryStatus','Book Entry setup unavailable. Run Phase 03D SQL migration. '+fail(error),true);}
  })();
  try{await loadingSetup;}finally{loadingSetup=null;}
 }
 async function openNew(){
  if(busy)return;
  ++selectionSerial;selected=null;assigned.clear();form.reset();audioEntry.reset();
  $('bookEntryMode').textContent='New title';$('bookEntrySearchPanel').hidden=true;
  say('bookEntryStatus','');renderTags();sync();if(!setup)await load();
 }
 async function openExisting(book){
  if(busy)return;
  const run=++selectionSerial;
  busy=true;selected=book;assigned.clear();form.reset();audioEntry.reset();$('bookEntryMode').textContent='Edit existing title';sync();
  try{
   if(!setup)await load();
   if(!setup)throw new Error('Book Entry Studio is not set up yet.');
   const [coreResult,detailResult,linkResult]=await Promise.all([
    db.from('tbb_books').select(bookColumns).eq('id',book.id).single(),
    db.from(DETAILS).select('synopsis').eq('book_id',book.id).maybeSingle(),
    db.from(LINKS).select('tag_id').eq('book_id',book.id)
   ]);
   if(run!==selectionSerial)return;
   if(coreResult.error||detailResult.error||linkResult.error)throw coreResult.error||detailResult.error||linkResult.error;
   selected=coreResult.data;
   await audioEntry.load(selected.id);
   for(const k of ['title','author','collection','download_url','book_number'])field(k).value=String(selected[k]??'');
   field('series_name').value=series.find(s=>String(s.id)===String(selected.series_id))?.name||'';
   field('synopsis').value=detailResult.data?.synopsis||'';
   assigned=new Set((linkResult.data||[]).map(t=>String(t.tag_id)));
   $('bookEntryMode').textContent='Edit details: '+selected.title;
   $('bookEntrySearchPanel').hidden=true;renderTags();say('bookEntryStatus','Existing title preserved. Update its synopsis, tags or audio below.');
  }catch(error){selected=null;form.reset();assigned.clear();setup=false;say('bookEntryStatus',fail(error),true);}
  finally{busy=false;sync();}
 }
 async function find(){
  if(busy)return;
  const run=++searchSerial,term=$('bookEntrySearch').value.trim().replace(/[%,()"\\]/g,' ').trim();
  say('bookEntrySearchStatus','Searching…');$('bookEntrySearchResults').replaceChildren();
  try{
   let q=db.from('tbb_books').select(bookColumns);
   if(term)q=q.or(`title.ilike.%${term}%,author.ilike.%${term}%`);
   const {data,error}=await q.order('title').limit(30);
   if(run!==searchSerial)return;if(error)throw error;
   for(const b of data||[]){
    const action=button('',()=>void openExisting(b));action.append(n('strong',b.title),n('small',b.author+' · '+b.collection));
    $('bookEntrySearchResults').append(action);
   }
   say('bookEntrySearchStatus',`${data?.length||0} results (first 30). Narrow your search if needed.`);
  }catch(error){if(run===searchSerial)say('bookEntrySearchStatus',fail(error),true);}
 }
 $('bookEntryNew').onclick=()=>void openNew();
 $('bookEntryFindExisting').onclick=()=>{$('bookEntrySearchPanel').hidden=!$('bookEntrySearchPanel').hidden;if(!$('bookEntrySearchPanel').hidden)void find();};
 $('bookEntrySearchButton').onclick=()=>void find();
 $('bookEntrySearch').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();void find();}};
 $('bookEntryCollection').onchange=sync;$('bookEntryTagSearch').oninput=renderTags;
 for(const [id,dest] of [['bookEntryOpenCover','coverCloset'],['bookEntryOpenAudio','audiobookStudio']]){
  $(id).onclick=async()=>{if(!selected||busy)return;try{await onContinue?.(dest,selected);}catch(error){say('bookEntryStatus',fail(error),true);}};
 }
 async function findDuplicate(title,author){
  // Match case-insensitively, preserving the same edition as one title.
  const relevant=await all('tbb_books','id,title,author,collection,series_id');
  return relevant.find(b=>normalizeSeries(b.title)===normalizeSeries(title)&&normalizeSeries(b.author)===normalizeSeries(author));
 }
 async function seriesId(){
  if(!field('collection').value.endsWith('series'))return null;
  const name=read(form,'series_name');if(!name)throw new Error('Enter a series name.');
  const match=series.find(s=>normalizeSeries(s.name)===normalizeSeries(name));
  if(match)return match.id;
  const {data,error}=await db.from('tbb_book_series').upsert({name},{onConflict:'normalized_name'}).select('id,name').single();
  if(error)throw error;series.push(data);return data.id;
 }
 form.onsubmit=async event=>{
  event.preventDefault();if(busy||!setup||!form.reportValidity())return;
  const synopsis=read(form,'synopsis');if(synopsis.length>5000||assigned.size>60){say('bookEntryStatus','Synopsis or tag limit exceeded.',true);return;}
  let audioDraft;
  try{audioDraft=audioEntry.draft();}catch(error){say('bookEntryStatus',fail(error),true);return;}
  if((audioDraft.files.length||audioDraft.links.length||audioDraft.redirect)&&!confirm('Confirm that you have permission to share these audiobook files or links with TBB members.'))return;
  busy=true;sync();let created=false;
  try{
   await requireAdmin();
   if(!selected){
    const title=read(form,'title'),author=read(form,'author'),collection=field('collection').value,link=read(form,'download_url');
    if(!title||!author)throw new Error('Title and author are required.');
    if(!['standalones','series','adult-standalones','adult-series'].includes(collection))throw new Error('Invalid collection.');
    if(link){const url=new URL(link);if(url.protocol!=='https:')throw new Error('Use a secure HTTPS eBook link.');}
    const duplicate=await findDuplicate(title,author);
    if(duplicate){say('bookEntryStatus','This title already exists. Use Find existing book to add synopsis and tags instead. No duplicate was created.',true);return;}
    const picked=tagCatalog.filter(t=>assigned.has(String(t.id)));
    // Compatibility string for older personal-library features; the selected tag IDs are authoritative.
    const ordered=picked.filter(t=>tagKind(t)==='genre').sort((a,b)=>Number(b.adult_only)-Number(a.adult_only));
    let legacyTag='';
    for(const t of ordered){const next=[legacyTag,t.name].filter(Boolean).join(', ');if(next.length<=200)legacyTag=next;}
    if(!collection.startsWith('adult-')&&(picked.some(t=>t.adult_only)||isAdult({collection,main_tag:legacyTag})))throw new Error('Choose an 18+ collection for a new title with adult-only tags.');
    const sid=await seriesId();
    const payload={title,author,collection,main_tag:legacyTag||null,download_url:link||null,
      source_uploaded:false,source_status:null,source_row_number:1,series_id:sid,book_number:sid?read(form,'book_number')||null:null};
    const {data,error}=await db.from('tbb_books').insert(payload).select(bookColumns).single();
    if(error)throw error;
    selected=data;created=true;
    $('bookEntryMode').textContent='Edit details: '+data.title;sync();
   }
   const {error}=await db.rpc('tbb_vault_save_book_details',{p_book_id:String(selected.id),p_synopsis:synopsis||null,p_tag_ids:[...assigned]});
   if(error)throw error;
   await audioEntry.save(selected.id,audioDraft);
   say('bookEntryStatus',created?'Book created! Your selected formats are saved.':'Book details and selected audio changes saved.');
  }catch(error){
   say('bookEntryStatus',(created?'Book created, but some details or audio could not be saved. Check attached chapters and retry Save book details; do not create a duplicate. ':'')+fail(error),true);
  }finally{busy=false;sync();}
 };
 sync();return {load,openNew,openExisting,refreshTags};
}
