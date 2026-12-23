// Section routing only: all original feature modules and dialog nodes stay mounted.
const panels=[...document.querySelectorAll('[data-shelf-panel]')];
const ids=new Set(panels.map(p=>p.id));
const journal=new Set(['readingDiary','quoteVault','writingStudio']);
const aliases={collection:'myLibrary',library:'myLibrary',literaryJournal:'readingDiary',goals:'readingGoals'};
const getPanel=hash=>{const key=String(hash||'').replace(/^#/,'');return ids.has(key)?key:aliases[key]||'overview';};
function show(id,{focus=false}={}){
 id=getPanel(id);
 for(const panel of panels)panel.hidden=panel.id!==id;
 const nav=document.getElementById('shelfJournalNav');
 nav.hidden=!journal.has(id);
 for(const a of document.querySelectorAll('[data-shelf-nav]')){
  if(a.dataset.shelfNav===(journal.has(id)?'journal':id))a.setAttribute('aria-current','page');
  else a.removeAttribute('aria-current');
 }
 for(const a of nav.querySelectorAll('[data-shelf-journal]')){
  if(a.dataset.shelfJournal===id)a.setAttribute('aria-current','page');
  else a.removeAttribute('aria-current');
 }
 if(focus){
  const heading=document.getElementById(id)?.querySelector('h2');
  if(heading){heading.tabIndex=-1;heading.focus({preventScroll:true});}
  window.scrollTo({top:0,behavior:'instant'});
 }
 document.dispatchEvent(new CustomEvent('tbb-bookshelf-panel',{detail:{id}}));
}
document.addEventListener('click',e=>{
 const a=e.target.closest('a[href^="#"]');
 if(!a||!a.closest('.bookshelf-shell')||e.defaultPrevented||e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
 const id=a.hash.slice(1);
 if(!ids.has(id)&&!Object.hasOwn(aliases,id))return;
 e.preventDefault();
 if(a.dataset.libraryStatus){
  const select=document.getElementById('libraryStatusFilter');
  select.value=a.dataset.libraryStatus;select.dispatchEvent(new Event('change'));
 }
 if(location.hash!=='#'+id)history.pushState(null,'','#'+id);
 show(id,{focus:true});
});
window.addEventListener('popstate',()=>show(location.hash));
window.addEventListener('hashchange',()=>show(location.hash));
show(location.hash);
