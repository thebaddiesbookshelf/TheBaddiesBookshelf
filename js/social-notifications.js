// Read-only counts: the same member-scoped filters and RLS used by the existing site.
export async function getSocialCounts(db,userId){
 const friends=async()=>{
  const r=await db.from('tbb_friend_notifications').select('id',{count:'exact',head:true}).eq('recipient_id',userId).eq('is_read',false);
  if(r.error)throw r.error;return r.count||0;
 };
 const mail=async()=>{
  let total=0;
  for(let offset=0;;offset+=500){
   const q=await db.from('tbb_vm_conversations').select('id').eq('status','accepted').or('member_a.eq.'+userId+',member_b.eq.'+userId).order('id').range(offset,offset+499);
   if(q.error)throw q.error;
   const ids=(q.data||[]).map(r=>r.id);
   for(let i=0;i<ids.length;i+=50){
    const r=await db.from('tbb_vm_messages').select('id',{count:'exact',head:true}).in('conversation_id',ids.slice(i,i+50)).neq('sender_id',userId).is('read_at',null);
    if(r.error)throw r.error;total+=r.count||0;
   }
   if(ids.length<500)break;
  }
  return total;
 };
 const [f,m]=await Promise.allSettled([friends(),mail()]);
 return {notifications:f.status==='fulfilled'?f.value:null,mail:m.status==='fulfilled'?m.value:null};
}
