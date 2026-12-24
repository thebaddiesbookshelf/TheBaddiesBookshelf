import { db } from './auth.js';
export const bucket = 'tbb-team-artwork';
export const fields = [
 ['pronouns','Pronouns'],['timezone','Timezone'],['baddie_since','Baddie Since'],['team_since','On the Team Since'],
 ['favorite_genres','Favorite Genres'],['favorite_tropes','Favorite Tropes'],['favorite_books','Favorite Books'],['favorite_authors','Favorite Authors'],
 ['beyond_bookshelf','Beyond the Bookshelf'],['personal_note','A Little Note from Me'],['corner_label','My Little Corner link title'],['corner_url','My Little Corner URL']
];
export const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
export const button=(text,fn,cls)=>{const n=el('button',text,cls);n.type='button';n.onclick=fn;return n;};
export const $=id=>document.getElementById(id);
export const founder=m=>Array.isArray(m.departments)&&m.departments.includes('founder');
export const color=(v,f='#F49AC2')=>/^#[\da-f]{6}$/i.test(v||'')?v:f;
export const safeUrl=v=>{try{const u=new URL(v);return u.protocol==='https:'?u.href:null;}catch{return null;}};
export async function query(p){const {data,error}=await p;if(error)throw error;return data;}
export async function artworkUrl(path){if(!path)return null;try{const {data,error}=await db.storage.from(bucket).createSignedUrl(path,900);return error?null:data?.signedUrl||null;}catch{return null;}}
export function art(url,name){if(!url)return el('div','Original team artwork pending','team-art-placeholder');const img=el('img',undefined,'team-art');img.src=url;img.alt=name+' team introduction graphic';img.loading='lazy';img.onerror=()=>img.replaceWith(el('div','Artwork unavailable','team-art-placeholder'));return img;}
export function badges(member,departments){const wrap=el('div',undefined,'team-badges');for(const key of member.departments||[]){const d=departments.find(x=>x.department_key===key&&x.show_public!==false);if(!d)continue;const n=el('span',d.label,'team-badge');n.style.setProperty('--badge-color',key==='admin'?color(member.accent_color,d.color):key==='founder'?'#F5C76A':color(d.color));wrap.append(n);}return wrap;}
export function teamCard(member,depts,open,admin=false){const card=el('article',undefined,'team-card');const first=depts.find(d=>member.departments?.includes(d.department_key));card.style.setProperty('--team-accent',color(member.accent_color,color(first?.color,'#74476B')));card.append(art(member.artUrl,member.display_name),el('h3',member.display_name),badges(member,depts));if(admin)card.append(el('span',member.published?'Published':'Unpublished draft',member.published?'team-live':'team-draft'));card.append(button(admin?'Edit Team Member':'Meet '+member.display_name,()=>open(member)));return card;}
export function pager(where,page,total,size,set){where.replaceChildren();const pages=Math.max(1,Math.ceil(total/size));if(pages<=1)return;const prev=button('Previous',()=>set(page-1)),next=button('Next',()=>set(page+1));prev.disabled=page===0;next.disabled=page>=pages-1;where.append(prev,el('span',`Page ${page+1} of ${pages}`),next);}
function introField(label,value,wide=false){if(!value?.trim())return null;const n=el('div',undefined,'team-intro-field'+(wide?' team-intro-wide':''));n.append(el('strong',label),el('div',value));return n;}
export function renderIntro(where,member,intro,depts){where.replaceChildren(art(member.artUrl,member.display_name),badges(member,depts));if(!intro){where.append(el('p','This team member has not added an introduction yet.'));return;}
 for(const [title,keys]of [['The Essentials',fields.slice(0,4)],['Between the Pages',fields.slice(4,8)]]){const vals=keys.map(([key,label])=>introField(label,intro[key],title==='Between the Pages')).filter(Boolean);if(!vals.length)continue;const s=el('section',undefined,'team-intro-section');s.append(el('h3','⁺ ⋆ ✧ '+title));const g=el('div',undefined,'team-intro-grid');g.append(...vals);s.append(g);where.append(s);}
 for(const [key,label] of fields.slice(8,10)){if(!intro[key]?.trim())continue;const s=el('section',undefined,'team-intro-section');s.append(el('h3','⁺ ⋆ ✧ '+label),el('p',intro[key]));where.append(s);}
 const url=safeUrl(intro.corner_url);if(url){const s=el('section',undefined,'team-intro-section');const a=el('a',intro.corner_label||'Visit my little corner','team-button');a.href=url;a.target='_blank';a.rel='noopener noreferrer';s.append(el('h3','⁺ ⋆ ✧ My Little Corner'),a);where.append(s);}
}
