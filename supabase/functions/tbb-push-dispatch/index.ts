import {createClient} from 'https://esm.sh/@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';
const encoder=new TextEncoder();
const json=(x:unknown,status=200)=>new Response(JSON.stringify(x),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
async function equal(a:string,b:string){const [x,y]=await Promise.all([a,b].map(v=>crypto.subtle.digest('SHA-256',encoder.encode(v))));let diff=0;const aa=new Uint8Array(x),bb=new Uint8Array(y);for(let i=0;i<aa.length;i++)diff|=aa[i]^bb[i];return diff===0}
export function validEndpoint(value:string){
 try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&!u.hash&&/^(?:fcm\.googleapis\.com|android\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)$/.test(u.hostname)&&u.pathname!=='/'&&value.length<=2048}catch{return false}
}
const messages:Record<string,string>={friend:'You have a new friend request in TBB.',mail:'You have a new Vanity Mail message.',announcement:'A new announcement is waiting in The Baddie Post.',test:'Your TBB remote notification test reached this device!'};
Deno.serve(async req=>{
 if(req.method!=='POST')return json({error:'Method not allowed'},405);
 const secret=Deno.env.get('TBB_PUSH_DISPATCH_SECRET')||'',pub=Deno.env.get('TBB_PUSH_VAPID_PUBLIC')||'',priv=Deno.env.get('TBB_PUSH_VAPID_PRIVATE')||'',url=Deno.env.get('SUPABASE_URL'),key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
 if(secret.length<32||!pub||!priv||!url||!key)return json({error:'Push not configured'},503);
 const offered=req.headers.get('x-tbb-push-secret')||'';if(offered.length>256||!await equal(secret,offered))return json({error:'Unauthorized'},401);
 const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
 const start=Date.now();let sent=0,retry=0,dropped=0,gone=0;
 try{
  webpush.setVapidDetails(url,pub,priv);
  for(let batch=0;batch<15&&Date.now()-start<35000;batch++){
   const {data,error}=await db.rpc('tbb_push_claim',{p_limit:20});if(error)throw Error('Claim failed');
   if(!data?.length)break;
   await Promise.all(data.map(async (job:{job_id:number;attempt:number;endpoint:string;p256dh:string;auth_secret:string;kind:string})=>{
    let result='retry';
    if(!validEndpoint(job.endpoint)||!messages[job.kind]){result='drop';dropped++}
    else try{
     await webpush.sendNotification({endpoint:job.endpoint,keys:{p256dh:job.p256dh,auth:job.auth_secret}},JSON.stringify({body:messages[job.kind],tag:'tbb-'+job.job_id}),{TTL:3600,urgency:'normal',timeout:8000});
     result='sent';sent++;
    }catch(err){const status=(err as {statusCode?:number})?.statusCode;if(status===404||status===410){result='gone';gone++}else{retry++}}
    const {error:finishError}=await db.rpc('tbb_push_finish',{p_id:job.job_id,p_attempt:job.attempt,p_result:result});if(finishError)console.warn('Remote push acknowledgement failed');
   }));
  }
  return json({sent,retry,dropped,gone});
 }catch{return json({error:'Dispatch unavailable',sent,retry,dropped,gone},500)}
});
