import {db,getAccess} from './auth.js';
import {supabaseUrl} from './config.js';
import {AUDIO_BUCKET,AUDIO_TABLE} from './vault-model.js';

const TYPES={mp3:'audio/mpeg',m4a:'audio/mp4',m4b:'audio/mp4',aac:'audio/aac',ogg:'audio/ogg',oga:'audio/ogg',wav:'audio/wav',flac:'audio/flac'};
const MAX_BYTES=500*1024*1024, CHUNK=6*1024*1024;
const extension=file=>String(file.name).split('.').pop().toLowerCase();
const fileTitle=file=>String(file.name).replace(/\.[^.]+$/,'').slice(0,200).trim()||'Audiobook chapter';
const sizeText=bytes=>bytes>=1024*1024?(bytes/1024/1024).toFixed(1)+' MB':Math.ceil(bytes/1024)+' KB';
const node=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
export function validateFile(file){
  if(!file||!TYPES[extension(file)])throw new Error('Choose an MP3, M4A, M4B, AAC, OGG, WAV or FLAC audio file.');
  if(file.size<=0||file.size>MAX_BYTES)throw new Error(file.name+' must be smaller than or equal to 500 MB.');
}
async function ensureAdmin(){
  const access=await getAccess();
  if(!access.user||access.status!=='approved'||!access.admin)throw new Error('Approved admin access is required.');
  return access;
}
function uploadEndpoint(){
  const url=new URL(supabaseUrl);
  if(/^[a-z0-9]+\.supabase\.co$/i.test(url.hostname))url.hostname=url.hostname.replace('.supabase.co','.storage.supabase.co');
  return new URL('/storage/v1/upload/resumable',url).href;
}
export async function uploadAudio(path,file,onProgress){
  const type=TYPES[extension(file)];
  if(file.size<=CHUNK){
    const {error}=await db.storage.from(AUDIO_BUCKET).upload(path,file,{contentType:type,upsert:false,cacheControl:'0'});
    if(error)throw error;
    onProgress(file.size,file.size);return;
  }
  // Supabase recommends TUS uploads for large files. Use the signed-in user's
  // access token; Storage independently enforces its own policies.
  const {Upload}=await import('https://cdn.jsdelivr.net/npm/tus-js-client@4/+esm');
  const {data:{session},error}=await db.auth.getSession();
  if(error||!session?.access_token)throw error||new Error('Sign in again.');
  await new Promise((resolve,reject)=>{
    const job=new Upload(file,{
      endpoint:uploadEndpoint(),retryDelays:[0,3000,5000,10000,20000],
      headers:{authorization:'Bearer '+session.access_token,'x-upsert':'false'},
      uploadDataDuringCreation:true,removeFingerprintOnSuccess:true,storeFingerprintForResuming:false,
      chunkSize:CHUNK,
      metadata:{bucketName:AUDIO_BUCKET,objectName:path,contentType:type,cacheControl:'0'},
      onBeforeRequest:async req=>{
        const {data:{session:current},error}=await db.auth.getSession();
        if(error||!current?.access_token)throw new Error('Sign in again before uploading.');
        req.setHeader('authorization','Bearer '+current.access_token);
      },
      onProgress,onError:reject,onSuccess:resolve
    });
    job.start();
  });
}
export function mountAudiobookStudio({onEditBook}={}){
  const $=id=>document.getElementById(id);
  const form=$('audioUploadForm'),files=$('audioFiles'),status=$('audioStudioStatus'),trackStatus=$('audioTrackStatus'),resultStatus=$('audioBookResultsStatus');
  let book=null,tracks=[],busy=false,uploading=false,setup=false,setupTask=null,page=0,total=0,searchSerial=0,trackSerial=0,trackReady=false;
  const size=24;
  const say=(el,message,error=false)=>{el.textContent=message;el.className=error?'error':'hq-small';};
  function sync(){
    for(const id of ['audioStudioReload','audioBookFind','audioBookSearch','audioBookCollection','audioCloseEditor','audioFiles','audioEditDetails','audioAddBook'])$(id).disabled=busy;
    $('audioBookPrev').disabled=busy||page===0;$('audioBookNext').disabled=busy||(page+1)*size>=total;
    $('audioUploadButton').disabled=busy||!trackReady||!book||!files.files.length;
    for(const ele of $('audioBookResults').querySelectorAll('button'))ele.disabled=busy;
    for(const ele of $('audioTrackRows').querySelectorAll('button,input'))ele.disabled=busy;
  }
  function setBusy(value){busy=value;sync();}
  function fileQueue(){
    $('audioFileQueue').replaceChildren(...[...files.files].sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true})).map(f=>node('div',f.name+' · '+sizeText(f.size))));
    sync();
  }
  files.addEventListener('change',fileQueue);
  window.addEventListener('beforeunload',event=>{if(uploading){event.preventDefault();event.returnValue='';}});
  function closeEditor(){
    if(busy)return;
    ++trackSerial;book=null;tracks=[];trackReady=false;form.reset();fileQueue();$('audioBookEditor').hidden=true;
    $('audioTrackRows').replaceChildren();
    for(const b of $('audioBookResults').querySelectorAll('button'))b.classList.remove('selected');
  }
  $('audioCloseEditor').onclick=closeEditor;
  $('audioEditDetails').onclick=()=>{if(book&&!busy)onEditBook?.(book);};
  async function search(){
    if(busy||!setup)return;
    const serial=++searchSerial;
    say(resultStatus,'Finding catalog titles…');
    $('audioBookResults').replaceChildren();
    try{
      let query=db.from('tbb_books').select('id,title,author,collection,series_id,book_number',{count:'exact'});
      const collection=$('audioBookCollection').value;
      if(collection!=='all')query=query.eq('collection',collection);
      const term=$('audioBookSearch').value.trim().replace(/[%,()"]/g,' ').trim();
      if(term)query=query.or(`title.ilike.%${term}%,author.ilike.%${term}%`);
      const {data,count,error}=await query.order('title',{ascending:true}).order('id',{ascending:true}).range(page*size,(page+1)*size-1);
      if(serial!==searchSerial)return;
      if(error)throw error;
      total=count??0;
      $('audioBookPage').textContent=total?`Page ${page+1} of ${Math.ceil(total/size)}`:'No results';
      say(resultStatus,`${total.toLocaleString()} matching titles`);
      for(const result of data||[]){
        const button=node('button');button.type='button';button.dataset.bookId=String(result.id);button.classList.toggle('selected',String(result.id)===String(book?.id));
        button.append(node('strong',result.title),node('small',`${result.author||'Unknown author'} · ${result.collection}${result.book_number!=null?' · Book '+result.book_number:''}`));
        button.onclick=()=>void choose(result,button);
        $('audioBookResults').append(button);
      }
    }catch(error){if(serial===searchSerial){total=0;say(resultStatus,error.message||'Catalog unavailable.',true);}}
    finally{if(serial===searchSerial)sync();}
  }
  async function choose(result,button){
    if(busy)return;
    book=result;tracks=[];trackReady=false;form.reset();fileQueue();
    for(const b of $('audioBookResults').querySelectorAll('button'))b.classList.toggle('selected',b===button||b.dataset.bookId===String(result.id));
    $('audioSelectedTitle').textContent=result.title;
    $('audioSelectedMeta').textContent=`${result.author||'Unknown author'} · ${result.collection}`;
    $('audioBookEditor').hidden=false;
    await loadTracks();
    if(book===result)$('audioBookEditor').scrollIntoView({block:'start',behavior:'smooth'});
  }
  async function loadTracks(){
    if(!book)return;
    const serial=++trackSerial,selected=book;
    trackReady=false;sync();say(trackStatus,'Loading existing chapters…');$('audioTrackRows').replaceChildren();
    try{
      const {data,error}=await db.from(AUDIO_TABLE).select('id,book_id,track_no,label,storage_path,byte_size,external_url').eq('book_id',selected.id).order('track_no',{ascending:true});
      if(serial!==trackSerial||book!==selected)return;
      if(error)throw error;
      tracks=data||[];trackReady=true;
      for(const t of tracks)renderRow(t);
      if(!tracks.length)$('audioTrackRows').append(node('p','No audiobook files attached yet.','hq-small'));
      say(trackStatus,`${tracks.length} attached audio file${tracks.length===1?'':'s'}.`);
    }catch(error){if(serial===trackSerial)say(trackStatus,error.message||'Could not load tracks.',true);}
    finally{if(serial===trackSerial)sync();}
  }
  function renderRow(track){
    const row=node('article',undefined,'audio-track-row');
    const orderLabel=node('label','Order'),order=node('input');order.type='number';order.min='1';order.max='100000';order.step='1';order.value=String(track.track_no);orderLabel.append(order);
    const nameLabel=node('label',track.external_url?'Linked chapter':'Chapter / file name'),name=node('input');name.maxLength=200;name.value=track.label;nameLabel.append(name);
    if(track.external_url)nameLabel.append(node('small','External audio link · remove/re-add to replace.','hq-small'));
    const actions=node('div',undefined,'audio-row-actions');
    const save=node('button','Save');save.type='button';
    const remove=node('button','Remove');remove.type='button';
    save.onclick=async()=>{
      if(busy)return;
      const n=Number(order.value),label=name.value.trim();
      if(!Number.isInteger(n)||n<1||n>100000||!label||label.length>200){say(trackStatus,'Enter a unique positive chapter number and label.',true);return;}
      if(tracks.some(t=>t.id!==track.id&&t.track_no===n)){say(trackStatus,'That chapter number is already used. Choose a free number first.',true);return;}
      setBusy(true);
      try{
        await ensureAdmin();
        const {data,error}=await db.from(AUDIO_TABLE).update({track_no:n,label}).eq('id',track.id).select('id').maybeSingle();
        if(error||!data)throw error||new Error('No chapter was updated.');
        await loadTracks();say(trackStatus,'Chapter updated.');
      }catch(error){say(trackStatus,error.message,true);}
      finally{setBusy(false);}
    };
    remove.onclick=async()=>{
      if(busy||!confirm('Remove "'+track.label+'" from this audiobook? The ebook and book catalog record will stay.'))return;
      setBusy(true);
      try{
        await ensureAdmin();
        const {data,error}=await db.from(AUDIO_TABLE).delete().eq('id',track.id).select('id').maybeSingle();
        if(error||!data)throw error||new Error('No chapter was removed.');
        const {error:storageError}=track.storage_path?await db.storage.from(AUDIO_BUCKET).remove([track.storage_path]):{error:null};
        await loadTracks();
        say(trackStatus,storageError?'Chapter removed from the Vault, but file cleanup failed. Ask an admin to remove the orphaned file in Storage: '+track.storage_path:'Chapter removed.',Boolean(storageError));
      }catch(error){say(trackStatus,error.message||'Could not remove chapter.',true);}
      finally{setBusy(false);}
    };
    actions.append(save,remove);row.append(orderLabel,nameLabel,actions);$('audioTrackRows').append(row);
  }
  form.addEventListener('submit',async event=>{
    event.preventDefault();if(busy||!book||!trackReady||!files.files.length)return;
    const selected=book,queue=[...files.files].sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true}));
    try{queue.forEach(validateFile);}catch(error){say(trackStatus,error.message,true);return;}
    if(!confirm(`Attach ${queue.length} audio file(s) to "${selected.title}"? Only upload audio you are authorized to distribute.`))return;
    setBusy(true);uploading=true;
    const progress=$('audioUploadProgress');progress.hidden=false;progress.value=0;
    let complete=0,failed='',trackNo=tracks.reduce((max,t)=>Math.max(max,t.track_no),0)+1;
    try {
      await ensureAdmin();
      for(const file of queue){
        if(trackNo>100000)throw new Error('Maximum chapter number reached.');
        const path=String(selected.id)+'/'+crypto.randomUUID()+'.'+extension(file);
        say(trackStatus,`Uploading ${complete+1} of ${queue.length}: ${file.name}`);
        let stored=false;
        try{
          await uploadAudio(path,file,(sent,totalBytes)=>{progress.value=Math.min(100,100*(complete+sent/Math.max(1,totalBytes))/queue.length);});
          stored=true;
          const {data,error}=await db.from(AUDIO_TABLE).insert({book_id:selected.id,track_no:trackNo,label:fileTitle(file),storage_path:path,content_type:TYPES[extension(file)],byte_size:file.size}).select('id').maybeSingle();
          if(error||!data)throw error||new Error('Could not attach the file.');
          complete++;trackNo++;progress.value=100*complete/queue.length;
        }catch(error){
          if(stored){
            // If the insert response was interrupted, verify the metadata first.
            // Never delete a file that actually has a committed chapter.
            const check=await db.from(AUDIO_TABLE).select('id').eq('storage_path',path).maybeSingle();
            if(!check.error&&check.data){complete++;trackNo++;progress.value=100*complete/queue.length;continue;}
            if(!check.error&&!check.data){
              const cleanup=await db.storage.from(AUDIO_BUCKET).remove([path]);
              if(cleanup.error)failed=' File cleanup also failed: '+path+'.';
            }else failed=' Could not confirm attachment; check Storage and chapter list before retrying: '+path+'.';
          }
          throw new Error((error.message||'Upload failed.')+failed);
        }
      }
      form.reset();fileQueue();await loadTracks();say(trackStatus,`Published ${complete} audiobook file(s) under this existing title.`);
    }catch(error){
      await loadTracks();
      say(trackStatus,`${complete} of ${queue.length} attached. ${error.message} Check the chapter list before retrying any unfinished files; already published chapters will not be removed.`,true);
    }finally{uploading=false;progress.hidden=true;setBusy(false);}
  });
  $('audioBookFind').onclick=()=>{page=0;void search();};
  $('audioBookSearch').addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();page=0;void search();}});
  $('audioBookCollection').onchange=()=>{page=0;void search();};
  $('audioBookPrev').onclick=()=>{if(page>0){page--;void search();}};
  $('audioBookNext').onclick=()=>{if((page+1)*size<total){page++;void search();}};
  async function load(){
    if(busy)return;
    if(setupTask)return setupTask;
    setupTask=(async()=>{
      say(status,'Checking audiobook setup…');
      setup=false;$('audioStudioTools').hidden=true;
      try{
        await ensureAdmin();
        const {error}=await db.from(AUDIO_TABLE).select('id',{count:'exact',head:true});
        if(error)throw error;
        setup=true;$('audioStudioTools').hidden=false;say(status,'Audiobook Studio ready. Select a title to attach chapters.');
        page=0;await search();if(book)await loadTracks();
      }catch(error){say(status,'Audiobook setup unavailable. Run the Phase 03 SQL migration in your existing Supabase project and check policies. '+(error.message||''),true);}
    })();
    try{await setupTask;}finally{setupTask=null;}
  }
  $('audioStudioReload').onclick=()=>void load();
  async function openBook(newBook){
    if(busy)throw new Error('Wait until the current audiobook upload is finished.');
    if(setupTask)await setupTask;else if(!setup)await load();
    if(!setup)throw new Error('Audiobook setup is unavailable; run the Phase 03 migration.');
    $('audioBookSearch').value=newBook.title; $('audioBookCollection').value='all'; page=0; await search();
    await choose(newBook,null);
  }
  return {load,openBook};
}
