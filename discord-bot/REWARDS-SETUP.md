# The Book Fairy → TBB Bookmark Vault
Angel owns the bot. The website is a read-only mirror of Book Fairy balances, not a second economy.

## Setup (bot owner, when ready)
1. Confirm the bot's storage/database is able to return the authoritative current total of all three balances by Discord user ID. Do not parse messages or use a separate balance.
2. Jaiyah installs the included website and SQL. The migration must succeed before this step.
3. In the linked TBB Supabase project, set the Edge Function secret TBB_DISCORD_REWARDS_SECRET to a securely generated random value (at least 32 characters, preferably 64). Set the identical value in the bot's private environment. Never send it in Discord, commit it, put it in HTML, or expose it to members.
4. From the repo, deploy only the included endpoint:
   `npx.cmd --yes supabase@3.8.0 functions deploy tbb-discord-rewards-sync --no-verify-jwt`
   The endpoint verifies the custom secret itself. Do not disable JWT checks on other functions.
5. Configure bot environment TBB_REWARDS_ENDPOINT = https://rmfmdetdykwfxxfzamhj.supabase.co/functions/v1/tbb-discord-rewards-sync
6. Use the included server-only rewards-sync.mjs adapter (or implement the same HTTPS request from the bot's language).

## Snapshot contract
POST JSON, x-tbb-rewards-secret header, Content-Type application/json.
All numbers are exact integer totals, not transaction deltas. Discord IDs must be strings.
Example payload (fictional balances, replace with real bot data; never send these example values):
```json
{
  "guild_id": "1353176666171641917",
  "discord_id": "<real Discord user ID>",
  "bookmarks": 100,
  "charms": 1,
  "trinkets": 3,
  "source_updated_at": "2026-12-24T20:30:00.000Z"
}
```
source_updated_at must reflect the authoritative stored snapshot and strictly increase per member across balance changes. Store the version durably. Do not assign a new timestamp to an old queued snapshot. Reconciliation should read current authoritative balances, and send the same timestamp for identical existing versions or a new timestamp only when taking a fresh authoritative snapshot.

- Send after each committed reward earn, spend, redeem or adjustment. Never change the economy because a website sync fails.
- Initially backfill every current wallet, including actual zero balances; repeat reconciliation regularly so newly linked members get their first snapshot without earning another reward. Use bounded concurrency, backoff for 429/5xx/network failures, and don't log credentials.
- accepted = copied; stale = same or older snapshot ignored; unlinked = no approved linked website identity currently exists (try again during reconciliation).
- The site matches verified Supabase Discord identities to approved members. No Discord role required. No account creation or member auto-approval. No balance data is public.
- No bot token or service-role key is required in the bot adapter; the Edge Function has its own server-side key. Only the shared endpoint secret is used.

## Test with consenting existing linked members
- Compare initial totals to The Book Fairy and test one genuine authorized earn/redeem.
- Verify Vanity updates while open, with a 30-second fallback after connection loss.
- A replay with an older timestamp must not overwrite current totals. A bad secret must return 401. An unlinked user should return unlinked.
- Verify a different member cannot read another wallet and ordinary members cannot submit snapshots directly.
- HQ reports linked accounts, synchronized accounts and latest received time, not bot uptime.
