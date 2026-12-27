import {db} from './auth.js';
const $=id=>document.getElementById(id);
const make=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
export const icons={calendar:'fa-calendar-days',book:'fa-book-open-reader',movie:'fa-clapperboard',focus:'fa-stopwatch',heart:'fa-heart',sparkle:'fa-star',community:'fa-people-group',trophy:'fa-trophy',ghost:'fa-ghost'};
export function safeEventUrl(value,{image=false}={}){
  const s=String(value||'').trim();
  if(!s)return '';
  if(image&&/^assets\/images\/[a-zA-Z0-9 _./%-]+$/.test(s)&&!s.includes('..')&&!/%2e/i.test(s))return s;
  if(!image&&/^[a-zA-Z0-9_-]+\.html(?:#[a-zA-Z0-9_-]+)?$/.test(s))return s;
  try{const u=new URL(s);return u.protocol==='https:'&&!u.username&&!u.password?u.href:''}catch{return ''}
}
function button(label,url,cls){
  const a=make('a',label||'View details',cls);const safe=safeEventUrl(url);
  if(!safe){if(!label)return null;const placeholder=make('span',label,cls);placeholder.setAttribute('aria-disabled','true');return placeholder}a.href=safe;
  if(/^https:\/\//.test(safe)){a.target='_blank';a.rel='noopener noreferrer'}
  return a;
}
function art(row,cls){
  const div=make('div',undefined,cls),src=safeEventUrl(row.image_url,{image:true});
  if(src){const img=make('img');img.src=src;img.alt=row.title;img.loading='lazy';img.referrerPolicy='no-referrer';img.onerror=()=>{img.remove();div.append(make('span','✧','tbb-event-placeholder'))};div.append(img)}
  else div.append(make('span','✧','tbb-event-placeholder'));
  return div;
}
export function renderEvent(row,place='upcoming'){
  if(place==='home'){
    const article=make('article',undefined,'event-preview-card icon-event-card');
    const icon=make('div',undefined,'event-icon'),i=make('i',undefined,'fa-solid '+(icons[row.icon]||icons.calendar));i.setAttribute('aria-hidden','true');icon.append(i);
    const content=make('div',undefined,'event-card-content');content.append(make('span',row.category,'event-type'),make('h3',row.title),make('p',row.date_label,'event-date'),make('p',row.description));
    const link=button(row.button_label||'View event',row.button_url||'events.html#upcoming-events','card-btn');if(link)content.append(link);article.append(icon,content);return article;
  }
  if(place==='past'){
    const card=make('article',undefined,'highlight-card');card.append(art(row,'highlight-image'));
    const content=make('div',undefined,'highlight-content');content.append(make('span',row.date_label),make('h3',row.title),make('p',row.description));const link=button(row.button_label,row.button_url);if(link)content.append(link);card.append(content);return card;
  }
  const card=make('article',undefined,'event-card'+(row.is_featured?' event-card-featured':''));
  const img=art(row,'event-art event-art-image');if(row.is_featured)img.append(make('span','Featured Event','event-status'));card.append(img);
  const content=make('div',undefined,'event-card-content');content.append(make('span',row.category,'event-category'),make('h3',row.title),make('p',row.date_label,'event-date'),make('p',row.description,'event-description'));
  if(row.tags?.length){const tags=make('div',undefined,'event-tags');row.tags.forEach(t=>tags.append(make('span',t)));content.append(tags)}
  const link=button(row.button_label,row.button_url,'event-btn');if(link)content.append(link);card.append(content);return card;
}
export function renderSpotlight(row){
  const wrap=make('div',undefined,'event-spotlight'),content=make('div',undefined,'spotlight-content');
  content.append(make('span',row.date_label,'spotlight-month'),make('span',row.category||'Monthly Event Theme','spotlight-label'),make('h2',row.title),make('p',row.description));
  const b=button(row.button_label,row.button_url,'btn btn-primary');if(b)content.append(b);
  const deco=(side,names)=>{const n=make('div',undefined,'spotlight-decoration spotlight-'+side);n.setAttribute('aria-hidden','true');names.forEach(x=>n.append(make('i',undefined,'fa-solid fa-'+x)));return n};
  const halloween=row.title==='Haunted Hollow';
  wrap.append(deco('left',halloween?['ghost','skull']:['star','book']),content,deco('right',halloween?['crow','moon']:['heart','moon']));
  if(row.image_url)content.append(art(row,'event-spotlight-art'));return wrap;
}
async function publicCards(){
  const targets=[$('tbbUpcomingCards'),$('tbbPastCards'),$('tbbEventSpotlight'),$('tbbHomeEventCards')].filter(Boolean);if(!targets.length)return;
  try{
    const {data,error}=await db.from('tbb_event_cards').select('id,title,category,date_label,description,tags,image_url,button_label,button_url,placement,is_featured,home_visible,sort_order,home_order,icon').eq('published',true).order('sort_order',{ascending:true}).order('id',{ascending:true});
    if(error)throw error;
    const rows=data||[];
    for(const [id,place] of [['tbbUpcomingCards','upcoming'],['tbbPastCards','past'],['tbbHomeEventCards','home']]){
      const node=$(id);if(!node)continue;
      const list=place==='home'?rows.filter(r=>r.placement==='upcoming'&&r.home_visible).sort((a,b)=>a.home_order-b.home_order):rows.filter(r=>r.placement===place);
      node.replaceChildren(...list.map(r=>renderEvent(r,place)));
      if(!list.length)node.append(make('p',place==='past'?'No past highlights yet.':'More events are coming soon.','event-section-intro'));
    }
    const spot=$('tbbEventSpotlight');if(spot){const row=rows.find(r=>r.placement==='spotlight');spot.hidden=!row;if(row)spot.replaceChildren(renderSpotlight(row));else spot.replaceChildren()}
  }catch(error){
    console.warn('Live event cards could not be loaded:',error?.message||error);
    const note=make('p','Live event updates are temporarily unavailable. Showing the last built-in event listings.','tbb-event-load-note');
    note.setAttribute('role','status');targets[0].before(note);
  }
}
void publicCards();
