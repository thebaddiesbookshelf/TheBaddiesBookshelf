# TBB announcement synchronization — #bookshelf-updates

This uses the existing Phase 09G relay, not a separate economy bot. Guild: 1353176666171641917. Channel: 1452474198474625055. New readable posts are published to The Baddie Post for approved members. Edits, deletions, pins, archival and historical backfill are not synchronized. Existing archived imports stay archived on a duplicate event. Attachment-only and unreadable posts are skipped; the original Discord link accompanies readable posts.

## Jaiyah / HQ

1. Install the guarded update, paste the copied SQL migration in Supabase SQL Editor and run it.
2. In the Supabase Edge Function secrets dashboard, confirm DISCORD_BOT_TOKEN is the existing authorized bot token. Do not share or copy it to browser code.
3. Add TBB_DISCORD_IMPORT_SECRET, a unique random 32+ character secret, and TBB_DISCORD_ANNOUNCEMENT_AUTHOR_ID, the UUID of the approved HQ administrator responsible for imports. Retrieve the UUID from Supabase Authentication > Users. Keep the secret private and supply the same value to Angel via a secure secret-sharing method, not Discord chat or Git.
4. Deploy the updated tbb-baddie-post-import Edge Function in the existing linked project. The relay uses its own secret header rather than a member JWT: `npx.cmd supabase functions deploy tbb-baddie-post-import --no-verify-jwt`. The CLI must be linked to the intended project first. Do not turn off JWT verification for other functions.
5. Open Doll Headquarters > Discord Hub & Rewards. The new panel displays receipt counts, not bot uptime.

## Angel / existing bot host

- Give the existing authorized bot access to #bookshelf-updates: View Channel, Read Message History, guild message events, and Message Content Intent as required for message content and embeds.
- Use the existing repository adapter discord-bot/baddie-post-relay.mjs. Call attachBaddiePostRelay(client, {endpoint: process.env.TBB_BADDIE_POST_ENDPOINT, secret: process.env.TBB_DISCORD_IMPORT_SECRET}) once on the existing discord.js client. Keep both values in server-only config. The endpoint is https://rmfmdetdykwfxxfzamhj.supabase.co/functions/v1/tbb-baddie-post-import.
- The bot sends only message IDs, not trusted content. The Edge Function reads Discord itself and validates the designated channel and administrator attribution.
- If the bot language differs, implement the same endpoint contract. Do not change the existing economy or badge integrations.

## Verify end-to-end (after deployment and bot attach)

1. Use an approved, clearly identified announcement that is intended for all Baddies; this may notify real members if using the shared production database.
2. After posting it to the designated channel exactly once, open HQ > Discord Hub & Rewards and refresh the announcement panel.
3. Open Baddie Post and verify exactly one published entry. As an approved member, verify the post appears and the notification bell registers it. If testing retry, send the same message ID again through the server relay; it must not create another row.
4. Post in an unrelated test channel only if authorized; it must not import.
5. Check Book Fairy and Archivist receipt counts. Actual wallets and badges remain read-only mirrors; do not fabricate reward or badge entries to test them.

Separate setup guides: discord-bot/REWARDS-SETUP.md and discord-bot/ARCHIVIST-SETUP.md.
