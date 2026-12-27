import {createClient} from 'https://esm.sh/@supabase/supabase-js@2';
const respond = (body:unknown,status=200) => new Response(JSON.stringify(body),{
  status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}
});
const encoder=new TextEncoder();
async function equalSecret(a:string,b:string){
  const [x,y]=await Promise.all([a,b].map(async s=>new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(s)))));
  let difference=0;
  for(let i=0;i<x.length;i++) difference|=x[i]^y[i];
  return difference===0;
}
const isBalance=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
Deno.serve(async req=>{
  if(req.method!=='POST') return respond({error:'Method not allowed'},405);
  const secret=Deno.env.get('TBB_DISCORD_REWARDS_SECRET');
  const url=Deno.env.get('SUPABASE_URL'),key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if(!secret||secret.length<32||!url||!key) return respond({error:'Rewards integration not configured'},503);
  const provided=req.headers.get('x-tbb-rewards-secret')||'';
  if(provided.length>512||!await equalSecret(secret,provided)) return respond({error:'Unauthorized'},401);
  try{
    if(!req.body) return respond({error:'Missing body'},400);
    const reader=req.body.getReader();
    const decoder=new TextDecoder(); let size=0,raw='';
    for(;;){
      const {value,done}=await reader.read(); if(done)break;
      size+=value.byteLength;
      if(size>4096){await reader.cancel();return respond({error:'Payload too large'},413);}
      raw+=decoder.decode(value,{stream:true});
    }
    raw+=decoder.decode();
    let body;try{body=JSON.parse(raw)}catch{return respond({error:'Invalid JSON'},400)}
    if(!body||typeof body!=='object'||Array.isArray(body)) return respond({error:'Invalid snapshot'},400);
    if(body.operation==='heartbeat'){
      const {guild_id,mode,state,delivered,unlinked,unchanged,failed}=body;
      if(guild_id!=='1353176666171641917'||!['pilot','live'].includes(mode)||!['ok','degraded'].includes(state)
        ||![delivered,unlinked,unchanged,failed].every(v=>Number.isInteger(v)&&v>=0&&v<=1000000))
        return respond({error:'Invalid heartbeat'},400);
      const client=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
      const {data,error}=await client.rpc('tbb_bot_record_heartbeat',{
        p_bot:'fairy',p_mode:mode,p_state:state,p_delivered:delivered,p_unlinked:unlinked,p_unchanged:unchanged,p_failed:failed
      });
      if(error)return respond({error:'Heartbeat could not be stored'},500);
      return respond({status:data});
    }
    const {guild_id,discord_id,bookmarks,charms,trinkets,source_updated_at}=body;
    if(guild_id!=='1353176666171641917'||typeof discord_id!=='string'||!/^\d{17,20}$/.test(discord_id)
      || ![bookmarks,charms,trinkets].every(isBalance)
      || typeof source_updated_at!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?Z$/.test(source_updated_at)
      || !Number.isFinite(Date.parse(source_updated_at))||Date.parse(source_updated_at)>Date.now()+300000)
      return respond({error:'Invalid snapshot'},400);
    const client=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
    const {data,error}=await client.rpc('tbb_ingest_discord_wallet',{
      p_discord_id:discord_id,p_bookmarks:bookmarks,p_charms:charms,p_trinkets:trinkets,p_source_updated_at:source_updated_at
    });
    if(error) return respond({error:'Snapshot could not be stored'},500);
    return respond({status:data});
  }catch{return respond({error:'Snapshot could not be stored'},500)}
});
