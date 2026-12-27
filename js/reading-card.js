/* Reading update presentation only. Existing post IDs, visibility and actions stay intact. */
const variants = [
  [/^Added to my TBR$/, 'tbr', '🎀 Added to TBR', 'Another one for the ever-growing TBR…'],
  [/^Currently reading$/, 'reading', '📖 Currently Reading', 'A new chapter begins…'],
  [/^Just finished reading$/, 'finished', '✦ Finished Reading', "And that's another story closed!"],
  [/^Paused reading$/, 'paused', 'On Hold', 'A little reading intermission…'],
  [/^Did not finish$/, 'dnf', 'Did Not Finish', 'Not every story is meant for me.'],
  [/^Reading progress: /, 'reading', 'Reading Progress', 'One page at a time…'],
  [/^(Rated |Updated my rating)/, 'finished', 'Rating Updated', 'My thoughts are in…'],
  [/^Updated my (reading status|reading start date|finish date)$/, 'reading', 'Reading Update', 'A little bookshelf update…']
];
const marker = 'TBB book card: ';
const normalized = s => String(s ?? '').trim();
function node(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
function safeCover(value) {
  try {
    const u = new URL(value);
    if (u.protocol !== 'https:' || u.username || u.password || u.port ||
        /(^localhost$|\.localhost$|\.local$|^\d+\.\d+\.\d+\.\d+$|^\[)/i.test(u.hostname) ||
        /\/storage\/v1\/object\/(sign|authenticated)\//i.test(u.pathname) ||
        [...u.searchParams.keys()].some(k => /token|signature|credential|secret|auth|key|expires/i.test(k))) return null;
    return u.href.length <= 1600 ? u.href : null;
  } catch { return null; }
}
function validDetails(line) {
  return variants.some(([pattern]) => pattern.test(line));
}
export function parseReadingCard(post) {
  if (post?.post_type !== 'text' || typeof post.body !== 'string') return null;
  const rows = post.body.trim().split(/\r?\n/);
  if (rows.length !== 2 && rows.length !== 3) return null;
  const heading = rows[0].match(/^(My Library|My Collection) · (.+)$/);
  if (!heading) return null;
  const details = heading[2].split(' · ');
  if (!details.every(validDetails)) return null;
  const match = variants.find(([pattern]) => pattern.test(details[0]));
  const split = rows[1].lastIndexOf(' — ');
  if (!match || split <= 0) return null;
  const title = normalized(rows[1].slice(0,split)), author = normalized(rows[1].slice(split+3));
  if (!title || !author) return null;
  let meta = {};
  if (rows.length === 3) {
    if (!rows[2].startsWith(marker)) return null;
    try { meta = JSON.parse(rows[2].slice(marker.length)); } catch { return null; }
    if (!meta || typeof meta !== 'object' || Array.isArray(meta)) return null;
  }
  return {title,author,sourceLabel:heading[1],kind:match[1],label:match[2],caption:match[3],details,
    lookupTitle:typeof meta.title === 'string' && meta.title === title ? meta.title : title,
    source:['official','community','personal'].includes(meta.source)?meta.source:null,
    id:typeof meta.id==='string' && /^[a-f0-9-]{36}$/i.test(meta.id)?meta.id:null,
    cover:meta.source==='personal' ? safeCover(meta.cover) : null,
    series:typeof meta.series==='string'?meta.series.slice(0,200):null,
    raw:rows.slice(0,2).join('\n'), metadata:rows[2]||null};
}
export function readingCardBody(body, book) {
  const meta = {source:book.source,id:String(book.id||''),title:normalized(book.title).slice(0,500)};
  if (book.series_name) meta.series = normalized(book.series_name).slice(0,140) +
    (book.book_number?' · Book '+normalized(book.book_number).slice(0,30):'');
  // Only explicitly shared personal covers; never copy authenticated or signed URLs.
  if (book.source === 'personal') {
    const url = safeCover(book.cover_url);
    if (url) meta.cover = url;
  }
  const out = body+'\n'+marker+JSON.stringify(meta);
  return out.length <= 5000 ? out : body;
}
export function readingEditText(post) { return parseReadingCard(post)?.raw ?? post.body; }
export function readingEditedBody(post, edited) {
  const before = parseReadingCard(post);
  const after = parseReadingCard({...post,body:edited});
  if (before?.metadata && after && before.title===after.title && before.author===after.author) {
    const out = edited+'\n'+before.metadata;
    if(out.length<=5000) return out;
  }
  return edited;
}
const isAdult = book => String(book.collection||'').toLowerCase().startsWith('adult-') ||
  /(erotica|smut|18\s*\+|18 plus|18 adult)/.test(String(book.main_tag||'').toLowerCase());
const cache = new WeakMap();
async function adultViewer(db, user) {
  // Fail closed: even an admin without a verified adult age uses the safe fallback.
  if (!user?.id) return false;
  const {data,error} = await db.from('tbb_member_age_groups').select('age_group').eq('user_id',user.id).maybeSingle();
  return !error && data?.age_group==='adult';
}
async function resolveCover(db, user, post, info) {
  if (info.cover) return info.cover;
  const sources = info.source ? [info.source] : ['official','community',...(post.author_id===user?.id?['personal']:[])];
  const config = {
    official:['tbb_books','id,title,author,cover_url,cover_storage_path,collection,main_tag,is_archived'],
    community:['tbb_community_books','id,title,author,cover_url,is_archived'],
    personal:['tbb_personal_books','id,title,author,cover_url,user_id']
  };
  for (const source of sources) {
    if (source==='personal' && post.author_id!==user?.id) continue;
    const [table,fields]=config[source];
    let q=db.from(table).select(fields);
    if (source==='personal') q=q.eq('user_id',user.id);
    else q=q.eq('is_archived',false);
    if (info.id && info.source===source) q=q.eq('id',info.id);
    else q=q.eq('title',info.title).eq('author',info.author);
    const {data,error}=await q.limit(2);
    if (error || data?.length!==1) continue;
    const book=data[0];
    if (normalized(book.title)!==info.title || normalized(book.author)!==info.author) continue;
    if (source==='official' && isAdult(book) && !(await adultViewer(db,user))) return null;
    let cover=book.cover_url;
    if (source==='official' && book.cover_storage_path) {
      const {data:storage}=db.storage.from('tbb-book-covers').getPublicUrl(book.cover_storage_path);
      cover=storage?.publicUrl||cover;
    }
    if (safeCover(cover)) return safeCover(cover);
  }
  return null;
}
function cachedCover(db,user,post,info) {
  if (!db || !user?.id) return Promise.resolve(null);
  let entries=cache.get(db);
  if (!entries) cache.set(db,entries=new Map());
  const key=JSON.stringify([user.id,post.author_id,info.source,info.id,info.title,info.author,info.cover]);
  const item=entries.get(key);
  if(item && Date.now()-item.at<60000) return item.promise;
  if(entries.size>=200) entries.clear();
  const promise=resolveCover(db,user,post,info).catch(()=>null);
  entries.set(key,{at:Date.now(),promise});
  return promise;
}
export function renderReadingCard(post, db, user) {
  const info=parseReadingCard(post);
  if (!info) return null;
  const card=node('section','tbb-reading-card tbb-reading-card--'+info.kind);
  card.setAttribute('aria-label',info.label);
  card.append(node('p','tbb-reading-caption','୨ৎ '+info.caption));
  const layout=node('div','tbb-reading-layout');
  const cover=node('div','tbb-reading-cover');
  const placeholder=node('span','tbb-reading-placeholder','✧');
  placeholder.setAttribute('aria-hidden','true');
  cover.append(placeholder);
  const copy=node('div','tbb-reading-copy');
  const suffix=info.title.match(/^(.*?)\s+\(([^()]+),\s*#([\d.]+)\)$/);
  const displayTitle=suffix?.[1]||info.title, displaySeries=info.series||(suffix?suffix[2]+' · Book '+suffix[3]:null);
  copy.append(node('h3','tbb-reading-title',displayTitle),node('p','tbb-reading-author',info.author));
  if(displaySeries) copy.append(node('p','tbb-reading-series',displaySeries));
  copy.append(node('span','tbb-reading-status',info.label));
  const detail=info.details.filter((x,i)=>i>0 || /^Reading progress:|^Rated /.test(x));
  if (detail.length) copy.append(node('p','tbb-reading-details',detail.join(' · ')));
  copy.append(node('p','tbb-reading-source','From '+info.sourceLabel+' ♡'));
  layout.append(cover,copy);card.append(layout);
  void cachedCover(db,user,post,info).then(url=>{
    if(!url)return;
    const img=node('img');
    img.alt='';img.loading='lazy';img.decoding='async';img.referrerPolicy='no-referrer';
    img.addEventListener('load',()=>{placeholder.hidden=true;});
    img.addEventListener('error',()=>{img.remove();placeholder.hidden=false;});
    img.src=url;cover.append(img);
  });
  return card;
}
