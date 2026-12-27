import { db } from './auth.js';
import {syncStatus,snapshotStale} from './bot-sync-health.js';
const byId = id => document.getElementById(id);
const fmt = n => Number.isSafeInteger(n) && n >= 0 ? n.toLocaleString('en-US') : '—';
const date = v => v ? new Date(v).toLocaleString() : '—';
let memberMounted = false;
let hqMounted = false;
export function mountRewardWallet(userId) {
  if (memberMounted || !byId('rewardWallet')) return;
  memberMounted = true;
  const root = byId('rewardWallet'), status = byId('rewardWalletStatus');
  function mirrorOverview(){
    for(const key of ['bookmarks','charms','trinkets']){const el=byId('summary-reward-'+key);if(el)el.textContent=byId('reward-'+key).textContent;}
    const el=byId('summaryRewardStatus');if(el)el.textContent=status.textContent;
  }
  let channel, timer, debounce, busy = false, rerun = false, stopped = false, epoch = 0;
  const clear = () => {
    for (const key of ['bookmarks','charms','trinkets']) byId('reward-'+key).textContent = '—';
    byId('rewardLastReceived').textContent = '—';
    mirrorOverview();
  };
  async function refresh() {
    if (stopped || document.hidden) return;
    if (busy) { rerun = true; return; }
    busy = true;
    const token = epoch;
    try {
      const {data:{session},error:authError} = await db.auth.getSession();
      if (stopped || token !== epoch) return;
      if (authError || session?.user.id !== userId) {
        clear(); status.textContent = 'Sign in to view your wallet.'; return;
      }
      const {data,error} = await db.rpc('tbb_read_discord_wallet');
      if (stopped || token !== epoch) return;
      if (error) throw error;
      clear();
      if (!data?.linked) status.textContent = 'Connect your existing Discord account to receive your balances.';
      else if (!data.wallet) status.textContent = 'Discord connected. Waiting for The Book Fairy to send your first balance.';
      else {
        for (const key of ['bookmarks','charms','trinkets']) byId('reward-'+key).textContent = fmt(data.wallet[key]);
        byId('rewardLastReceived').textContent = date(data.wallet.synced_at);
        status.textContent = snapshotStale(data.wallet.synced_at) ? 'Showing your last saved balances — awaiting a fresh sync.' : 'Last received balance from The Book Fairy.';
      }
    } catch {
      if (!stopped && token === epoch) {
        clear(); status.textContent = 'Wallet temporarily unavailable. Retrying automatically.';
      }
    } finally {
      mirrorOverview();
      busy = false;
      if (rerun && !stopped) { rerun = false; schedule(); }
    }
  }
  function schedule() { clearTimeout(debounce); debounce = setTimeout(refresh, 250); }
  function start() {
    if (channel) return;
    stopped = false;
    channel = db.channel('tbb-wallet-'+userId);
    for (const event of ['INSERT','UPDATE']) channel.on('postgres_changes',
      {event,schema:'public',table:'tbb_bell_refresh_signals',filter:'topic=eq.'+userId},schedule);
    channel.subscribe(s => { if(s === 'SUBSCRIBED') schedule(); });
    timer = setInterval(refresh, 30000);
    schedule();
  }
  function stop() {
    stopped = true; epoch++; clear(); clearTimeout(debounce); clearInterval(timer);
    if(channel) { void db.removeChannel(channel); channel = null; }
  }
  byId('rewardRefresh').addEventListener('click',refresh);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden) schedule();});
  window.addEventListener('focus',schedule);
  window.addEventListener('pagehide',stop);
  window.addEventListener('pageshow',start);
  db.auth.onAuthStateChange((_event,session)=>{
    if(session?.user.id !== userId) {stop(); status.textContent='Sign in to view your wallet.';mirrorOverview();}
  });
  start();
}
export function mountRewardDesk() {
  if (hqMounted || !byId('discordRewardsDesk')) return;
  hqMounted = true;
  const button = byId('rewardDeskRefresh'), status = byId('rewardDeskStatus');
  let busy = false;
  async function refresh() {
    if(busy) return;
    busy = true; button.disabled = true;
    try {
      const {data,error} = await db.rpc('tbb_reward_sync_status');
      if(error) throw error;
      byId('rewardDeskLinked').textContent = fmt(data.linked);
      byId('rewardDeskSynced').textContent = fmt(data.synced);
      byId('rewardDeskLast').textContent = date(data.last_received);
      status.textContent = syncStatus(data,'The Book Fairy');
    } catch {
      for(const id of ['rewardDeskLinked','rewardDeskSynced','rewardDeskLast']) byId(id).textContent = '—';
      status.textContent = 'Sync status unavailable. Confirm the database migration and your admin access.';
    } finally { busy = false; button.disabled = false; }
  }
  button.addEventListener('click',refresh);
  setInterval(()=>{if(!document.hidden && !byId('discordRewardsDesk').hidden && byId('discordRewardsDesk').getClientRects().length) void refresh();},30000);
  void refresh();
}
