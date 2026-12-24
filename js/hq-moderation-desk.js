import {db,getAccess} from './auth.js';

const PAGE_SIZE=4;
const el=(tag,text,cls)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(cls)node.className=cls;return node;};
const fmt=value=>value?new Date(value).toLocaleString():'—';
const label=value=>String(value??'Unknown').replaceAll('_',' ').replace(/^./,c=>c.toUpperCase());
const unpack=async query=>{const {data,error}=await query;if(error)throw error;return data;};
async function assertAdmin(cover=false){
 const access=await getAccess();
 if(!access?.user||access.status!=='approved'||!access.admin)throw Error('Approved administrator access required.');
 if(cover&&await unpack(db.rpc('tbb_post_is_staff'))!==true)
   throw Error('Cover Story moderation requires its existing staff permission.');
}
function btn(text,fn,cls=''){
 const b=el('button',text,cls);b.type='button';
 b.onclick=async()=>{if(b.disabled)return;b.disabled=true;try{await fn();}finally{b.disabled=false;}};
 return b;
}
function oneOpen(list){
 list.addEventListener('toggle',event=>{
  const target=event.target;if(target.tagName!=='DETAILS'||!target.open||!target.matches('[data-mod-case]'))return;
  for(const d of list.querySelectorAll('details[data-mod-case][open]'))if(d!==target)d.open=false;
 },true);
}
function caseCard(title,status,when){
 const card=el('details',undefined,'hq-report mod-case');card.dataset.modCase='';
 const heading=el('summary',undefined,'mod-case-summary');
 const identity=el('div',undefined,'mod-case-title');
 identity.append(el('strong',title),el('small',fmt(when),'hq-small'));
 heading.append(identity,el('span',label(status),'mod-status'));
 const body=el('div',undefined,'mod-case-body');
 card.append(heading,body);return {card,body};
}
function info(parent,title,value){
 const item=el('div',undefined,'mod-detail');
 item.append(el('small',title,'hq-small'),el('p',value??'—'));
 parent.append(item);
}
function options(select,values){
 for(const value of values)select.add(new Option(label(value),value));
}
function makeQueue(root,kind){
 const cover=kind==='cover';
 const title=cover?'Cover Story™ reports':'Vanity Mail™ reports';
 const statuses=cover?['open','reviewed','resolved','dismissed']:['open','reviewing','resolved','dismissed'];
 root.replaceChildren(el('h3',title));
 if(!cover)root.append(el('p','Confidential. Only the specifically reported message is available; complete conversations are not exposed.','hq-small'));
 const toolbar=el('div',undefined,'mod-toolbar');
 const filterLabel=el('label','Report status');
 const filter=el('select');filter.setAttribute('aria-label','Report status');
 options(filter,statuses);filterLabel.append(filter);
 const refresh=btn('Refresh reports',()=>load(true));
 toolbar.append(filterLabel,refresh);
 const status=el('p',undefined,'hq-small');status.setAttribute('role','status');
 const list=el('div',undefined,'mod-list');oneOpen(list);
 const pager=el('div',undefined,'refine-pager');
 const prev=btn('← Previous',async()=>{if(page>0){page--;await load(false);}});
 const next=btn('Next →',async()=>{if((page+1)*PAGE_SIZE<total){page++;await load(false);}});
 prev.onclick=()=>{if(!busy&&page>0){page--;void load(false);}};
 next.onclick=()=>{if(!busy&&(page+1)*PAGE_SIZE<total){page++;void load(false);}};
 const pageLabel=el('span');
 pager.append(prev,pageLabel,next);
 root.append(toolbar,status,list,pager);
 let page=0,total=0,serial=0,active=false,busy=false,mailRows=null;
 function note(text,error=false){status.textContent=text;status.className=error?'error':'hq-small';}
 function paging(){
   pageLabel.textContent=total?'Page '+(page+1)+' of '+Math.ceil(total/PAGE_SIZE):'No reports';
   prev.disabled=busy||page===0;
   next.disabled=busy||(page+1)*PAGE_SIZE>=total;
   refresh.disabled=busy;filter.disabled=busy;
 }
 function clear(){active=false;serial++;busy=false;mailRows=null;list.replaceChildren();note('');total=0;page=0;paging();}
 async function act(fn,success){
   try{await assertAdmin(cover);await fn();if(active){await load(true);note(success);}}
   catch(error){if(active)note(error.message||'Moderation action failed.',true);}
 }
 function coverCard(report){
   const isPost=!!report.post_id;
   const {card,body}=caseCard((isPost?'Post':'Comment')+' · '+label(report.reason),report.status,report.created_at);
   let loaded=false,loading=false;
   const detail=el('div');
   body.append(detail);
   card.addEventListener('toggle',async()=>{
     if(!card.open||loaded||loading||!active)return;
     loading=true;detail.textContent='Loading protected report details…';
     try{
       await assertAdmin(true);
       const source=isPost?'tbb_posts':'tbb_post_comments';
       const id=isPost?report.post_id:report.comment_id;
       const content=id?await unpack(db.from(source).select('id,author_id,body,moderation_status').eq('id',id).maybeSingle()):null;
       const ids=[...new Set([report.reporter_id,content?.author_id].filter(Boolean))];
       const people=ids.length?await unpack(db.from('tbb_profiles').select('user_id,display_name').in('user_id',ids)):[];
       if(!active||!card.isConnected)return;
       const names=new Map((people||[]).map(p=>[p.user_id,p.display_name]));
       detail.replaceChildren();
       info(detail,'Reported by',names.get(report.reporter_id)||'TBB member');
       info(detail,'Content author',names.get(content?.author_id)||'Unavailable');
       info(detail,'Report notes',report.details||'None');
       info(detail,'Content status',label(content?.moderation_status));
       detail.append(el('div',content?.body||'[Content unavailable or empty]','hq-report-body'));
       const controls=el('div',undefined,'mod-actions');
       if(content&&['active','removed'].includes(content.moderation_status)){
         const removed=content.moderation_status==='removed';
         const action=(removed?'restore_':'remove_')+(isPost?'post':'comment');
         controls.append(btn(removed?'Restore content':'Remove content',async()=>{
           const reason=prompt('Moderation reason (required):');
           if(!reason?.trim()){if(reason!==null)note('A moderation reason is required.',true);return;}
           if(!confirm('Confirm '+action.replaceAll('_',' ')+'?'))return;
           await act(async()=>{
             const ok=await unpack(db.rpc('tbb_moderate_post_content',{p_action:action,p_target_id:content.id,p_reason:reason.trim()}));
             if(!ok)throw Error('Moderation action was not completed.');
           },'Content moderation updated.');
         },removed?'':'mod-danger'));
       }
       for(const [target,text] of [['reviewed','Mark reviewed'],['resolved','Resolve report'],['dismissed','Dismiss report']]){
         if(report.status===target)continue;
         controls.append(btn(text,async()=>{
           const reason=prompt('Internal review note (optional):','');if(reason===null)return;
           if(!confirm('Mark this report as '+target+'?'))return;
           await act(async()=>{
             const ok=await unpack(db.rpc('tbb_review_post_report',{p_report_id:report.id,p_status:target,p_reason:reason.trim()}));
             if(!ok)throw Error('Report update was not completed.');
           },'Report marked '+target+'.');
         }));
       }
       detail.append(controls);loaded=true;
     }catch(error){if(card.isConnected)detail.textContent='Unable to load report details: '+error.message;}
     finally{loading=false;}
   });
   return card;
 }
 function mailCard(report){
   const {card,body}=caseCard('Message · '+label(report.reason),report.report_status,report.reported_at);
   card.addEventListener('toggle',()=>{
     // Do not keep private message contents rendered in a collapsed case.
     body.replaceChildren();if(!card.open)return;
     info(body,'Reason for report',report.reason);
     body.append(el('div',report.message_body||'[Message unavailable]','hq-report-body'));
     const ids=el('details',undefined,'mod-ids');
     ids.append(el('summary','Member and message identifiers'));
     for(const [k,v] of [['Reporter ID',report.reporter_id],['Message sender ID',report.message_sender_id],['Message ID',report.message_id],['Conversation ID',report.conversation_id]])info(ids,k,v);
     body.append(ids);
     const controls=el('div',undefined,'mod-toolbar');
     const l=el('label','Review status');
     const select=el('select');options(select,statuses);select.value=report.report_status;
     l.append(select);
     const save=btn('Save status',async()=>{
       const target=select.value;
       if(target===report.report_status){note('No status change needed.');return;}
       if(!confirm('Mark this report as '+target+'?'))return;
       await act(()=>unpack(db.rpc('tbb_vm_admin_update_report',{p_report:report.report_id,p_status:target})),'Report status updated.');
     });
     controls.append(l,save);body.append(controls);
   });
   return card;
 }
 async function load(reset){
   if(!active||busy)return;
   if(reset){page=0;mailRows=null;}
   const ticket=++serial;busy=true;paging();
   list.replaceChildren();note('Loading reports…');
   try{
     await assertAdmin(cover);
     let rows;
     if(cover){
       const r=await db.from('tbb_post_reports')
        .select('id,reporter_id,post_id,comment_id,reason,details,status,created_at,reviewed_at,reviewed_by',{count:'exact'})
        .eq('status',filter.value).order('created_at',{ascending:false})
        .range(page*PAGE_SIZE,(page+1)*PAGE_SIZE-1);
       if(r.error)throw r.error;
       if(!active||ticket!==serial)return;
       rows=r.data||[];total=r.count??0;
     }else{
       const all=mailRows??await unpack(db.rpc('tbb_vm_admin_reports'))??[];
       if(!active||ticket!==serial)return;
       mailRows=all;
       const filtered=all.filter(r=>r.report_status===filter.value);
       total=filtered.length;rows=filtered.slice(page*PAGE_SIZE,(page+1)*PAGE_SIZE);
     }
     if(!rows.length)list.append(el('p','No '+label(filter.value).toLowerCase()+' reports in this queue.','mod-empty'));
     else for(const row of rows)list.append(cover?coverCard(row):mailCard(row));
     note(total+' '+label(filter.value).toLowerCase()+' report(s).');
   }catch(error){if(active&&ticket===serial){total=0;note(error.message,true);}}
   finally{if(active&&ticket===serial){busy=false;paging();}}
 }
 filter.onchange=()=>void load(true);
 return {open(){active=true;return load(true);},clear};
}

let mounted=false;
export async function initModerationDesk({loadCommons,loadHistory}){
 const root=document.getElementById('moderationSuite');
 if(!root||mounted)return;
 await assertAdmin();
 mounted=true;
 const tabs=[...root.querySelectorAll('[data-mod-tab]')];
 const cover=makeQueue(root.querySelector('#modCoverTab'),'cover');
 const mail=makeQueue(root.querySelector('#modMailTab'),'mail');
 oneOpen(root.querySelector('#hqReports'));
 let active=null;
 async function open(id){
   if(active===id)return;
   if(active==='modCoverTab')cover.clear();
   if(active==='modMailTab')mail.clear();
   active=id;
   for(const tab of tabs){
     const selected=tab.dataset.modTab===id;
     tab.setAttribute('aria-pressed',String(selected));
     document.getElementById(tab.dataset.modTab).hidden=!selected;
   }
   if(id==='modCommonsTab')await loadCommons();
   else if(id==='modHistoryTab')await loadHistory();
   else if(id==='modCoverTab')await cover.open();
   else if(id==='modMailTab')await mail.open();
 }
 for(const tab of tabs)tab.addEventListener('click',()=>void open(tab.dataset.modTab).catch(error=>console.error('Moderation tab:',error)));
 // Purge confidential report data when navigating away from this HQ section.
 new MutationObserver(()=>{
   if(root.hidden){
     if(active==='modCoverTab')cover.clear();
     if(active==='modMailTab')mail.clear();
   }else if(active==='modCoverTab')void cover.open();
   else if(active==='modMailTab')void mail.open();
 }).observe(root,{attributes:true,attributeFilter:['hidden']});
 await open('modCommonsTab');
}
