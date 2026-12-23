// Native Storyline navigation and one always-visible, accessible back-to-top button.
(function(){
 if(document.documentElement.hasAttribute('data-tbb-social-frame'))return;
 const header=document.querySelector('.storyline-header');
 const button=document.getElementById('storylineBackTop');
 const reducedMotion=()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches;
 function top(){
  window.scrollTo({top:0,behavior:reducedMotion()?'auto':'smooth'});
 }
 button?.addEventListener('click',top);
 function hasDraft(){
  return [...document.querySelectorAll('#postBody,#profilePostBody,#postPhotos,#profilePostPhotos,#coverPhotoFile,#pollOptions input,#profilePollOptions input')]
   .some(e=>e.type==='file'?Boolean(e.files?.length):typeof e.value==='string'&&e.value.trim()!=='');
 }
 header?.addEventListener('click',event=>{
  const a=event.target.closest('a[href]');
  if(!a||event.defaultPrevented||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey||event.button!==0)return;
  const target=new URL(a.href,location.href);
  if(target.pathname===location.pathname&&target.search===location.search){
   event.preventDefault();top();return;
  }
  if(hasDraft()&&!confirm('You have an unsent post or photo. Leave this tab and discard the draft?'))event.preventDefault();
 });
})();
