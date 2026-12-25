import { db } from './auth.js';
let mounted=false;
const $=id=>document.getElementById(id);
export function mountAnnouncementDesk(){
  if(mounted||!$('announcementDeskRefresh'))return;
  mounted=true;
  const button=$('announcementDeskRefresh'),status=$('announcementDeskStatus');
  let busy=false;
  async function refresh(){
    if(busy)return;
    busy=true;button.disabled=true;
    try{
      const imported=db.from('tbb_post_announcements');
      const [total,last]=await Promise.all([
        imported.select('id',{count:'exact',head:true}).not('discord_message_id','is',null),
        db.from('tbb_post_announcements').select('created_at').not('discord_message_id','is',null).order('created_at',{ascending:false}).limit(1).maybeSingle()
      ]);
      if(total.error||last.error)throw total.error||last.error;
      const count=total.count,stamp=last.data?.created_at;
      $('announcementDeskCount').textContent=Number.isInteger(count)?count.toLocaleString('en-US'):'—';
      $('announcementDeskLast').textContent=stamp?new Date(stamp).toLocaleString('en-US',{timeZone:'America/Chicago',dateStyle:'medium',timeStyle:'short'})+' CT':'—';
      status.textContent=stamp?'Verified Discord imports received.':'Awaiting the first verified Discord announcement. This does not establish whether the bot is online.';
    }catch{
      $('announcementDeskCount').textContent='—';$('announcementDeskLast').textContent='—';
      status.textContent='Import status unavailable. Check the announcement migration and administrator access.';
    }finally{busy=false;button.disabled=false}
  }
  button.addEventListener('click',refresh);
  setInterval(()=>{if(!document.hidden&&$('discordRewardsDesk').getClientRects().length)void refresh()},30000);
  void refresh();
}
