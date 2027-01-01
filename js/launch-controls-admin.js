import {db} from './auth.js';
import {TRACKS} from './phase09f-model.js';
const $=id=>document.getElementById(id);
let mounted=false,settings,keys=[],bingoReady=false;
const staticKeys=[
 ...Object.entries(TRACKS).map(([k,v])=>['annual:'+k,v.name,'annual']),
 ['annual:log','Shared Reading Log','annual'],['annual:dreambook','Dreambook','annual'],
 ['monthly:bingo','January Bingo','monthly'],['monthly:alphabet','Alphabet Affair','monthly'],
 ['bimonthly:league','Pokémon: The Baddie League','bimonthly'],['bimonthly:bookstore','Booked for Business','bimonthly'],['bimonthly:chain','Baddie Book Chain','bimonthly']
];
function current(){
 const key=$('individualActivityKey').value, item=keys.find(x=>x[0]===key);
 if(!item||!settings)return;
 $('individualActivityMode').value=settings.individual?.[key]||'auto';
 const effective=settings.override==='auto'?(settings.individual?.[key]||settings[item[2]]):settings[item[2]];
 $('individualActivityStatus').textContent=item[1]+': '+effective+(settings.override==='auto'?'':' (global override takes priority)')+(key==='monthly:bingo'&&!bingoReady?' · January Bingo setup update required in Supabase.':'');
}
async function load(){
 const {data,error}=await db.rpc('tbb_activity_launch_status');
 if(error||!data){settings=null;$('activityLaunchResult').textContent=error?.message||'Launch settings unavailable';return}
 settings=data;$('activityLaunchMode').value=data.override;
 const config=await db.from('tbb_january_bingo_config').select('published,free_center').eq('id',1).single();bingoReady=!config.error&&!!config.data?.published&&!!config.data?.free_center;
 $('activityLaunchStatus').textContent='Annual: '+data.annual+' · BiMonthly: '+data.bimonthly+' · Monthly: '+data.monthly;
 $('activityLaunchResult').textContent='Schedule: December 30, 2026 at 12:00 AM CST preview; January 1, 2027 at 12:00 AM CST participation.';
 const select=$('individualActivityKey'),selected=select.value;keys=[...staticKeys];
 // Custom informational activities get their own link visibility control; external sites retain their own permissions.
 const q=await db.from('tbb_activities').select('id,title,frequency,starts_on').eq('status','published').gte('starts_on','2027-01-01').lte('starts_on','2027-12-31').order('title');
 for(const row of q.data||[]){
   const name=String(row.title).toLowerCase();
   if(/bingo|alphabet affair|dreambook|baddie league|booked for business|baddie book chain|12 recs|a.z challenge|trope trials|read the rainbow|between borders|27 in|zodiac|read what you own|bucket list/.test(name))continue;
   keys.push(['activity:'+row.id,row.title,row.frequency==='monthly'?'monthly':row.frequency==='every_two_months'?'bimonthly':'annual']);
 }
 const legacy=await db.from('tbb_challenges').select('id,title').eq('status','published').eq('is_template',false).gte('start_date','2027-01-01').lte('start_date','2027-12-31').order('title');
 for(const row of legacy.data||[])keys.push(['legacy:'+row.id,row.title+' (legacy board)','monthly']);
 select.replaceChildren(...keys.map(([id,name,group])=>{const o=document.createElement('option');o.value=id;o.textContent=group+' · '+name;return o}));
 if(keys.some(x=>x[0]===selected))select.value=selected;current();
}
export async function mountLaunchControls(){
 if(!mounted){mounted=true;
 $('activityLaunchRefresh').onclick=load;$('individualActivityKey').onchange=current;
 $('activityLaunchSave').onclick=async()=>{
   const mode=$('activityLaunchMode').value;if(!confirm('Apply '+mode+' to all managed 2027 activities?'))return;
   const button=$('activityLaunchSave');button.disabled=true;
   try{const {error}=await db.from('tbb_activity_launch').update({override:mode}).eq('id',1).select('id').single();if(error)throw error;await load();if(settings?.override!==mode)throw Error('The requested global override could not be verified.');$('activityLaunchResult').textContent='Saved and verified. '+$('activityLaunchResult').textContent}
   catch(e){$('activityLaunchResult').textContent=e.message}finally{button.disabled=false}
 };
 $('individualActivitySave').onclick=async()=>{
   const key=$('individualActivityKey').value,mode=$('individualActivityMode').value;const button=$('individualActivitySave');
   button.disabled=true;
   try{const result=mode==='auto'?await db.from('tbb_activity_overrides').delete().eq('activity_key',key):await db.from('tbb_activity_overrides').upsert({activity_key:key,override:mode},{onConflict:'activity_key'}).select('activity_key').single();if(result.error)throw result.error;await load();if(!settings)throw Error('Saved request, but the current launch state could not be loaded.'); const group=keys.find(x=>x[0]===key)?.[2]; const effective=settings.override==='auto'?(settings.individual?.[key]||settings[group]):settings[group]; const verified=mode==='auto'?!settings.individual?.[key]:settings.individual?.[key]===mode; if(!verified)throw Error('The requested override could not be verified.'); $('individualActivityStatus').textContent+=' · Saved and verified'+(mode!=='auto'&&settings.override!=='auto'&&effective!==mode?' (global override takes priority)':'')}catch(e){$('individualActivityStatus').textContent=e.message}finally{button.disabled=false}
 };
 }
 return load();
}
