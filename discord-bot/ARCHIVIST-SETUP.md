# The Archivist — separate website integration

The website reads verified per-member earned badges. The Archivist remains the only authority that awards or revokes them. This is independent of The Book Fairy and its existing reward endpoint. No existing Discord records or website badge catalog are migrated or deleted by installing this package.

## Before connecting
Angel: confirm the actual bot database contains all awarded badges and stable award IDs, the original artwork (stable HTTPS URLs), names, descriptions, and timestamps if available. Confirm whether repeated badges are allowed. The included adapter is a contract to wire to the actual bot; it is not yet connected to The Archivist's data store.

## Deploy when Angel is ready
After Jaiyah applies sql/phase11-archivist.sql:
- Configure a newly generated secret TBB_ARCHIVIST_SECRET (32+ random characters, ideally 64) in Supabase Edge Function secrets and in The Archivist's private server environment. Do not reuse the Book Fairy secret or expose tokens anywhere.
- From the linked project repo, deploy only this function:
  npx.cmd --yes supabase@3.8.0 functions deploy tbb-archivist-sync --no-verify-jwt
  The function itself verifies the secret. Do not alter other functions' authentication.
- Configure TBB_ARCHIVIST_ENDPOINT=https://rmfmdetdykwfxxfzamhj.supabase.co/functions/v1/tbb-archivist-sync
- Use discord-bot/archivist-sync.mjs on the bot server or implement its equivalent.

POST JSON with Content-Type application/json and x-tbb-archivist-secret header. The entire member's authoritative collection is a single snapshot; do NOT send a partial list or send an empty list when the source lookup fails. The source timestamp must reflect the stored authoritative snapshot version, monotonically increasing per Discord user. Dates ISO UTC. Use string Discord IDs, not JS numbers.

Example only (do not send fictional badge data):
```json
{
  "guild_id": "1353176666171641917",
  "discord_id": "<real Discord user ID>",
  "source_updated_at": "2026-12-24T20:30:00.000Z",
  "badges": [
    {"id":"<stable earned award ID>","name":"<actual badge name>","description":"<actual description>","image_url":"https://<stable-approved-image-url>","earned_at":"2026-12-21T21:40:00.000Z"}
  ]
}
```
id and name required. description, image_url, earned_at optional or null. Use a unique award ID per instance if repeatable. Never include sensitive approval notes, Discord messages, or member identification beyond the required Discord ID. Use stable approved artwork URLs, not transient signed Discord attachments unless refreshed. Limit: 500 awards and 512 KiB JSON snapshot per approved member; contact Jaiyah before connecting if any collection exceeds these limits. No roles required.

Backfill all existing collections, compare counts with the bot before enabling live change events, and reconcile periodically for newly linked members. After actual committed awards/revocations send the complete fresh collection; retry transient failures respecting backoff, and never mutate the bot's data because website sync failed. Status accepted / stale / unlinked. Same or older snapshot cannot overwrite newer data. Keep original bot backups. Test with a consenting member first.
If Angel merges the bots, the two existing HTTPS contracts can still remain separate and the new bot can call both. Never change the source of truth or recreate existing member accounts.
