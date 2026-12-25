// Keep only the title ID in the navigation request. The player host resolves
// the current book, chapters and permissions from Supabase itself.
export function openSitewideListening(bookId){
  const id=String(bookId);
  if(!id||id.length>128)return;
  try{
    if(window.parent!==window&&window.parent.location.origin===location.origin&&
      window.parent.location.pathname.endsWith('/listening-room.html')&&
      window.parent.document.getElementById('listening-page')?.contentWindow===window){
      window.parent.postMessage({type:'tbb-listen-book',bookId:id},location.origin);
      return;
    }
  }catch{}
  const room=new URL('listening-room.html',location.href);
  room.searchParams.set('book',id);
  room.searchParams.set('page',location.pathname+location.search+location.hash);
  location.assign(room.href);
}
