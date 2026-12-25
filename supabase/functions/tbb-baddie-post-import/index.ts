import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
const GUILD = '1353176666171641917';
const CHANNEL = '1452474198474625055';
const isSnowflake = (x:unknown):x is string => typeof x==='string' && /^\d{17,20}$/.test(x);
const reply = (body:unknown,status=200) => Response.json(body,{status});
async function sameSecret(a:string,b:string){
  const [x,y]=await Promise.all([a,b].map(v=>crypto.subtle.digest('SHA-256',new TextEncoder().encode(v))));
  const X=new Uint8Array(x),Y=new Uint8Array(y);let diff=0;
  for(let i=0;i<X.length;i++)diff|=X[i]^Y[i];return diff===0;
}
Deno.serve(async req=>{
  if(req.method!=='POST')return reply({error:'POST only'},405);
  const secret=Deno.env.get('TBB_DISCORD_IMPORT_SECRET')||'';
  const bot=Deno.env.get('DISCORD_BOT_TOKEN')||'';
  const creator=Deno.env.get('TBB_DISCORD_ANNOUNCEMENT_AUTHOR_ID')||'';
  if(secret.length<32||!bot||!creator)return reply({error:'Import is not configured'},503);
  const candidate=req.headers.get('x-tbb-import-secret')||'';
  if(!candidate||candidate.length>512||!await sameSecret(candidate,secret))return reply({error:'Unauthorized'},401);
  try{
    const raw=await req.text();if(raw.length>2048)return reply({error:'Request too large'},413);
    const input=JSON.parse(raw);
    if(input.guild_id!==GUILD||input.channel_id!==CHANNEL||!isSnowflake(input.message_id))
      return reply({error:'Not an authorized announcement source'},403);
    // The relay sends only IDs. Fetch authoritative current message content from
    // Discord instead of trusting user-supplied titles or announcement text.
    const discord=await fetch('https://discord.com/api/v10/channels/'+CHANNEL+'/messages/'+input.message_id,{
      headers:{Authorization:'Bot '+bot}
    });
    if(!discord.ok)return reply({error:'Unable to verify Discord message',discordStatus:discord.status},502);
    const message=await discord.json();
    if(message.id!==input.message_id||message.channel_id!==CHANNEL)return reply({error:'Source mismatch'},403);
    const text=typeof message.content==='string'?message.content.trim():'';
    const embeds=Array.isArray(message.embeds)?message.embeds.flatMap((e:any)=>[e.title,e.description,...(Array.isArray(e.fields)?e.fields.flatMap((f:any)=>[f.name,f.value]):[])]).filter((s:unknown)=>typeof s==='string'&&s.trim()).join('\n'):'';
    const content=[text,embeds].filter(Boolean).join('\n\n');
    // Do not publish empty/system-only messages; attachment-only posts need review.
    if(!content)return reply({skipped:'No readable text; review in Discord'},200);
    const date=new Date(message.timestamp);
    if(!Number.isFinite(date.getTime()))return reply({error:'Missing source date'},422);
    const title=(content.split('\n').find((x:string)=>x.trim())||'Discord announcement').replace(/^\s*#+\s*/,'').trim().slice(0,140)||'Discord announcement';
    const source='https://discord.com/channels/'+GUILD+'/'+CHANNEL+'/'+message.id;
    const suffix='\n\nDiscord: '+source;
    const maxLength=10000-suffix.length;
    const body=content.length>maxLength?content.slice(0,maxLength-100)+'\n\n[Preview shortened; open Discord for the full announcement.]'+suffix:content+suffix;
    const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false}});
    // Explicitly configured existing HQ attribution account; do not represent the
    // Discord author as a different member. Verify this account during setup.
    const {data:member,error:membershipError}=await db.from('tbb_memberships').select('status').eq('user_id',creator).maybeSingle();
    if(membershipError||member?.status!=='approved')return reply({error:'Configured attribution account is not approved'},503);
    const {data:adminRole,error:roleError}=await db.from('tbb_user_roles').select('user_id').eq('user_id',creator).eq('role','admin').maybeSingle();
    if(roleError||!adminRole)return reply({error:'Configured attribution account is not an administrator'},503);
    const {error}=await db.from('tbb_post_announcements').upsert({
      discord_message_id:message.id,title,body,
      created_by:creator,status:'published',is_pinned:false,published_at:date.toISOString()
    },{onConflict:'discord_message_id',ignoreDuplicates:true});
    if(error)return reply({error:'Announcement import failed; check phase 10 schema and constraints'},500);
    return reply({ok:true,message_id:message.id});
  }catch{return reply({error:'Import failed'},500)}
});
