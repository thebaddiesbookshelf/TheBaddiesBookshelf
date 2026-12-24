import {db} from './auth.js';
const $=id=>document.getElementById(id), bucket='tbb-monthly-book-covers';
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
const columns='month_start,title,author,genre,synopsis,cover_path,cover_url,reading_start,reading_end,discussion_date,fable_url,published,updated_at';
const fields=['title','author','genre','synopsis','reading_start','reading_end','fable_url','cover_url'];
const mime={'image/png':'png','image/jpeg':'jpg','image/webp':'webp'};
async function query(p){const {data,error}=await p;if(error)throw error;return data;}
function safeHttps(v){try{const u=new URL(v);return u.protocol==='https:'?u.href:null;}catch{return null;}}
function monthText(day){if(!day)return '';const d=new Date(day+'T12:00:00Z');return Number.isNaN(d.valueOf())?'':new Intl.DateTimeFormat('en-US',{month:'long',year:'numeric',timeZone:'UTC'}).format(d);}
function dateText(day){if(!day)return '';const d=new Date(day+'T12:00:00Z');return Number.isNaN(d.valueOf())?'':new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'}).format(d);}
async function coverUrl(path){if(!path)return null;try{const {data,error}=await db.storage.from(bucket).createSignedUrl(path,900);return error?null:data?.signedUrl||null;}catch{return null;}}
function cover(url,title){if(!url)return el('div','Book cover','bom-cover-empty');const img=el('img',undefined,'bom-book-cover');img.src=url;img.alt='Cover of '+(title||'the monthly book');img.loading='lazy';img.onerror=()=>img.replaceWith(el('div','Book cover unavailable','bom-cover-empty'));return img;}
function card(row,url){const box=el('article',undefined,'bom-card'),info=el('div',undefined,'bom-info');info.append(el('p',monthText(row.month_start),'bom-month'),el('h3',row.title||'Book title'));
 const by=[row.author,row.genre].filter(Boolean).join(' · ');if(by)info.append(el('p',by,'bom-byline'));
 if(row.synopsis){
 const synopsis=el('div',undefined,'bom-synopsis');
 const full=row.synopsis;
 const shortened=full.length>400
   ? full.slice(0,400).replace(/\s+\S*$/,'').trimEnd()+'…'
   : full;
 const paragraph=el('p',shortened);
 synopsis.append(paragraph);

 if(full.length>400){
   const button=el('button','Full synopsis','bom-synopsis-toggle');
   button.type='button';
   button.setAttribute('aria-expanded','false');
   button.onclick=()=>{
     const expanded=button.getAttribute('aria-expanded')==='true';
     paragraph.textContent=expanded?shortened:full;
     button.textContent=expanded?'Full synopsis':'Show less';
     button.setAttribute('aria-expanded',String(!expanded));
   };
   synopsis.append(button);
 }
 info.append(synopsis);
}
 const dates=el('div',undefined,'bom-dates-display');const start=dateText(row.reading_start),end=dateText(row.reading_end);if(start||end)dates.append(el('span','Reading: '+(start&&end?start+' – '+end:start||end)));if(dates.children.length)info.append(dates);
 const fable=safeHttps(row.fable_url);if(fable){const link=el('a','Join the Discussion on Fable','bom-link');link.href=fable;link.target='_blank';link.rel='noopener noreferrer';info.append(link);}box.append(cover(url,row.title),info);return box;}
async function renderHome(){const section=$('tbbMonthlyBook');if(!section)return;try{const row=await query(db.from('tbb_monthly_books').select(columns).eq('published',true).maybeSingle());if(!row?.title||!row?.author)return;$('tbbBomContent').replaceChildren(card(row,safeHttps(row.cover_url)||await coverUrl(row.cover_path)));section.hidden=false;}catch(e){console.warn('Monthly book unavailable:',e.message);}}
if($('tbbMonthlyBook'))void renderHome();

let initialized=false,record=null,month='',dirty=false,busy=false,loaded=false,previewUrl=null,signedUrl=null;
function status(s,error=false){$('bomStudioStatus').textContent=s;$('bomStudioStatus').style.color=error?'#ffa2b8':'#e7b8d5';}
function sync(){for(const n of $('bomForm').querySelectorAll('input,textarea,button'))n.disabled=busy||!loaded;for(const id of ['bomLoad','bomMonth','bomSavedMonths'])$(id).disabled=busy;
 $('bomPublish').disabled=busy||!loaded||dirty||!record||record.published;$('bomUnpublish').disabled=busy||!loaded||!record?.published;
 $('bomPublishState').textContent=record?.published?'Published'+(dirty?' · Unsaved changes':''):dirty?'Draft · Unsaved changes':'Draft';
 $('bomPublishState').className=record?.published?'bom-publish-live':'bom-publish-draft';
}
function release(){if(previewUrl)URL.revokeObjectURL(previewUrl);previewUrl=null;}
function updateCover(){release();const file=$('bomCoverFile').files?.[0];if(file){if(!mime[file.type]||file.size>10485760){$('bomCoverFile').value='';status('Use a PNG, JPEG or WebP cover up to 10 MB.',true);}else previewUrl=URL.createObjectURL(file);}
 $('bomCoverPreview').replaceChildren(cover(previewUrl||safeHttps($('bomForm').elements.namedItem('cover_url').value)||signedUrl,$('bomForm').elements.namedItem('title').value));}
function formData(){const f=$('bomForm');const payload={month_start:month+'-01',updated_at:new Date().toISOString()};for(const key of fields){const raw=f.elements.namedItem(key).value.trim();payload[key]=['reading_start','reading_end'].includes(key)?raw||null:raw;}return payload;}
function valid(p){if(p.cover_url&&!safeHttps(p.cover_url))throw Error('Enter a valid HTTPS cover image URL.');if(p.fable_url&&!safeHttps(p.fable_url))throw Error('Enter a valid HTTPS Fable link.');if(p.reading_start&&p.reading_end&&p.reading_start>p.reading_end)throw Error('Reading end cannot be before reading start.');}
async function refreshMonths(){const rows=await query(db.from('tbb_monthly_books').select('month_start,title,published').order('month_start',{ascending:false}));const select=$('bomSavedMonths');select.replaceChildren(new Option('Select a saved month',''));for(const r of rows||[]){select.add(new Option(monthText(r.month_start)+(r.title?' — '+r.title:'')+(r.published?' · Published':''),r.month_start.slice(0,7)));}return rows||[];}
async function loadMonth(value){if(busy)return;if(dirty&&!confirm('Discard unsaved Book of the Month changes?')){$('bomMonth').value=month;return;}if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(value||'')){status('Choose a valid month.',true);return;}busy=true;loaded=false;sync();status('Loading monthly selection…');
 try{record=await query(db.from('tbb_monthly_books').select(columns).eq('month_start',value+'-01').maybeSingle());month=value;$('bomMonth').value=value;for(const key of fields)$('bomForm').elements.namedItem(key).value=record?.[key]||'';$('bomEditorTitle').textContent=monthText(value+'-01');signedUrl=await coverUrl(record?.cover_path);$('bomCoverFile').value='';release();updateCover();loaded=true;dirty=false;status(record?'Selection loaded.':'Start a new monthly selection.');}
 catch(e){status(e.message,true);}finally{busy=false;sync();}}
async function save(event){event.preventDefault();if(busy||!loaded)return;const p=formData(),file=$('bomCoverFile').files?.[0];try{valid(p);if(record?.published&&(!p.title||!p.author||(!file&&!record.cover_path&&!p.cover_url)))throw Error('A published selection needs its title, author and cover.');}catch(e){status(e.message,true);return;}
 busy=true;sync();status('Saving selection…');try{let path=record?.cover_path||null;if(file){if(!mime[file.type]||file.size>10485760)throw Error('Invalid book cover.');path=month+'/'+crypto.randomUUID()+'.'+mime[file.type];await query(db.storage.from(bucket).upload(path,file,{contentType:file.type,upsert:false}));}
 const payload={...p,cover_path:path,cover_url:file?'':p.cover_url};record=record?await query(db.from('tbb_monthly_books').update(payload).eq('month_start',p.month_start).select(columns).single()):await query(db.from('tbb_monthly_books').insert({...payload,published:false}).select(columns).single());
 $('bomCoverFile').value='';release();signedUrl=await coverUrl(record.cover_path);updateCover();dirty=false;await refreshMonths();status(record.published?'Published selection updated.':'Draft saved. Use Publish on Home when ready.');
 }catch(e){status(e.message,true);}finally{busy=false;sync();}}
async function publish(on){if(busy||!loaded||!record||(on&&dirty))return;if(!confirm(on?'Publish this selection on Home? The previously featured month will remain saved but unpublished.':'Remove this selection from the homepage? The saved book remains in HQ.'))return;
 busy=true;sync();try{await query(db.rpc('tbb_publish_monthly_book',{p_month:record.month_start,p_publish:on}));record.published=on;await refreshMonths();status(on?'Published! Reload Home to see your monthly book.':'Unpublished. Selection preserved.');}catch(e){status(e.message,true);}finally{busy=false;sync();}}
export async function initMonthlyBookStudio(){if(!$('bomStudio'))return;if(initialized)return;initialized=true;
 $('bomLoad').onclick=()=>loadMonth($('bomMonth').value);$('bomSavedMonths').onchange=()=>{const v=$('bomSavedMonths').value;if(v)void loadMonth(v);};$('bomForm').addEventListener('input',()=>{if(loaded){dirty=true;sync();}});$('bomCoverFile').addEventListener('change',()=>{dirty=true;updateCover();sync();});$('bomForm').elements.namedItem('cover_url').addEventListener('change',updateCover);$('bomForm').onsubmit=save;
 $('bomPublish').onclick=()=>publish(true);$('bomUnpublish').onclick=()=>publish(false);$('bomPreview').onclick=()=>{const d=$('bomPreviewDialog');$('bomPreviewContent').replaceChildren(card(formData(),previewUrl||safeHttps(formData().cover_url)||signedUrl));d.showModal();};$('bomPreviewClose').onclick=()=>$('bomPreviewDialog').close();window.addEventListener('pagehide',release);sync();
 try{const rows=await refreshMonths();const fallback=new Date().toLocaleDateString('en-CA',{year:'numeric',month:'2-digit',day:'2-digit'}).slice(0,7);const now=new Date(),current=now.getFullYear()+'-'+String(now.getMonth()+1).padStart(2,'0');const selected=(rows.find(r=>r.published)||rows[0])?.month_start.slice(0,7)||(/^\d{4}-\d{2}$/.test(fallback)?fallback:current);await loadMonth(selected);}catch(e){status(e.message,true);}}
