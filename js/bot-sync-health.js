// HQ display: recent heartbeats show integration contact, not Discord gateway uptime.
export function syncStatus(data,label){
 const h=data?.connection;
 if(!h?.last_contact)return data?.last_received
  ?'Saved snapshots received · waiting for '+label+' connection heartbeat.'
  :'Awaiting first sync from '+label+'.';
 const contact=Date.parse(h.last_contact),age=Date.now()-contact;
 const when=new Date(h.last_contact).toLocaleString(),mode=h.mode==='pilot'?'Pilot · test member only':'Live · linked members';
 if(!Number.isFinite(contact)||age>5*60000)return mode+' · Connection stale. Last contact: '+when+'.';
 const healthy=h.state==='ok';
 return mode+' · '+(healthy?'Connected — last pass successful':'Needs attention — last pass reported failures')+
 ' · Last contact: '+when+' · '+(h.delivered||0)+' delivered, '+(h.unchanged||0)+' unchanged, '+(h.unlinked||0)+' unlinked, '+(h.failed||0)+' failed.';
}
export function snapshotStale(value){return !Number.isFinite(Date.parse(value))||Date.now()-Date.parse(value)>20*60000}
