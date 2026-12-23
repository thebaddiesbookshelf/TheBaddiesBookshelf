// Pure page math and a lightweight reusable control for existing lists.
export function pageSlice(items,page=0,size=12){
 size=Math.max(1,Math.floor(size)||12);
 const pages=Math.max(1,Math.ceil(items.length/size));
 page=Math.min(pages-1,Math.max(0,Math.floor(page)||0));
 return {page,pages,items:items.slice(page*size,(page+1)*size),start:items.length?page*size+1:0,end:Math.min((page+1)*size,items.length),total:items.length};
}
export function createCollectionPager(targetId,render,{size=12,label='Results'}={}){
 const target=document.getElementById(targetId);
 const nav=document.createElement('nav');nav.className='shelf-pager';nav.hidden=true;nav.setAttribute('aria-label',label+' pages');
 const prev=document.createElement('button'),next=document.createElement('button'),status=document.createElement('span');
 for(const b of [prev,next]){b.type='button';b.className='library-action-btn library-secondary-btn';}
 prev.textContent='← Previous';next.textContent='Next →';status.setAttribute('aria-live','polite');
 nav.append(prev,status,next);
 target.after(nav);
 let page=0,key=null;
 function change(delta){page+=delta;render();if(!target.closest('dialog'))target.scrollIntoView({block:'start',behavior:'instant'});}
 prev.onclick=()=>change(-1);next.onclick=()=>change(1);
 return {
  reset(){page=0;},
  slice(items,signature=''){
   if(key!==signature){key=signature;page=0;}
   const data=pageSlice(items,page,size);page=data.page;
   nav.hidden=data.pages<=1;prev.disabled=!page;next.disabled=page===data.pages-1;
   status.textContent=`${data.start}–${data.end} of ${data.total} · Page ${page+1} of ${data.pages}`;
   return data.items;
  }
 };
}
