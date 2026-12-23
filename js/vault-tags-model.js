export const DETAILS='tbb_vault_book_details';
export const TAGS='tbb_vault_tags';
export const LINKS='tbb_vault_book_tags';
export const HEX=/^#[0-9a-fA-F]{6}$/;
export const validColor=(v,fallback='#65365e')=>HEX.test(String(v||''))?String(v):fallback;
export function tagAppearance(tag){
 const start=validColor(tag.background_start),end=tag.background_end&&HEX.test(tag.background_end)?tag.background_end:null;
 return {background:end?`linear-gradient(120deg,${start},${end})`:start,color:validColor(tag.text_color,'#fff3fa'),borderColor:start};
}
export function tagLabel(tag){return [String(tag.emoji||'').trim(),String(tag.name||'').trim()].filter(Boolean).join(' ');}
export function paintTag(element,tag){
 element.textContent=tagLabel(tag);
 Object.assign(element.style,tagAppearance(tag));
 return element;
}
export function contrast(a,b){
 const l=h=>{const v=validColor(h).slice(1).match(/../g).map(x=>parseInt(x,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return .2126*v[0]+.7152*v[1]+.0722*v[2];};
 const aa=l(a),bb=l(b);return (Math.max(aa,bb)+.05)/(Math.min(aa,bb)+.05);
}

export const GENRE_MAP='tbb_vault_genre_map';
export const tagValue=id=>'tag:'+String(id);
export function resolveTagFilter(value,aliases,tags,unified){
 if(value==='18plus'||value==='all')return value;
 if(!unified)return value;
 const id=aliases.get(value);
 return id&&tags.has(String(id))?tagValue(id):'all';
}
export function assignedTagMatches(bookId,choice,assignments){
 return !choice.startsWith('tag:')||(assignments.get(String(bookId))||[]).includes(choice.slice(4));
}

export const tagKind=t=>t?.tag_kind==='genre'?'genre':'trope';
export function tagMatchesKind(t,kind){return tagKind(t)===kind;}
export function matchesTagFilters(bookId,genreChoice,tropeChoice,assignments){
 return assignedTagMatches(bookId,genreChoice,assignments)&&assignedTagMatches(bookId,tropeChoice,assignments);
}
