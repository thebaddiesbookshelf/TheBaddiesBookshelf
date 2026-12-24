import {db,getAccess} from './auth.js';
import {$,el,button,founder,color,query,artworkUrl,art,badges,teamCard,pager,renderIntro} from './team-shared.js';
let members=[],depts=[],filter='all',page=0,approved=false,request=0;
const dialog=$('teamPublicDialog'),status=$('teamPublicStatus');
function render(){
 const selected=members.filter(m=>!founder(m)&&(filter==='all'||m.departments.includes(filter))&&m.display_name.toLowerCase().includes($('teamPublicSearch').value.trim().toLowerCase()));
 page=Math.min(page,Math.max(0,Math.ceil(selected.length/9)-1));const grid=$('teamPublicGrid');grid.replaceChildren();
 if(!selected.length)grid.append(el('p',members.length?'No matching team members.':'Team introductions are coming soon.'));
 for(const m of selected.slice(page*9,page*9+9))grid.append(teamCard(m,depts,openIntro));
 pager($('teamPublicPager'),page,selected.length,9,p=>{page=p;render();});
 for(const b of $('teamFilters').querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.key===filter));
}
async function openIntro(m){const id=++request;$('teamPublicDialogTitle').textContent=m.display_name;const content=$('teamPublicIntro');content.replaceChildren(art(m.artUrl,m.display_name),badges(m,depts));
 if(!dialog.open)dialog.showModal();
 if(!approved){content.append(el('p','Full team introductions are available to approved Baddies.'));const a=el('a','Sign in to TBB','team-button');a.href='login.html';content.append(a);return;}
 content.append(el('p','Loading introduction…'));
 try{const intro=await query(db.from('tbb_team_introductions').select('*').eq('member_id',m.id).maybeSingle());if(id===request&&dialog.open)renderIntro(content,m,intro,depts);}
 catch(e){if(id===request&&dialog.open)content.append(el('p','Introduction unavailable. Please try again.'));}
}
$('teamPublicClose').onclick=()=>dialog.close();
dialog.addEventListener('close',()=>{request++;$('teamPublicIntro').replaceChildren();});
$('teamPublicSearch').oninput=()=>{page=0;render();};
async function init(){try{
 const results=await Promise.all([
 query(db.from('tbb_team_departments').select('*').eq('show_public',true).order('display_order')),
 query(db.from('tbb_team_members').select('id,display_name,departments,artwork_path,display_order,accent_color').eq('published',true).order('display_order').order('display_name')),
 getAccess().catch(()=>null)
 ]);
 [depts,members]=results;approved=results[2]?.status==='approved';depts=depts||[];members=members||[];
 await Promise.all(members.map(async m=>{m.artUrl=await artworkUrl(m.artwork_path);}));
 const lead=members.find(founder);if(lead){const box=$('teamFounder');const c=el('article',undefined,'team-founder-card'),info=el('div');info.append(el('span','♛','team-crown'),el('h2',lead.display_name,'team-founder-name'),badges(lead,depts),el('p','The visionary behind The Baddies Bookshelf.'),button('Meet '+lead.display_name,()=>openIntro(lead),'team-primary'));c.append(art(lead.artUrl,lead.display_name),info);box.replaceChildren(c);box.hidden=false;}
 const filters=$('teamFilters');for(const d of [{department_key:'all',label:'All Team',color:'#F49AC2'},...depts.filter(d=>d.department_key!=='founder')]){const b=button(d.label,()=>{filter=d.department_key;page=0;render();});b.dataset.key=d.department_key;b.style.setProperty('--dept-color',color(d.color));filters.append(b);}
 const grid=$('teamDeptGrid');for(const d of depts){const c=el('article',undefined,'team-dept');c.style.setProperty('--dept-color',color(d.color));c.append(el('h3',d.label),el('p',d.tagline,'team-dept-tagline'),el('p',d.description));grid.append(c);}
 status.textContent='';render();
 }catch(e){status.textContent='The team directory is temporarily unavailable. Please try again later.';console.warn('Team directory:',e.message);}
}
void init();
