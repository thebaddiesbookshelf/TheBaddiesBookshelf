import {db} from './auth.js';
import {AUDIO_BUCKET,AUDIO_TABLE,AUDIO_REDIRECT_TABLE,safeAudioUrl} from './vault-model.js';
import {validateFile,uploadAudio} from './audiobook-studio.js';

export function parseAudioLinks(value){
  const lines=value.split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
  if(lines.length>1000)throw new Error('Add no more than 1,000 chapter links at once.');
  const seen=new Set();
  return lines.map((line,i)=>{
    const split=line.indexOf('|'),label=split<0?'Chapter '+(i+1):line.slice(0,split).trim();
    const url=safeAudioUrl(split<0?line:line.slice(split+1));
    if(!url||!label||label.length>200)throw new Error('Line '+(i+1)+': enter an HTTPS audio URL and a valid chapter label.');
    if(seen.has(url))throw new Error('Duplicate audio URL on line '+(i+1)+'.');
    seen.add(url);return {label,external_url:url};
  });
}
export function mountAudioEntry(){
  const $=id=>document.getElementById(id),source=$('bookEntryAudioSource'),links=$('bookEntryAudioLinks'),files=$('bookEntryAudioFiles'),redirect=$('bookEntryAudioRedirect'),summary=$('bookEntryAudioSummary');
  let previousRedirect=null,uploading=false;
  function sync(){
    $('bookEntryAudioLinksWrap').hidden=source.value!=='links';
    $('bookEntryAudioFilesWrap').hidden=source.value!=='files';
    links.disabled=source.value!=='links';files.disabled=source.value!=='files';
    links.required=source.value==='links';files.required=source.value==='files';
  }
  source.addEventListener('change',sync);
  window.addEventListener('beforeunload',event=>{if(uploading){event.preventDefault();event.returnValue='';}});
  function reset(){source.value='none';links.value='';files.value='';redirect.value='';previousRedirect=null;summary.textContent='';sync();}
  function setBusy(busy){$('bookEntryAudioFields').disabled=busy;sync();}
  async function getTracks(bookId){
    const {data,error}=await db.from(AUDIO_TABLE).select('id,track_no,label,external_url,storage_path').eq('book_id',bookId).order('track_no');
    if(error)throw error;return data||[];
  }
  async function load(bookId){
    const [tracks,result]=await Promise.all([getTracks(bookId),db.from(AUDIO_REDIRECT_TABLE).select('listening_url').eq('book_id',bookId).maybeSingle()]);
    if(result.error)throw result.error;
    previousRedirect=result.data?.listening_url||null;redirect.value=previousRedirect||'';
    summary.textContent=tracks.length+' attached chapter(s). Use Audiobook Studio to rename, reorder or remove existing chapters.';
  }
  function draft(){
    const target=redirect.value.trim(),url=target?safeAudioUrl(target):null;
    if(target&&!url)throw new Error('Use a secure HTTPS external listening page URL.');
    const queue=source.value==='files'?[...files.files].sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true})):[];
    queue.forEach(validateFile);
    const chapterLinks=source.value==='links'?parseAudioLinks(links.value):[];
    if(source.value==='links'&&!chapterLinks.length)throw new Error('Add at least one audio link.');
    if(source.value==='files'&&!queue.length)throw new Error('Choose at least one audio file.');
    return {files:queue,links:chapterLinks,redirect:url};
  }
  async function save(bookId,draft){
    if(!draft.files.length&&!draft.links.length&&draft.redirect===previousRedirect)return;
    const tracks=await getTracks(bookId);
    let order=tracks.reduce((max,t)=>Math.max(max,t.track_no),0),done=0;
    const existing=new Set(tracks.map(t=>t.external_url).filter(Boolean));
    const additions=draft.links.filter(t=>!existing.has(t.external_url));
    if(order+additions.length+draft.files.length>100000)throw new Error('Maximum chapter number reached.');
    if(additions.length){
      const rows=additions.map(t=>({...t,book_id:bookId,track_no:++order}));
      const {error}=await db.from(AUDIO_TABLE).insert(rows);
      if(error)throw error;
      links.value='';source.value='none';sync();
    }else if(draft.links.length){links.value='';source.value='none';sync();}
    if(draft.files.length){
      uploading=true;
      try{
        for(const file of draft.files){
          const ext=file.name.split('.').pop().toLowerCase(),path=String(bookId)+'/'+crypto.randomUUID()+'.'+ext;
          const type={mp3:'audio/mpeg',m4a:'audio/mp4',m4b:'audio/mp4',aac:'audio/aac',ogg:'audio/ogg',oga:'audio/ogg',wav:'audio/wav',flac:'audio/flac'}[ext];
          const label=file.name.replace(/\.[^.]+$/,'').slice(0,200).trim()||'Audiobook chapter';
          summary.textContent='Uploading '+(done+1)+' of '+draft.files.length+': '+file.name;
          await uploadAudio(path,file,(sent,total)=>{summary.textContent='Uploading '+(done+1)+' of '+draft.files.length+': '+Math.floor(100*sent/Math.max(total,1))+'%';});
          const {data,error}=await db.from(AUDIO_TABLE).insert({book_id:bookId,track_no:++order,label,storage_path:path,content_type:type,byte_size:file.size}).select('id').maybeSingle();
          if(error||!data){
            const check=await db.from(AUDIO_TABLE).select('id').eq('storage_path',path).maybeSingle();
            if(!check.error&&check.data){done++;continue;}
            let note='';
            if(!check.error&&!check.data){
              const cleanup=await db.storage.from(AUDIO_BUCKET).remove([path]);
              if(cleanup.error)note=' Orphaned upload may need Storage cleanup.';
            }else note=' Could not verify whether the chapter was attached.';
            throw new Error((error?.message||'Could not attach audio file.')+note);
          }
          done++;
        }
      }catch(error){
        throw new Error(done+' of '+draft.files.length+' files attached. Review Audiobook Studio before selecting remaining files. '+error.message);
      }finally{uploading=false;files.value='';source.value='none';sync();}
    }
    if(draft.redirect!==previousRedirect){
      const result=draft.redirect
        ?await db.from(AUDIO_REDIRECT_TABLE).upsert({book_id:bookId,listening_url:draft.redirect},{onConflict:'book_id'})
        :await db.from(AUDIO_REDIRECT_TABLE).delete().eq('book_id',bookId);
      if(result.error)throw result.error;
      previousRedirect=draft.redirect;
    }
    await load(bookId);
  }
  reset();return {reset,setBusy,load,draft,save};
}
