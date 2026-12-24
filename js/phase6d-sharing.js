import {db} from './auth.js';
let active=false;
// Explicit consent for each post; uses the existing social publishing RPC and visibility policies.
export async function offerStory(body,{bestiesOnly=false,expectedUserId=null}={}){
 if(active||!body||!String(body).trim())return;
 active=true;
 const d=document.createElement('dialog');
 d.style.cssText='width:min(440px,90vw);max-height:85vh;overflow:auto;border:1px solid #c27ca8;border-radius:14px;padding:20px;background:#fff5fb;color:#542943';
 d.innerHTML='<form><h2>Share to your Storyline?</h2><p>Your original activity is saved. Sharing is optional.</p><label>Post preview<textarea name="body" rows="6" required style="display:block;width:100%;box-sizing:border-box"></textarea></label><label>Audience<select name="audience" style="display:block;margin:8px 0"><option value="all_baddies">All Baddies</option><option value="besties_only">Besties only</option></select></label><p role="status"></p><button type="button" data-skip>Not now</button> <button type="submit">Share story</button></form>';
 document.body.append(d);const f=d.querySelector('form'), status=d.querySelector('[role=status]'), submit=f.querySelector('[type=submit]');f.elements.body.value=body;
 if(bestiesOnly){f.elements.audience.value='besties_only';f.elements.audience.querySelector('option[value="all_baddies"]').disabled=true;}
 await new Promise(resolve=>{let busy=false;const close=()=>{if(!busy)d.close()};d.querySelector('[data-skip]').onclick=close;d.oncancel=e=>{if(busy)e.preventDefault()};d.onclose=()=>{d.remove();active=false;resolve()};f.onsubmit=async e=>{e.preventDefault();if(busy)return;if(!f.elements.body.value.trim()){status.textContent="Enter a caption before sharing.";return;}busy=true;submit.disabled=true;status.textContent='Publishing…';try{if(expectedUserId){const {data,error}=await db.auth.getUser();if(error||data?.user?.id!==expectedUserId)throw Error('Account changed. Close and sign in again.');}const {error}=await db.rpc('tbb_publish_post',{p_type:'text',p_body:f.elements.body.value.trim(),p_visibility:bestiesOnly?'besties_only':f.elements.audience.value});if(error)throw error;busy=false;d.close()}catch(err){status.textContent='Could not confirm publication: '+err.message+'. Check Storyline before retrying.';busy=false;submit.disabled=false}};try{d.showModal()}catch{d.remove();active=false;resolve()}});
}
// Reading activity is opt-in, saved per account, and uses the existing post RPC.
const READING_LABELS={
 want_to_read:'Added to my TBR',
 currently_reading:'Currently reading',
 finished:'Just finished reading'
};
export function readingMilestone(before,after){
 if(before?.reading_status===after?.reading_status)return null;
 return READING_LABELS[after?.reading_status]||null;
}
export function readingAudience(settings){
 const values=[settings?.profile_visibility,settings?.bookshelf_visibility,settings?.activity_visibility];
 if(values.some(v=>!['members','friends'].includes(v)))return null;
 return values.includes('friends')?'besties_only':'all_baddies';
}
export async function readingStory(book,before,after,expectedUserId){
 if(!book?.title||!after)return;
 const milestone=readingMilestone(before,after);
 const names={...READING_LABELS,on_hold:'Paused reading',dnf:'Did not finish'};
 const lines=[];
 if(before?.reading_status!==after.reading_status)lines.push(names[after.reading_status]||'Updated my reading status');
 else if(before?.started_at!==after.started_at&&after.started_at)lines.push('Updated my reading start date');
 if(before&&before.current_page!==after.current_page)lines.push('Reading progress: '+after.current_page+(after.total_pages?' / '+after.total_pages:'')+' pages');
 if(before&&before.rating!==after.rating&&after.rating)lines.push('Rated '+after.rating+'/5');
 if(!lines.length)return;
 try{
  const {data:auth,error:authError}=await db.auth.getUser();
  if(authError||!auth?.user||auth.user.id!==expectedUserId)throw Error('Account could not be verified.');
  const {data:settings,error}=await db.from('tbb_vanity_settings')
    .select('reading_story_mode,profile_visibility,bookshelf_visibility,activity_visibility')
    .eq('user_id',auth.user.id).maybeSingle();
  if(error)throw error;
  const audience=readingAudience(settings);
  if(!audience||!['ask','auto','off'].includes(settings?.reading_story_mode))
    return 'Reading record saved. Sharing preferences could not be verified; no story was sent.';
  if(settings.reading_story_mode==='off')return;
  const bookLine=String(book.title).trim().slice(0,500)+' — '+String(book.author||'Unknown author').trim().slice(0,300);
  if(settings.reading_story_mode==='auto'){
    if(!milestone)return;
    const body='My Library · '+milestone+'\n'+bookLine;
    const {error:postError}=await db.rpc('tbb_publish_post',{
      p_type:'text',p_body:body,p_visibility:audience
    });
    if(postError)throw postError;
    return 'Reading record saved and shared to My Storyline™ / Cover Story™!';
  }
  return offerStory('My Library · '+lines.join(' · ')+'\n'+bookLine+(after.rating?'\nRating: '+after.rating+'/5':''),{bestiesOnly:audience==='besties_only',expectedUserId});
 }catch(error){
  console.warn('Reading story could not be confirmed:',error?.message);
  return 'Reading record saved. Story publication could not be confirmed. Check Cover Story before sharing again.';
 }
}
export function dreamStory(d){return offerStory('The Dreambook™ · Dream fulfilled! ✨\n'+d.title+'\nCompleted: '+d.completed_on);}
