import {db} from './auth.js';
import {localDate,yearlyProgress,milestone,positiveTarget} from './bookshelf-goals-model.js';
import {pageSlice} from './bookshelf-pager.js';
const $=id=>document.getElementById(id);
const node=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
const button=(text,fn)=>{const b=node('button',text,'library-action-btn library-secondary-btn');b.type='button';b.onclick=fn;return b;};
const metrics=[['books','Books finished',10000],['pages','Pages in finished books',10000000],['minutes','Reading minutes',525600]];
export function mountReadingGoals(user){
 const thisYear=new Date().getFullYear(),select=$('goalYear');
 let entries=[],sessions=[],goal=null,editing=null,year=thisYear,page=0,busy=false,ready=false,serial=0,collectionReady=false;
 const say=(message,error=false)=>{$('goalStatus').textContent=message;$('goalStatus').className=error?'library-helper error':'library-helper';};
 function setYears(){
  const years=new Set(Array.from({length:12},(_,i)=>thisYear+1-i));
  for(const e of entries){const y=Number(String(e.finished_at||'').slice(0,4));if(y>=1900&&y<=2200)years.add(y);}
  years.add(year);
  select.replaceChildren(...[...years].sort((a,b)=>b-a).map(y=>{const o=node('option',String(y));o.value=String(y);return o;}));
  select.value=String(year);
 }
 function sync(){
  select.disabled=busy;
  for(const el of $('goalWorkspace').querySelectorAll('input,button'))el.disabled=busy||!ready;
  if(ready&&!busy){
   const data=pageSlice(sessions,page,8);
   $('sessionPrev').disabled=data.page===0;$('sessionNext').disabled=data.page===data.pages-1;
  }
 }
 function resetSession(){
  editing=null;$('sessionForm').reset();$('sessionFormHeading').textContent='Log a reading session';
  $('sessionSave').textContent='Log session';$('sessionCancel').hidden=true;
  const today=localDate();
  $('sessionDate').min=year+'-01-01';$('sessionDate').max=year<thisYear?year+'-12-31':today;
  $('sessionDate').value=year===thisYear?today:year<thisYear?year+'-12-31':'';
 }
 function progressCard(key,label,data,target){
  const c=node('article',undefined,'shelf-soft-card');
  c.append(node('h3',label),node('strong',data.toLocaleString()+(target?' / '+target.toLocaleString():'')));
  if(target){const progress=node('progress');progress.max=target;progress.value=Math.min(data,target);progress.setAttribute('aria-label',label+' progress');c.append(progress,node('p',Math.floor(data/target*100)+'% '+(milestone(data,target)||'complete'),'library-helper'));}
  else c.append(node('p','No target set','library-helper'));
  return c;
 }
 function render(){
  if(!ready)return;
  const counts=yearlyProgress(entries,sessions,year);
  const progress=$('goalProgress');progress.replaceChildren(...metrics.map(([key,label])=>progressCard(key,label,counts[key],goal?.[key+'_target'])));
  if(!collectionReady)progress.prepend(node('p','Book and page totals are still loading.','library-helper'));
  if(counts.missingPageCounts||counts.undatedFinished){
   const text=[counts.missingPageCounts?counts.missingPageCounts+' finished book(s) this year have no page total.':'',counts.undatedFinished?counts.undatedFinished+' finished book(s) have no finish date and are excluded from annual totals.':''].filter(Boolean).join(' ');
   progress.append(node('p',text,'library-helper'));
  }
  const summary=$('shelfOverviewGoal');
  summary.replaceChildren(node('p',String(year)+' reading goals','library-helper'));
  if(metrics.some(([key])=>goal?.[key+'_target'])){
   for(const [key,label] of metrics.filter(([key])=>goal?.[key+'_target'])){
    const target=goal[key+'_target'];
    const p=node('p',label+': '+counts[key].toLocaleString()+' / '+target.toLocaleString(),'library-helper');
    const bar=node('progress');bar.max=target;bar.value=Math.min(counts[key],target);bar.setAttribute('aria-label',label+' progress');
    summary.append(p,bar);
   }
  }else summary.append(node('p','Set a book, page, or reading-minute target for this year.','library-helper'));
  renderSessions();
 }
 function renderSessions(){
  const data=pageSlice(sessions,page,8);page=data.page;
  $('sessionCount').textContent=data.total+' session'+(data.total===1?'':'s');
  $('sessionPageLabel').textContent=`Page ${page+1} of ${data.pages}`;
  $('sessionPager').hidden=data.pages<=1;
  const list=$('sessionList');list.replaceChildren();
  if(!data.items.length)list.append(node('p','No sessions logged for this year.','library-helper'));
  for(const session of data.items){
   const row=node('article',undefined,'shelf-session-row'),info=node('div'),actions=node('div',undefined,'shelf-quick-actions');
   info.append(node('strong',session.session_date+' · '+session.minutes+' min'));
   if(session.note)info.append(node('p',session.note));
   actions.append(button('Edit',()=>editSession(session)),button('Delete',()=>void deleteSession(session)));
   row.append(info,actions);list.append(row);
  }
  sync();
 }
 async function load(){
  const token=++serial;ready=false;sync();say('Loading '+year+' goals…');
  try{
   const {data,error}=await db.from('tbb_bookshelf_goals').select('books_target,pages_target,minutes_target').eq('user_id',user.id).eq('goal_year',year).maybeSingle();
   if(error)throw error;
   const nextSessions=[];
   for(let offset=0;;offset+=500){
    const result=await db.from('tbb_bookshelf_sessions').select('id,session_date,minutes,note').eq('user_id',user.id).gte('session_date',year+'-01-01').lte('session_date',year+'-12-31').order('session_date',{ascending:false}).order('id',{ascending:false}).range(offset,offset+499);
    if(result.error)throw result.error;nextSessions.push(...(result.data||[]));if(!result.data||result.data.length<500)break;
   }
   if(token!==serial)return;
   goal=data;sessions=nextSessions;ready=true;
   for(const [key] of metrics)$('goal'+key[0].toUpperCase()+key.slice(1)).value=goal?.[key+'_target']??'';
   resetSession();render();say('Your goals and sessions are private.');
  }catch(error){
   if(token!==serial)return;
   say('Reading goals are unavailable. Ask a TBB admin to check the Phase 04 database setup.',true);
   $('goalProgress').replaceChildren();$('sessionList').replaceChildren();$('sessionPager').hidden=true;$('sessionCount').textContent='';
   $('shelfOverviewGoal').replaceChildren(node('p','Reading goals are unavailable right now.','library-helper'));
   console.warn('Reading goals:',error.message);
  }finally{if(token===serial)sync();}
 }
 async function run(action,message){
  if(!ready||busy)return;
  busy=true;sync();
  try{await action();await load();if(ready)say(message);}
  catch(error){say(error.message||'Could not save. Try again.',true);}
  finally{busy=false;sync();}
 }
 function editSession(session){
  if(!ready||busy)return;
  editing=session.id;$('sessionDate').value=session.session_date;$('sessionMinutes').value=session.minutes;$('sessionNote').value=session.note||'';
  $('sessionFormHeading').textContent='Edit reading session';$('sessionSave').textContent='Save session';$('sessionCancel').hidden=false;
  $('sessionForm').scrollIntoView({block:'nearest'});$('sessionDate').focus({preventScroll:true});
 }
 async function deleteSession(session){
  if(!ready||busy||!confirm('Delete this reading session? Your other sessions and book records will stay intact.'))return;
  await run(async()=>{
   const {data,error}=await db.from('tbb_bookshelf_sessions').delete().eq('id',session.id).eq('user_id',user.id).select('id').maybeSingle();
   if(error||!data)throw error||new Error('Session could not be deleted.');
  },'Reading session deleted.');
 }
 select.onchange=()=>{if(busy)return;year=Number(select.value);page=0;void load();};
 $('goalForm').onsubmit=e=>{
  e.preventDefault();if(!ready||busy)return;
  const row={user_id:user.id,goal_year:year};
  try{for(const [k,,max] of metrics)row[k+'_target']=positiveTarget($('goal'+k[0].toUpperCase()+k.slice(1)).value,max);}
  catch(error){say(error.message,true);return;}
  void run(async()=>{const {error}=await db.from('tbb_bookshelf_goals').upsert(row,{onConflict:'user_id,goal_year'});if(error)throw error;},'Goals saved.');
 };
 $('sessionForm').onsubmit=e=>{
  e.preventDefault();if(!ready||busy)return;
  const date=$('sessionDate').value;
  if(!date.startsWith(year+'-')||date>localDate()){say('Choose a date in the selected year that is not in the future.',true);return;}
  let minutes;try{minutes=positiveTarget($('sessionMinutes').value,1440);if(!minutes)throw new Error('Enter reading minutes.');}catch(error){say(error.message,true);return;}
  const row={user_id:user.id,session_date:date,minutes,note:$('sessionNote').value.trim()||null},id=editing;
  void run(async()=>{
   const query=id?db.from('tbb_bookshelf_sessions').update(row).eq('id',id).eq('user_id',user.id):db.from('tbb_bookshelf_sessions').insert(row);
   const {data,error}=await query.select('id').maybeSingle();if(error||!data)throw error||new Error('Session could not be saved.');
  },id?'Session updated.':'Reading session logged.');
 };
 $('sessionCancel').onclick=resetSession;
 $('sessionPrev').onclick=()=>{page--;renderSessions();};$('sessionNext').onclick=()=>{page++;renderSessions();};
 setYears();sync();
 return {load,setEntries(next){entries=next;collectionReady=true;setYears();render();}};
}
