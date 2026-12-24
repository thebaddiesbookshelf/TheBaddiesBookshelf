// Server-only adapter for The Book Fairy. Never bundle into a webpage.
export async function sendWalletSnapshot(snapshot, {
  endpoint=process.env.TBB_REWARDS_ENDPOINT,
  secret=process.env.TBB_DISCORD_REWARDS_SECRET
}={}) {
  if(!endpoint || new URL(endpoint).protocol!=='https:' || !secret || secret.length<32)
    throw new Error('Secure TBB rewards endpoint and secret required');
  const response=await fetch(endpoint,{
    method:'POST',
    headers:{'Content-Type':'application/json','x-tbb-rewards-secret':secret},
    body:JSON.stringify(snapshot),
    signal:AbortSignal.timeout(15000)
  });
  if(!response.ok) throw new Error('TBB wallet sync HTTP '+response.status);
  const {status}=await response.json();
  if(!['accepted','stale','unlinked'].includes(status)) throw new Error('Unexpected TBB wallet response');
  return status;
}
