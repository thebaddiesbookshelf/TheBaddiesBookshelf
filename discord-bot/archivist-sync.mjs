// Server-only adapter for The Archivist. Never bundle into a webpage.
export async function sendArchiveSnapshot(snapshot, {
  endpoint=process.env.TBB_ARCHIVIST_ENDPOINT,
  secret=process.env.TBB_ARCHIVIST_SECRET
}={}) {
  if(!endpoint || new URL(endpoint).protocol!=='https:' || !secret || secret.length<32)
    throw new Error('Secure TBB archive endpoint and secret required');
  const response=await fetch(endpoint,{
    method:'POST',
    headers:{'Content-Type':'application/json','x-tbb-archivist-secret':secret},
    body:JSON.stringify(snapshot),
    signal:AbortSignal.timeout(15000)
  });
  if(!response.ok) throw new Error('TBB archive sync HTTP '+response.status);
  const {status}=await response.json();
  if(!['accepted','stale','unlinked'].includes(status)) throw new Error('Unexpected TBB archive response');
  return status;
}
