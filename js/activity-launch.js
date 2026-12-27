import {db} from './auth.js';
const unavailable={annual:'closed',bimonthly:'closed',monthly:'closed',override:'unavailable',individual:{}};
let state=unavailable;
export async function refreshLaunch(){
  try{const {data,error}=await db.rpc('tbb_activity_launch_status');if(error||!data||!['auto','open','preview','closed'].includes(data.override))throw error||Error('Invalid launch status');state=data}catch(e){console.warn('Activity launch control unavailable:',e?.message||e);state=unavailable}return state;
}
export function launchMode(group,key){return (state.override==='auto'&&key&&state.individual?.[key])||state[group]||'closed'}
export function launchMessage(group,key){
  if(state.override==='unavailable')return 'Activity controls are temporarily unavailable. Participation is locked for safety.';
  const mode=launchMode(group,key),overridden=state.override!=='auto'||!!state.individual?.[key];
  if(mode==='open')return 'Activity participation is open.';
  if(mode==='preview')return overridden?'Read-only preview · Participation is paused by HQ.':'Read-only preview · Participation opens January 1 at midnight CST.';
  return overridden?'Activity participation is temporarily closed by HQ.':'Activity previews open December 30 at midnight CST.';
}
function snapshot(group,key){
  if(key)return launchMode(group,key);
  return JSON.stringify([state.override,state.annual,state.monthly,state.bimonthly,state.individual]);
}
export function watchLaunch(group,key){
  let polling=false;
  const refresh=async()=>{if(polling)return;polling=true;try{const before=snapshot(group,key);await refreshLaunch();if(before!==snapshot(group,key))location.reload()}finally{polling=false}};
  setInterval(refresh,30000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)void refresh()});
}
export function requireLaunchOpen(group,key){if(launchMode(group,key)!=='open')throw Error(launchMessage(group,key))}
export function activityKey(row,kind){
  if(kind==='league'||kind==='bookstore'||kind==='chain')return 'bimonthly:'+kind;
  if(kind==='bingo'||kind==='alphabet')return 'monthly:'+kind;
  if(kind==='dream')return 'annual:dreambook';
  return row?.id?'activity:'+row.id:null;
}
