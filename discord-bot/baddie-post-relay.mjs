// Optional adapter for an EXISTING discord.js bot. No token or secret belongs in the browser.
const GUILD='1353176666171641917', CHANNEL='1452474198474625055';
export function attachBaddiePostRelay(client, {endpoint,secret,onError=console.error}){
 if(!endpoint||!secret||secret.length<32)throw new Error('Server-side TBB relay settings required');
 if(new URL(endpoint).protocol!=='https:')throw new Error('Relay endpoint must be HTTPS');
 const handler=async message=>{
   if(message.guildId!==GUILD||message.channelId!==CHANNEL)return;
   try{
     const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json','x-tbb-import-secret':secret},body:JSON.stringify({guild_id:GUILD,channel_id:CHANNEL,message_id:message.id})});
     if(!response.ok)throw Error('Announcement relay returned '+response.status);
   }catch(error){onError(error,message.id)} // HQ can retry failed message IDs. Do not retry blindly.
 };
 client.on('messageCreate',handler);
 return ()=>client.off('messageCreate',handler);
}
