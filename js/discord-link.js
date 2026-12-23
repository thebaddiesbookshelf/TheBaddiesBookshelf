import { db } from './auth.js';

// This is intentionally account linking, never OAuth sign-up/sign-in.
// It must be initiated from a verified, existing member session.
export async function initializeDiscordLink(expectedUserId) {
  const button = document.getElementById('connectDiscord');
  const status = document.getElementById('discordLinkStatus');
  if (!button || !status || !expectedUserId) return;
  const set = (message, enabled) => {
    status.textContent = message;
    button.disabled = !enabled;
  };
  async function check() {
    const { data: { user }, error } = await db.auth.getUser();
    if (error || user?.id !== expectedUserId)
      throw new Error('Please sign in to your existing TBB account again.');
    const { data, error: identityError } = await db.auth.getUserIdentities();
    if (identityError) throw identityError;
    const linked = (data?.identities || []).some(identity => identity.provider === 'discord');
    button.textContent = linked ? 'Discord connected ✓' : 'Connect Discord';
    set(linked ? 'Your existing TBB account is linked to Discord.' :
      'Link Discord to this account. Your reading records and profile stay with your existing TBB account.', !linked);
    return linked;
  }
  button.addEventListener('click', async () => {
    set('Preparing your secure Discord connection…', false);
    try {
      if (await check()) return;
      set('Opening Discord authorization…', false);
      const { error } = await db.auth.linkIdentity({
        provider: 'discord',
        options: { redirectTo: new URL('member.html', location.href).href },
      });
      if (error) throw error;
    } catch (error) {
      set('Could not connect Discord. Confirm account linking is enabled and try again, or contact TBB staff. ' +
        (error?.message || ''), true);
    }
  });
  try {
    await check();
  } catch (error) {
    set('Unable to verify your Discord connection. Refresh or sign in again.', false);
  }
}
