import {db} from './auth.js';
import {YEAR,TRACKS,isEligibleDate} from './phase09f-model.js?v=20270101-personal27';
import {dateCentral} from './phase09f-subnav.js';
import {requireLaunchOpen} from './activity-launch.js';
export function result(r){if(r.error)throw Error(r.error.message||String(r.error));return r.data}
export async function pages(query){let all=[];for(let offset=0;;offset+=500){const rows=result(await query().range(offset,offset+499))||[];all.push(...rows);if(rows.length<500)return all}}
export async function getAnnual(user){
 const [reads,entries,joined,prompts]=await Promise.all([
 pages(()=>db.from('tbb_annual_reads').select('*').eq('user_id',user.id).eq('edition',YEAR).order('id')),
 pages(()=>db.from('tbb_annual_entries').select('*').eq('user_id',user.id).eq('edition',YEAR).order('track').order('slot')),
 pages(()=>db.from('tbb_annual_enrollment').select('*').eq('user_id',user.id).eq('edition',YEAR).order('track')),
 pages(()=>db.from('tbb_annual_prompt_config').select('slot,label,published').eq('edition',YEAR).order('slot'))
 ]);
 const labelBySlot=Object.fromEntries(prompts.map(x=>[x.slot,x]));
 const personalEntries=entries.map(e=>e.track==='27-prompts'&&!e.personal_text&&labelBySlot[e.slot]?.label?{...e,personal_text:labelBySlot[e.slot].label}:e);
 const owned=reads.filter(r=>r.owned_before).sort((a,b)=>a.finished_on.localeCompare(b.finished_on)||a.id.localeCompare(b.id)).slice(0,15).map((r,i)=>({track:'owned',slot:i+1,read_id:r.id,done:true}));
 return {reads,entries:[...personalEntries.filter(e=>e.track!=='owned'),...owned],joined,prompts:labelBySlot}
}
export async function joinTrack(user,track,active){requireLaunchOpen('annual','annual:'+track);if(!TRACKS[track])throw Error('Unknown tracker');result(await db.from('tbb_annual_enrollment').upsert({user_id:user.id,edition:YEAR,track,active},{onConflict:'user_id,edition,track'}))}
export async function saveEntry(user,track,slot,row){requireLaunchOpen('annual','annual:'+track);result(await db.from('tbb_annual_entries').upsert({user_id:user.id,edition:YEAR,track,slot,...row},{onConflict:'user_id,edition,track,slot'}))}
export async function clearEntry(user,track,slot){requireLaunchOpen('annual','annual:'+track);result(await db.from('tbb_annual_entries').delete().eq('user_id',user.id).eq('edition',YEAR).eq('track',track).eq('slot',slot))}
export async function saveRead(user,read,id){requireLaunchOpen('annual','annual:log');const row={...read,edition:YEAR,user_id:user.id};if(id)result(await db.from('tbb_annual_reads').update(row).eq('id',id).eq('user_id',user.id));else result(await db.from('tbb_annual_reads').insert(row))}
export async function deleteRead(user,id){requireLaunchOpen('annual','annual:log');result(await db.from('tbb_annual_reads').delete().eq('user_id',user.id).eq('id',id))}
export async function getLibrary(user){
 const rows=await pages(()=>db.from('tbb_bookshelf_entries').select('id,book_id,community_book_id,personal_book_id,book_format,finished_at,reading_status').eq('user_id',user.id).eq('reading_status','finished').gte('finished_at','2027-01-01').lte('finished_at','2027-12-31').order('id'));
 const catalog=new Map();
 for(const [field,table] of [['book_id','tbb_books'],['community_book_id','tbb_community_books'],['personal_book_id','tbb_personal_books']]){
   const ids=[...new Set(rows.map(r=>r[field]).filter(Boolean))];
   for(let i=0;i<ids.length;i+=80){let q=db.from(table).select('id,title,author,cover_url').in('id',ids.slice(i,i+80));if(field==='personal_book_id')q=q.eq('user_id',user.id);for(const b of result(await q)||[])catalog.set(field+':'+b.id,b)}
 }
 return rows.flatMap(r=>{const f=['personal_book_id','community_book_id','book_id'].find(f=>r[f]);const b=catalog.get(f+':'+r[f]);const date=String(r.finished_at||'').slice(0,10);return b&&isEligibleDate(date,dateCentral())?[{source_entry_id:r.id,title:b.title,author:b.author||'',format:r.book_format||'Other',finished_on:date,cover_url:b.cover_url||''}]:[]});
}
