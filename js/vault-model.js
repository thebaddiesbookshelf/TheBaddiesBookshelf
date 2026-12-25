// Pure catalog operations. A format belongs to a title, never a duplicate title.
export const GENRES = {
  'dark-romance':'Dark Romance', erotica:'Erotica', thriller:'Thriller / Mystery',
  historicalfiction:'Historical Fiction', literaryfiction:'Literary Fiction',
  nonfiction:'Nonfiction', scifi:'Sci-Fi', manga:'Manga / Graphic Novel',
  ya:'YA / Middle Grade', horror:'Horror', romantasy:'Romantasy', fantasy:'Fantasy',
  urban:'Urban', romance:'Romance', cozy:'Cozy', classic:'Classics'
};
const GENRE_RULES = [
 ['dark-romance',/dark romance/],['erotica',/erotica|smut/],['thriller',/thriller|mystery|suspense|crime/],
 ['historicalfiction',/historical fiction/],['literaryfiction',/literary fiction/],
 ['nonfiction',/non fiction|nonfiction|memoir|biography|self help/],
 ['scifi',/science fiction|sci fi|scifi|dystopi/],['manga',/graphic novel|manga|comic/],
 ['ya',/young adult|middle grade|\bya\b/],['horror',/horror/],
 ['romantasy',/romantasy|romantic fantasy|fantasy romance/],
 ['fantasy',/fantasy|paranormal|magic|romantasy/],['urban',/urban/],
 ['romance',/romance|romantic|romantasy/],['cozy',/cozy|cosy/],['classic',/classic/]
];
export const normalize = value => String(value??'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim().replace(/[^\p{L}\p{N}]+/gu,' ');
export function genreKeys(book) {
  const tag = normalize(book.main_tag);
  return GENRE_RULES.filter(([,rule])=>rule.test(tag)).map(([key])=>key);
}
export const isAdult = book => String(book.collection??'').toLowerCase().startsWith('adult-') || /(^| )(erotica|smut|18 plus|18 adult)( |$)/.test(normalize(book.main_tag)) || /18\s*\+/.test(String(book.main_tag??''));
export function ebookUrl(book) {
  try {const u=new URL(String(book.download_url??'').trim());return u.protocol==='https:'?u.href:null;}catch{return null;}
}
export function safeAudioUrl(value) {
  try {const u=new URL(String(value??'').trim());return u.protocol==='https:'&&!u.username&&!u.password&&u.href.length<=2048?u.href:null;}catch{return null;}
}
export const AUDIO_REDIRECT_TABLE='tbb_vault_audio_redirects';
export const bookCanListen = (book,tracks) => (tracks.get(String(book.id))||[]).length>0 || Boolean(safeAudioUrl(book.audio_redirect_url));
export function filterBooks(books,seriesNames,tracks,filters) {
  const {adultAllowed,search='',genre='all',format='all',collection='all'}=filters;
  const term=normalize(search);
  return books.filter(book=>{
    const adult=isAdult(book);
    if(adult&&!adultAllowed) return false;
    if(collection!=='all'&&book.collection!==collection) return false;
    if(genre!=='all'&&(genre==='18plus'?!adult:!genreKeys(book).includes(genre))) return false;
    const ebook=Boolean(ebookUrl(book)),audio=bookCanListen(book,tracks);
    if(format==='ebook'&&!ebook||format==='audio'&&!audio||format==='both'&&!(ebook&&audio))return false;
    const series=seriesNames.get(String(book.series_id))||'';
    const haystack=normalize([book.title,book.author,series].join(' '));
    return !term||term.split(' ').every(word=>haystack.includes(word));
  });
}
const collator=new Intl.Collator(undefined,{sensitivity:'base',numeric:true});
const compare=(a,b)=>collator.compare(String(a??''),String(b??''));
const sequence=book=>book.book_number!=null&&String(book.book_number).trim()!==''&&Number.isFinite(Number(book.book_number))?Number(book.book_number):Infinity;
export function orderSeries(books) {
  return [...books].sort((a,b)=>sequence(a)-sequence(b)||compare(a.title,b.title)||compare(a.id,b.id));
}
export function buildTiles(books,seriesNames,view,sort) {
  const groups=new Map(),tiles=[];
  for(const book of books) {
    if(view==='grouped'&&book.series_id!=null&&String(book.series_id)!=='') {
      const key=String(book.series_id);
      if(!groups.has(key))groups.set(key,[]);
      groups.get(key).push(book);
    } else tiles.push({kind:'book',book,title:book.title,author:book.author,key:String(book.id)});
  }
  for(const [key,items] of groups) {
    const ordered=orderSeries(items), name=seriesNames.get(key)||ordered[0].title+' series';
    tiles.push({kind:'series',key,items:ordered,title:name,author:ordered[0].author});
  }
  return tiles.sort((a,b)=>sort==='author'?compare(a.author,b.author)||compare(a.title,b.title):sort==='title-desc'?compare(b.title,a.title)||compare(a.author,b.author):compare(a.title,b.title)||compare(a.author,b.author));
}
export const AUDIO_BUCKET='tbb-vault-audiobooks';
export const AUDIO_TABLE='tbb_vault_audio_tracks';
