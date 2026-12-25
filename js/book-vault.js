import {db,requireAccess} from './auth.js';
import {GENRES,genreKeys,isAdult,ebookUrl,bookCanListen,filterBooks,orderSeries,buildTiles,AUDIO_TABLE,AUDIO_BUCKET,AUDIO_REDIRECT_TABLE,safeAudioUrl} from './vault-model.js';
import {createVaultPlayer} from './vault-player.js';
import {openSitewideListening} from './vault-listening-link.js';
import {DETAILS,TAGS,LINKS,GENRE_MAP,paintTag,tagLabel,tagValue,resolveTagFilter,tagKind,matchesTagFilters} from './vault-tags-model.js';

const $=id=>document.getElementById(id);
const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;};
const btn=(text,cls,action)=>{const b=el('button',cls,text);b.type='button';b.addEventListener('click',action);return b;};
const controls=['book-search','vault-genre','vault-trope','vault-format','vault-collection','vault-sort','vault-reset'];
const views=[...document.querySelectorAll('[data-vault-view]')];
const compact=matchMedia("(max-width:520px)");
const pageSize=()=>compact.matches?12:24;
let books=[],seriesNames=new Map(),tracks=new Map(),adultAllowed=false,ready=false,view='grouped',selectedSeries=null,previousBrowsePage=0,page=0,pages=1,player=null;
const status=$('library-status');
let customTags=new Map(),bookTags=new Map(),detailsSerial=0,metadataAvailable=false,unifiedTags=false,legacyAliases=new Map();
function setControls(disabled){for(const id of controls)$(id).disabled=disabled;for(const b of views)b.disabled=disabled;}
setControls(true);

async function fetchAll(table,columns,order='id') {
  const rows=[];
  for(let offset=0;;offset+=500) {
    const {data,error}=await db.from(table).select(columns).order(order,{ascending:true}).range(offset,offset+499);
    if(error)throw error;
    rows.push(...(data||[]));
    if(!data||data.length<500)break;
  }
  return rows;
}
function cover(book) {
  if(book.cover_storage_path){
    const {data}=db.storage.from('tbb-book-covers').getPublicUrl(book.cover_storage_path);
    return data?.publicUrl||'';
  }
  try {const u=new URL(String(book.cover_url||'').trim());return u.protocol==='https:'?u.href:'';}catch{return '';}
}
function coverBox(book) {
  const box=el('div','vault-cover');
  const fallback=el('div','vault-cover-fallback');fallback.append(el('span','fallback-mark','✦'),el('span','',book.title||'Cover coming soon'));
  const src=cover(book);
  if(src){
    const img=el('img');img.src=src;img.alt='Cover of '+book.title;img.loading='lazy';img.decoding='async';
    fallback.hidden=true;
    img.addEventListener('error',()=>{img.hidden=true;fallback.hidden=false;},{once:true});
    box.append(img);
  }
  box.append(fallback);return box;
}
const tag=(label,cls='')=>el('span','vault-tag '+cls,label);
function tagsFor(book){return (bookTags.get(String(book.id))||[]).map(id=>customTags.get(id)).filter(Boolean);}
function customBadge(t){return paintTag(el('span','vault-custom-tag'),t);}
function formatActions(book,actions,{fromDetails=false}={}){
  const url=ebookUrl(book),audio=bookCanListen(book,tracks);
  if(url){
    const link=el('a','vault-secondary','Open eBook');
    link.href=url;link.target='_blank';link.rel='noopener noreferrer';link.setAttribute('aria-label','Open eBook: '+book.title);actions.append(link);
  }
  if(audio&&(tracks.get(String(book.id))||[]).length){
    const listen=btn('▶ Listen','vault-primary',()=>{if(fromDetails)$('vault-book-details').close();openSitewideListening(book.id);});
    listen.setAttribute('aria-label','Listen to '+book.title);actions.append(listen);
  }
  const redirect=safeAudioUrl(book.audio_redirect_url);
  if(redirect){
    const link=el('a','vault-secondary','Open external audiobook');link.href=redirect;link.target='_blank';link.rel='noopener noreferrer';actions.append(link);
  }
}
async function openDetails(book){
  if(!ready)return;
  const serial=++detailsSerial,dialog=$('vault-book-details');
  $('vault-details-title').textContent=book.title;
  $('vault-details-author').textContent=book.author||'Unknown author';
  const series=seriesNames.get(String(book.series_id));
  $('vault-details-series').textContent=series?series+(book.book_number!=null?' · Book '+book.book_number:''):'Standalone';
  $('vault-details-cover').replaceChildren(coverBox(book));
  const chips=$('vault-details-tags');chips.replaceChildren();
  if(!unifiedTags)for(const key of genreKeys(book))chips.append(tag(GENRES[key]));
  if(isAdult(book))chips.append(tag('18+','adult'));
  if(ebookUrl(book))chips.append(tag('eBook','ebook'));
  if(bookCanListen(book,tracks))chips.append(tag('Audiobook','audio'));
  for(const t of tagsFor(book))chips.append(customBadge(t));
  $('vault-details-actions').replaceChildren();formatActions(book,$('vault-details-actions'),{fromDetails:true});
  $('vault-details-synopsis').textContent=metadataAvailable?'Loading synopsis…':'Synopsis is not available yet.';
  if(!dialog.open)dialog.showModal();
  if(!metadataAvailable)return;
  try{
    const {data,error}=await db.from(DETAILS).select('synopsis').eq('book_id',book.id).maybeSingle();
    if(serial!==detailsSerial||!dialog.open)return;
    if(error)throw error;$('vault-details-synopsis').textContent=data?.synopsis||'No synopsis has been added yet.';
  }catch(error){if(serial===detailsSerial&&dialog.open)$('vault-details-synopsis').textContent='Could not load the synopsis. Please try again.';}
}
$('vault-details-close').onclick=()=>$('vault-book-details').close();
$('vault-book-details').addEventListener('close',()=>{++detailsSerial;});
$('vault-book-details').addEventListener('click',event=>{if(event.target===$('vault-book-details'))$('vault-book-details').close();});
function titleCard(book) {
  const card=el('article','vault-card');
  card.append(coverBox(book));
  const body=el('div','vault-card-body');
  body.append(el('h3','',book.title),el('p','vault-author',book.author||'Unknown author'));
  const series=seriesNames.get(String(book.series_id));
  if(series)body.append(el('p','vault-series-meta',series+(book.book_number!=null&&String(book.book_number).trim()!==''?' · Book '+book.book_number:'')));
  const tags=el('div','vault-tags');
  const genres=genreKeys(book);if(!unifiedTags&&genres.length)tags.append(tag(GENRES[genres[0]]));
  if(isAdult(book))tags.append(tag('18+','adult'));
  const url=ebookUrl(book),audio=bookCanListen(book,tracks);
  if(url)tags.append(tag('eBook','ebook'));
  if(audio)tags.append(tag('Audiobook','audio'));
  if(!url&&!audio)tags.append(tag('Catalog only'));
  const custom=tagsFor(book);
  for(const t of custom.slice(0,2))tags.append(customBadge(t));
  if(custom.length>2)tags.append(tag('+'+(custom.length-2)));
  body.append(tags);
  const actions=el('div','vault-card-actions');
  formatActions(book,actions);
  const details=btn('Details','vault-secondary',()=>void openDetails(book));details.setAttribute('aria-label','Book details: '+book.title);
  actions.append(details);body.append(actions);
  card.append(body);return card;
}
function seriesCard(tile) {
  const card=el('article','vault-card vault-series-card');
  const artwork=coverBox(tile.items.find(b=>cover(b))||tile.items[0]);
  artwork.append(el('span','vault-series-count',tile.items.length+' title'+(tile.items.length===1?'':'s')));
  card.append(artwork);
  const body=el('div','vault-card-body');
  body.append(el('h3','',tile.title),el('p','vault-author',tile.author||'Multiple authors'));
  const tags=el('div','vault-tags');tags.append(tag('Series'));
  if(tile.items.some(ebookUrl))tags.append(tag('eBook','ebook'));
  if(tile.items.some(b=>bookCanListen(b,tracks)))tags.append(tag('Audiobook','audio'));
  if(tile.items.some(isAdult))tags.append(tag('18+','adult'));
  body.append(tags);
  const actions=el('div','vault-card-actions');
  const open=btn('View series','vault-primary',()=>{previousBrowsePage=page;selectedSeries=tile.key;page=0;render();$('vault-series-header').scrollIntoView({block:'start',behavior:'smooth'});});
  open.setAttribute('aria-label','View '+tile.title+' series');actions.append(open);body.append(actions);card.append(body);return card;
}
function render(){
  if(!ready)return;
  const chosenTag=$('vault-genre').value;
  const matched=filterBooks(books,seriesNames,tracks,{
    adultAllowed,search:$('book-search').value,genre:chosenTag.startsWith('tag:')?'all':chosenTag,
    format:$('vault-format').value,collection:$('vault-collection').value
  });
  const filtered=matched.filter(b=>matchesTagFilters(b.id,chosenTag,$('vault-trope').value,bookTags));
  const sort=$('vault-sort').value;
  let tiles;
  if(selectedSeries!==null){
    const items=orderSeries(filtered.filter(b=>String(b.series_id)===selectedSeries));
    tiles=items.map(book=>({kind:'book',book}));
    const total=books.filter(b=>String(b.series_id)===selectedSeries&&(!isAdult(b)||adultAllowed)).length;
    $('vault-series-title').textContent=seriesNames.get(selectedSeries)||'Series collection';
    $('vault-series-description').textContent=`${items.length} matching titles · ${total} titles in your accessible collection · reading order`;
    $('vault-results-title').textContent='Series collection';
  }else{
    tiles=buildTiles(filtered,seriesNames,view,sort);
    $('vault-results-title').textContent='Explore the collection';
  }
  $('vault-series-header').hidden=selectedSeries===null;
  const PAGE_SIZE=pageSize();
  pages=Math.max(1,Math.ceil(tiles.length/PAGE_SIZE));page=Math.max(0,Math.min(page,pages-1));
  $('vault-grid').replaceChildren(...tiles.slice(page*PAGE_SIZE,(page+1)*PAGE_SIZE).map(tile=>tile.kind==='series'?seriesCard(tile):titleCard(tile.book)));
  status.textContent=tiles.length?`${(selectedSeries===null?filtered.length:tiles.length).toLocaleString()} matching titles${selectedSeries===null&&view==='grouped'?' · '+tiles.length.toLocaleString()+' collections / standalones':''}`:'No titles match your filters. Try clearing a filter or returning to collections.';
  $('library-page-label').textContent=`Page ${page+1} of ${pages}`;
  $('library-prev').disabled=page===0;$('library-next').disabled=page===pages-1;
  $('library-pagination').hidden=pages<=1;
  views.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.vaultView===view)));
}
function resetBrowse(){selectedSeries=null;previousBrowsePage=0;page=0;render();}
compact.addEventListener('change',()=>{page=0;previousBrowsePage=0;render();});
for(const id of ['vault-genre','vault-trope','vault-format','vault-collection','vault-sort'])$(id).addEventListener('change',resetBrowse);
let debounce;
$('book-search').addEventListener('input',()=>{clearTimeout(debounce);debounce=setTimeout(resetBrowse,130);});
$('vault-reset').addEventListener('click',()=>{
  $('book-search').value='';for(const id of ['vault-genre','vault-trope','vault-format','vault-collection'])$(id).value='all';$('vault-sort').value='title';view='grouped';resetBrowse();
});
for(const b of views)b.addEventListener('click',()=>{view=b.dataset.vaultView;resetBrowse();});
$('vault-back').addEventListener('click',()=>{selectedSeries=null;page=previousBrowsePage;render();$('vault-results-title').scrollIntoView({block:'start'});});
for(const [id,delta] of [['library-prev',-1],['library-next',1]])$(id).addEventListener('click',()=>{
  page=Math.max(0,Math.min(pages-1,page+delta));render();$('vault-results-title').scrollIntoView({block:'start',behavior:'smooth'});
});

try {
  const access=await requireAccess(false);
  if(!access)status.textContent='Sign in with an approved membership to browse the vault.';
  else {
    status.textContent='Loading the Book Vault…';
    const [catalog,series,ageResult]=await Promise.all([
      fetchAll('tbb_books','id,title,author,collection,main_tag,series_id,book_number,download_url,cover_url,cover_storage_path'),
      fetchAll('tbb_book_series','id,name'),
      db.from('tbb_member_age_groups').select('age_group').eq('user_id',access.user.id).maybeSingle()
    ]);
    adultAllowed=(!ageResult.error&&ageResult.data?.age_group==='adult')||access.admin===true;
    // Keep adult-only cards out of the rendered collection for unverified and junior members.
    books=catalog.filter(b=>adultAllowed||!isAdult(b));
    seriesNames=new Map(series.map(s=>[String(s.id),s.name]));
    if(!adultAllowed){
      for(const id of ['vault-genre','vault-collection']) for(const opt of $(id).options){
        if(opt.value==='18plus'||opt.value==='erotica'||opt.value.startsWith('adult-'))opt.disabled=true;
      }
    }
    player=createVaultPlayer(access.user.id);
    try{
      const rows=await fetchAll(AUDIO_TABLE,'id,book_id,track_no,label,storage_path,external_url').catch(()=>fetchAll(AUDIO_TABLE,'id,book_id,track_no,label,storage_path'));
      const visible=new Set(books.map(b=>String(b.id)));
      for(const row of rows){
        const id=String(row.book_id);if(!visible.has(id))continue;
        if(!tracks.has(id))tracks.set(id,[]);tracks.get(id).push(row);
      }
      for(const list of tracks.values())list.sort((a,b)=>a.track_no-b.track_no);
    }catch(error){
      // Existing eBook access remains intact if the optional new migration is not installed.
      const note=$('vault-format-note');note.hidden=false;note.textContent='Audiobooks are not available right now. eBooks are still available.';
      for(const opt of $('vault-format').options)if(['audio','both'].includes(opt.value))opt.disabled=true;
      console.warn('Audiobook catalog unavailable:',error.message);
    }
    try{
      const redirects=await fetchAll(AUDIO_REDIRECT_TABLE,'book_id,listening_url','book_id');
      const byBook=new Map(redirects.map(row=>[String(row.book_id),safeAudioUrl(row.listening_url)]));
      for(const book of books)book.audio_redirect_url=byBook.get(String(book.id))||null;
    }catch(error){console.warn('External audiobook listening pages unavailable:',error.message);}
    try {
      const tagColumns='id,name,emoji,background_start,background_end,text_color,adult_only,active';
      let typedTags=true;
      const [tagRows,links,detailsCheck]=await Promise.all([
        fetchAll(TAGS,tagColumns+',tag_kind').catch(async error=>{
          // Compatibility if only Phase 03B/C is installed; the 03D migration enables editable types.
          typedTags=false;
          return await fetchAll(TAGS,tagColumns);
        }),
        fetchAll(LINKS,'id,book_id,tag_id'),
        db.from(DETAILS).select('book_id',{head:true,count:'exact'})
      ]);
      if(detailsCheck.error)throw detailsCheck.error;
      metadataAvailable=true;
      const visible=new Set(books.map(b=>String(b.id)));
      customTags=new Map(tagRows.filter(t=>t.active&&(adultAllowed||!t.adult_only)).map(t=>[String(t.id),t]));
      for(const link of links){
        const bookId=String(link.book_id),tagId=String(link.tag_id);
        if(!visible.has(bookId)||!customTags.has(tagId))continue;
        if(!bookTags.has(bookId))bookTags.set(bookId,[]);
        bookTags.get(bookId).push(tagId);
      }
      try{
        const aliases=await fetchAll(GENRE_MAP,'source_key,tag_id','source_key');
        legacyAliases=new Map(aliases.map(a=>[a.source_key,a.tag_id]));
        unifiedTags=true;
      }catch(error){console.warn('Unified tag migration not installed; preserving legacy genre filters:',error.message);}
      if(!typedTags){
        const genreIds=new Set([...legacyAliases.values()].filter(Boolean).map(String));
        for(const [id,t] of customTags)customTags.set(id,{...t,tag_kind:genreIds.has(id)?'genre':'trope'});
      }
      const genreSelect=$('vault-genre'),tropeSelect=$('vault-trope');
      if(unifiedTags)for(const opt of [...genreSelect.options])if(!['all','18plus'].includes(opt.value))opt.remove();
      for(const t of [...customTags.values()].sort((a,b)=>a.name.localeCompare(b.name))){
        const o=el('option','',tagLabel(t));o.value=tagValue(t.id);
        (tagKind(t)==='genre'?genreSelect:tropeSelect).append(o);
      }
    }catch(error){console.warn('Tag catalog unavailable:',error.message);}
    const params=new URLSearchParams(location.search);
    const setInitial=(id,value)=>{const select=$(id);if([...select.options].some(o=>o.value===value&&!o.disabled))select.value=value;};
    const requested=resolveTagFilter(params.get('genre')||'all',legacyAliases,customTags,unifiedTags);
    const requestedTag=requested.startsWith('tag:')?customTags.get(requested.slice(4)):null;
    setInitial(requestedTag&&tagKind(requestedTag)==='trope'?'vault-trope':'vault-genre',requested);
    if(params.get('trope'))setInitial('vault-trope',tagValue(params.get('trope')));
    if(params.get('tag')){
      const t=customTags.get(params.get('tag'));
      if(t)setInitial(tagKind(t)==='genre'?'vault-genre':'vault-trope',tagValue(t.id));
    }
    const initialFormat=params.get('format');if([...$('vault-format').options].some(o=>o.value===initialFormat&&!o.disabled))$('vault-format').value=initialFormat;
    ready=true;setControls(false);render();
    db.auth.onAuthStateChange(event=>{
      if(event==='SIGNED_OUT')setTimeout(()=>{ready=false;setControls(true);player.close();if($('vault-book-details').open)$('vault-book-details').close();$('vault-grid').replaceChildren();$('library-pagination').hidden=true;$('vault-series-header').hidden=true;status.textContent='Sign in again to browse the Book Vault.';},0);
    });
  }
}catch(error){status.textContent='Could not load the Book Vault: '+(error.message||'Please refresh.');}
