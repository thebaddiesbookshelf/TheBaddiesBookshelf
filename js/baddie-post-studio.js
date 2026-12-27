import {createVisualEditor} from './post-visual-editor.js';
import {centralChoices,centralInput,centralTime,safeUrl,renderPostBody,appendPostImage} from './baddie-post-render.js';
import {wirePostClipboard} from './baddie-post-clipboard.js';
const $=id=>document.getElementById(id);
const make=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
const statusOf=x=>x.status==='draft'&&x.scheduled_at?'scheduled':x.status;
export function createPostStudio({db,getUser,revealEditor}){
  const form=$('postAnnouncementForm'),body=$('postAnnouncementBody'),preview=$('postPreview'),out=$('postAnnouncementStatusMessage');
  let filter='all',busy=false,loadSeq=0,editing=null,format='markdown',selected=null,removeImage=false,previewUrl=null,previewSeq=0,emojiLoaded=false;
  const notice=(s,error=false)=>{out.textContent=s;out.className='hq-small '+(error?'error':'notice')};
  const setFilter=value=>{filter=value;document.querySelectorAll('[data-post-filter]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.postFilter===value)));void load()};
  const visual=createVisualEditor({body,renderPostBody,preview:updatePreview,notice,getFormat:()=>format,setFormat:value=>{format=value;$('postBodyFormat').value=value}});
  function syncSchedule(){
    const scheduled=$('postAnnouncementStatus').value==='scheduled';
    $('postScheduleFields').hidden=!scheduled;$('postScheduleTime').required=scheduled;
    const choices=centralChoices($('postScheduleTime').value);
    $('postScheduleFold').hidden=choices.length!==2;
    $('postScheduleHint').textContent=scheduled?(choices.length===2?'This time occurs twice. Choose first (CDT) or second (CST).':choices.length===1?'Scheduled for '+centralTime(choices[0]):'Enter a valid Central Time date and time.'):'';
  }
  function updatePreview(){
    const seq=++previewSeq;
    preview.replaceChildren(make('h3',$('postAnnouncementTitle').value||'Announcement title'));
    if($('postAnnouncementPinned').value==='true')preview.prepend(make('span','📌 Pinned','hq-small'));
    preview.append(renderPostBody(body.value,format));
    if(previewUrl){URL.revokeObjectURL(previewUrl);previewUrl=null}
    if(selected){previewUrl=URL.createObjectURL(selected);const img=make('img');img.src=previewUrl;img.alt='Selected announcement image';img.className='tbb-post-image';preview.append(img)}
    else if($('postImageUrl').value&&!removeImage){
      const url=safeUrl($('postImageUrl').value);if(url){const img=make('img');img.src=url;img.alt='Announcement artwork';img.className='tbb-post-image';img.referrerPolicy='no-referrer';preview.append(img)}
    }else if(editing?.image_path&&!removeImage){
      const imageSlot=make('div');preview.append(imageSlot);
      void appendPostImage(imageSlot,editing,db).then(()=>{if(seq!==previewSeq)imageSlot.remove()});
    }
  }
  function clear(show=true){
    form.reset();editing=null;selected=null;removeImage=false;format=visual.ready?'rich':'markdown';$('postBodyFormat').value=format;$('postAnnouncementId').value='';visual.show(format);
    $('postAnnouncementSave').textContent='Save Announcement';$('postImageStatus').textContent='';syncSchedule();updatePreview();if(show)notice('Editor cleared.');
  }
  function edit(item){
    editing=item;selected=null;removeImage=false;format=item.body_format||'plain';$('postBodyFormat').value=format;
    $('postAnnouncementId').value=item.id;$('postAnnouncementTitle').value=item.title;body.value=item.body;visual.show(format);
    $('postAnnouncementStatus').value=statusOf(item);$('postAnnouncementPinned').value=String(item.is_pinned);
    $('postScheduleTime').value=centralInput(item.scheduled_at);const choices=centralChoices($('postScheduleTime').value);
    $('postScheduleChoice').value=choices.length===2&&choices[1]===new Date(item.scheduled_at).toISOString()?'second':'first';
    $('postImageUrl').value=item.image_url||'';$('postImageFile').value='';$('postImageStatus').textContent=item.image_path?'Existing uploaded image retained.':'';
    $('postAnnouncementSave').textContent='Update Announcement';syncSchedule();updatePreview();revealEditor('postAnnouncementForm');form.scrollIntoView({behavior:'smooth',block:'start'});
  }
  function action(label,fn){const b=make('button',label);b.type='button';b.onclick=fn;return b}
  async function load(){
    const seq=++loadSeq,wrap=$('postAnnouncementList');wrap.replaceChildren(make('p','Loading announcements…','hq-small'));
    try{
      let q=db.from('tbb_post_announcements').select('id,title,body,status,is_pinned,created_at,published_at,updated_at,scheduled_at,body_format,image_url,image_path').order('created_at',{ascending:false});
      if(filter==='scheduled')q=q.eq('status','draft').not('scheduled_at','is',null);
      else if(filter==='draft')q=q.eq('status','draft').is('scheduled_at',null);
      else if(filter!=='all')q=q.eq('status',filter);
      const {data,error}=await q.limit(100);if(error)throw error;if(seq!==loadSeq)return;
      wrap.replaceChildren();if(!data?.length)wrap.append(make('p','No announcements in this selection yet.','hq-small'));
      for(const item of data||[]){
        const card=make('article',undefined,'item tbb-post-list-card'),s=statusOf(item);
        card.append(make('h3',(item.is_pinned?'📌 ':'')+item.title),make('p',s.toUpperCase()+' · '+centralTime(item.scheduled_at||item.published_at||item.created_at),'hq-small'));
        const summary=item.body_format==='rich'?renderPostBody(item.body,'rich').textContent:String(item.body);const excerpt=make('p',summary.slice(0,180)+(summary.length>180?'…':''),'tbb-post-excerpt');card.append(excerpt);
        const buttons=make('div',undefined,'hq-item-actions');
        buttons.append(action('Edit',()=>edit(item)));
        if(s!=='archived')buttons.append(action('Archive',async()=>{if(!confirm('Archive “'+item.title+'”?'))return;const {error}=await db.from('tbb_post_announcements').update({status:'archived',scheduled_at:null}).eq('id',item.id);if(error)notice(error.message,true);else{if(editing?.id===item.id)clear(false);await load()}}));
        buttons.append(action('Delete',async()=>{if(!confirm('Permanently delete “'+item.title+'”? This cannot be undone.'))return;const {data,error}=await db.from('tbb_post_announcements').delete().eq('id',item.id).select('id');if(error||!data?.length)notice(error?.message||'Deletion not permitted. Archive instead.',true);else{if(editing?.id===item.id)clear(false);await load()}}));
        card.append(buttons);wrap.append(card);
      }
    }catch(e){if(seq===loadSeq)wrap.replaceChildren(make('p',e.message||'Unable to load announcements.','error'))}
  }
  async function save(e){
    e.preventDefault();if(busy||!getUser())return;
    const title=$('postAnnouncementTitle').value.trim(),content=body.value.trim(),mode=$('postAnnouncementStatus').value;
    if(!title||!content||(format==='rich'&&!visual.hasContent()))return notice('Title and announcement are required.',true);
    if(content.length>10000)return notice('Announcement exceeds the 10,000 character limit. Try shortening the text or formatting.',true);
    let scheduled_at=null;
    if(mode==='scheduled'){
      const choices=centralChoices($('postScheduleTime').value);if(!choices.length)return notice('Choose a valid Central Time. Times skipped by daylight saving cannot be scheduled.',true);
      scheduled_at=choices[$('postScheduleChoice').value==='second'&&choices.length===2?1:0];
      if(Date.parse(scheduled_at)<=Date.now())return notice('Choose a future publication time.',true);
    }
    const inputUrl=$('postImageUrl').value.trim();if(inputUrl&&!safeUrl(inputUrl))return notice('Use a valid HTTPS image URL.',true);
    if(selected&&inputUrl)return notice('Choose an upload or an image URL, not both.',true);
    busy=true;$('postAnnouncementSave').disabled=true;let uploaded=null;
    try{
      let image_path=!removeImage&&!inputUrl?editing?.image_path||null:null;
      if(selected){
        const ext={'image/png':'png','image/jpeg':'jpg','image/webp':'webp','image/gif':'gif'}[selected.type];
        if(!ext||selected.size>10*1024*1024)throw new Error('Choose a PNG, JPEG, WebP or GIF up to 10 MB.');
        uploaded=getUser().id+'/'+crypto.randomUUID()+'.'+ext;
        const {error}=await db.storage.from('tbb-post-artwork').upload(uploaded,selected,{contentType:selected.type,upsert:false});if(error)throw error;
        image_path=uploaded;
      }
      const fields={title,body:content,body_format:format,status:mode==='scheduled'?'draft':mode,scheduled_at,is_pinned:$('postAnnouncementPinned').value==='true',image_url:image_path?null:inputUrl||null,image_path};
      if(mode==='published'&&editing?.status!=='published')fields.published_at=new Date().toISOString();
      const result=editing?await db.from('tbb_post_announcements').update(fields).eq('id',editing.id).select('id').single():await db.from('tbb_post_announcements').insert({...fields,created_by:getUser().id}).select('id').single();
      if(result.error)throw result.error;
      uploaded=null;clear(false);notice(mode==='scheduled'?'Scheduled for '+centralTime(scheduled_at):'Announcement saved.');await load();
    }catch(err){if(uploaded)await db.storage.from('tbb-post-artwork').remove([uploaded]).catch(()=>{});notice(err.message||'Save failed.',true)}
    finally{busy=false;$('postAnnouncementSave').disabled=false}
  }
  function insert(before,after='',fallback='',forceMarkdown=true){
    if(format==='rich'&&visual.ready){visual.insert(before);return}
    const start=body.selectionStart,end=body.selectionEnd,chosen=body.value.slice(start,end)||fallback;
    body.setRangeText(before+chosen+after,start,end,'end');body.focus();if(forceMarkdown){format='markdown';$('postBodyFormat').value=format}updatePreview();
  }
  wirePostClipboard({body,markMarkdown:()=>{format='markdown';$('postBodyFormat').value=format},preview:updatePreview,notice});
  const markers={bold:['**','**','bold text'],italic:['*','*','italic text'],underline:['__','__','underlined text'],strike:['~~','~~','struck text'],heading:['\n## ','\n','Heading'],bullet:['\n- ','\n','List item'],number:['\n1. ','\n','List item'],quote:['\n> ','\n','Quote']};
  document.querySelectorAll('[data-post-format]').forEach(b=>b.onclick=()=>{
    const m=markers[b.dataset.postFormat];if(m)insert(...m);
    else if(b.dataset.postFormat==='link'){const url=prompt('HTTPS link');if(url&&safeUrl(url))insert('[',']('+safeUrl(url)+')','Link text')}
    else if(b.dataset.postFormat==='inline-image'){const url=prompt('HTTPS image URL');if(url&&safeUrl(url))insert('![',']('+safeUrl(url)+')','Image description')}
  });
  $('postEmojiButton').onclick=async()=>{
    const panel=$('postEmojiPanel');panel.hidden=!panel.hidden;if(panel.hidden||emojiLoaded)return;
    emojiLoaded=true;
    try{await import('https://cdn.jsdelivr.net/npm/emoji-picker-element@1.29.1/index.js');const picker=document.createElement('emoji-picker');picker.classList.add('dark');picker.addEventListener('emoji-click',e=>insert(e.detail.unicode||'','','',false));$('postEmojiPicker').append(picker)}
    catch{$('postEmojiPicker').textContent='Emoji picker unavailable. Use Windows + . or your device emoji keyboard.';emojiLoaded=false}
  };
  document.querySelectorAll('[data-post-symbol]').forEach(b=>b.onclick=()=>insert(b.dataset.postSymbol,'','',false));
  document.querySelectorAll('[data-post-filter]').forEach(b=>b.onclick=()=>setFilter(b.dataset.postFilter));
  $('postAnnouncementStatus').onchange=()=>{syncSchedule();updatePreview()};
  $('postScheduleTime').oninput=syncSchedule;$('postScheduleChoice').onchange=syncSchedule;
  $('postBodyFormat').onchange=()=>visual.switchTo($('postBodyFormat').value);
  [$('postAnnouncementTitle'),body,$('postAnnouncementPinned')].forEach(n=>n.addEventListener('input',updatePreview));
  $('postImageUrl').oninput=()=>{removeImage=false;if($('postImageUrl').value){selected=null;$('postImageFile').value=''}updatePreview()};
  $('postImageFile').onchange=()=>{selected=$('postImageFile').files[0]||null;if(selected){$('postImageUrl').value='';removeImage=false;$('postImageStatus').textContent=selected.name}updatePreview()};
  $('postImageRemove').onclick=()=>{removeImage=true;selected=null;$('postImageFile').value='';$('postImageUrl').value='';$('postImageStatus').textContent='Image will be removed from this announcement.';updatePreview()};
  $('postPreviewSize').onclick=()=>{const m=preview.classList.toggle('tbb-post-mobile');$('postPreviewSize').textContent=m?'Desktop preview':'Mobile preview'};
  form.addEventListener('submit',save);$('postAnnouncementClear').onclick=()=>clear();$('postAnnouncementRefresh').onclick=load;
  $('postNewAnnouncement').onclick=()=>{clear();form.scrollIntoView({behavior:'smooth',block:'start'})};
  clear(false);void visual.init();return {load};
}
