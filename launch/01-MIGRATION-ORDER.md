# Phase 09E | Migration and launch order

**Save this for Phase 10. Do not run any SQL today.** These are ordered checkpoints rather than an executable migration bundle. The previously supplied scripts are retained in the project; none are duplicated here.

## A. Freeze and protect before changing anything

- Record the currently deployed commit, Netlify configuration, Supabase project and redirect settings, and the local uncommitted work. Make a separate local backup of the entire project outside the repository, including untracked files. Keep credentials out of documentation and Git.
- Make and validate a restorable backup of database records/schema (including memberships, login identity relationships, personal libraries, reading logs, BRL, Storyline), Storage objects and access/configuration. Confirm which objects and account state are actually recoverable. Test recovery in a non-production environment.
- Verify the existing approved admin account and at least two distinct approved member test accounts, a pending account and a logged-out session. Record the original account UUIDs and relevant record counts without exporting personal information unnecessarily.
- Review the ordered ZIP patches already copied to the local project: 06A → 06B → 06C → 06D → 06E → 07 (latest corrected version) → 08 → 09A Revised → 09B → 09C → 09D. Do not copy old review/partial ZIPs over the project. Keep the 09A visual redesign unfinished until user approval. If a file changed intentionally after its package, reconcile rather than overwrite.
- Run the optional offline checker from the repository root (or skip if Python is unavailable): `python launch/qa/check_local_files.py .`. A hash mismatch is a review item, not permission to revert your local changes.
- Review any existing SQL history and actual schema before deciding whether a file is pending. A local SQL filename is not evidence it has been applied.

## B. Inspect in Supabase, only at the final setup window

Run read-only checks first, preferably against the staging copy:

| File | Purpose |
|---|---|
| `sql/phase6-inspect-brl.sql` | Existing BRL book submission function signatures and definitions |
| `sql/phase6-inspect-brl-tables.sql` | Existing BRL tables/columns and structure |
| `sql/phase9d-audit-readonly.sql` | Inventory current policies, RLS, table grants, storage and related security state |

Capture the findings securely. These scripts do not implement live admin logging or BRL retirement. The BRL inspection outputs are required to design the authorized submit-on-behalf RPC using the actual scoring logic. Review policies that already exist; permissive policies may overlap. Do not send secrets or member data into chat.

## C. Migration dependency sequence

First rehearse on staging. Apply **one verified pending migration at a time**. Confirm expected schema, grants and test results before continuing. Never blindly re-run a script; some policy definitions are not rerunnable. If a statement fails, stop, record the full error and the verified database state, determine whether it committed, and reconcile before attempting anything else.

### Earlier foundation (Phases 01–05)

These filenames are from the earlier project reference, not newly created by 09E. Verify names and dependencies in your actual repository before executing. Run only any confirmed pending files in dependency order, with the existing account/membership, library and reading foundation already in place.

1. `sql/phase2-homepage-content.sql`
2. `sql/phase3-audiobooks.sql`
3. `sql/phase3b-book-details-tags.sql`
4. `sql/phase3c-unified-tags.sql`
5. `sql/phase3d-genre-trope-filters.sql`
6. `sql/phase4-reading-goals.sql`

Check existing books and format associations, filters/tags, reading goals and original member histories. This is not a guarantee that the six scripts alone install a blank database; the existing app has prior dependencies.

### Confirmed files from the Phase 06–09D ZIPs

| Step | SQL file | Check before moving on |
|---|---|---|
| 7 | `sql/phase6a-activities.sql` | Existing tbb_activities has new art/link/order fields, seed records appear once, existing member/admin access holds. Verify the actual activity dates and seed creator. |
| 8 | `sql/phase6b-alphabet.sql` | tbb_alphabet_entries, authenticated read policy, restricted action RPC, correct hub link. Concurrency, duplicate and month rollover tests pass. |
| 9 | `sql/phase6c-dreambook.sql` | tbb_dreambooks, tbb_dreams, private storage bucket, owner-only edits and opted-in member reads. Dreambook card exists. |
| 10 | `sql/phase7-discord.sql` | Role map, verified membership, wallet, badges and announcements. Anonymous and unapproved access denied. No member can directly write verified roles or balances. |
| 11 | `sql/phase9d-audit-readonly.sql` | Review actual policies/grants, especially all storage policies. Address conflicts before final hardening. |
| 12 | `sql/phase9d-security.sql` | Apply once after reviewing current state. Verify private bucket, restricted wallet and member writes, function grants/search paths. |
| 13 | `sql/phase9d-audit-readonly.sql` | Re-audit the effective permissions after security changes; run negative tests. |

06D, 06E, 08, 09A, 09B and 09C have no new write migrations; 06E has the two read-only inspections above. 09E itself contains no SQL. 09F and any BRL/security fixes may introduce additional migrations: review their dependencies and update this sequence before production, then repeat the final security audit.

## D. Discord and mobile configuration

After the necessary database migrations on staging:
- Server ID: `1353176666171641917`; invite: https://discord.gg/bqbWJGPjbP .
- Golden Shelf Baddies channel: `1439762005388165150` (channel ID, **not** role ID). Only enter confirmed actual role IDs when available, with scope and display labels.
- Configure the existing Supabase Auth project for Discord provider and manual linking. Validate the callback route and allowlist for the actual deployment URL. Never create new accounts just to link existing members; preserve original UUID and history.
- Deploy the latest 09D version of `supabase/functions/tbb-discord-sync/index.ts` only after configuring the required server environment. The Discord bot token belongs in a protected server-side secret, not a file in Git or a browser script. Verify the bot is in the correct server and is permitted to read the needed member information.
- Check all 09D permission test cases in the QA document. Existing sign-in remains the default; Discord-only sign-in, automated currency sync, earned badges and remote notifications are not production-ready.
- Check all entry pages for static manifest and icon additions, exactly one intended service worker, mobile navigation, installation and offline behavior.

## E. Production release (Phase 10 only)

Only after every launch-critical checkbox passes or a noncritical item has an explicit agreed deferral:
1. Take a fresh production backup and confirm the release window; finalize the SQL order including remaining fixes.
2. Apply the reviewed and staged database migrations to the actual target, then repeat permissions and data-preservation verification. If existing website/database compatibility is uncertain, use a controlled maintenance window.
3. Deploy the reviewed Edge Function and secrets, verify existing sign-in and auth linking without account loss.
4. Review `git status` and diffs. Include intended website files only, exclude secrets, backups and raw inspection exports; commit/push the approved release at Phase 10. Use the correct repository and deployment environment.
5. Verify the deployed site on desktop and phone, existing login, homepage, library, audiobook playback, member/admin paths and test member activities. Record deployed commit and test results.
6. Roll back the website to the known-good release if critical regression appears. Database rollback is a separate reviewed recovery decision: avoid dropping user data or undoing migrations blindly.
7. Announce only the features verified live, with install tutorial and admin handoff. Keep monitoring authentication, booking/logging failures, player failures and access issues.

The current deployed site, actual database state, and complete Phases 01–05 source archive have not been independently inspected in this pass. No live migrations, release actions, backups or account changes were performed.

## Phase 10D Update
All 14 migrations completed. Discord OAuth and manual linking configured. Before User Created hook active using public.tbb_block_discord_signup(jsonb). Five redirect URLs configured. Email registration allowed; new Discord account creation blocked.
