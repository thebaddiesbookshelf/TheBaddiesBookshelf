# Phase 09F — The Reading Edit & approved Activity Hub refresh

## Install locally
Extract the ZIP directly into the existing website project root AFTER Phase 09D. Keep the folder structure. It contains only the new/changed 09F files plus the three generated-art sources (the UI uses CSS crops from the approved concept artwork, not screenshot buttons or static interface text).

This patch is based on the supplied 06 reference and 06A–09D ZIPs. If you have edited any same-named files since then, merge those changes instead of overwriting blindly. The main site-navigation JS/CSS, account/auth configuration, current database, preexisting Bingo/A–Z mechanics, and all other website files remain unchanged. The admin replacement is the latest provided Phase 07 admin with one new Activities Studio link.

**No SQL, commit, push, Netlify deployment, or Edge Function deployment until Phase 10.**

## New experiences
- Activity Hub uses the approved glossy pink/plum concept, card art, compact sidebar and shared bubble navigation. All provided activity pages use the exact same four navigation buttons (Activity Hub, Monthly, BiMonthly, Annual) with category highlight. Standalone external Book Chain site is outside this navigation; it will be linked when its URL is configured.
- Separate program pages for Pokémon: The Baddie League, Booked for Business and Book Chain. They are informational, not playable replicas. Enter actual signup / standalone links and optional artwork in HQ Activities Studio. No role gate on these activities.
- Annual trackers: 9 master cards, 10 separately tracked editions (Titles and Authors independently). All tracker progress is private per Baddie. Join/pause can be done from card or detail; saving a square joins the relevant tracker. Progress stays saved on pause.
- Reading Log: eligible 2027 finished books may be imported from the member's own My Library after review. Imported entries are snapshots, not live bidirectional sync; changes after import can be made in the separate log. Existing ownership is self-attested. Manual readings and rereads can be added separately. No changes to My Library schema or history. 
- 12 Recs: 12 distinct friend names and recommendations; assign a finished book when read.
- Annual A–Z: title/author variants and letter validation, 26 each, separately eligible for a reward.
- Trope Trials: all five spreadsheet realms, seven tropes each; three complete realms qualify, all five unlock the Grand Conquest display.
- Rainbow: all 20 original colors. Between Borders: 20 countries, setting or author qualification. Zodiac: all 12 original prompts. Owned: first 15 qualifying finished readings from the log auto-fill by date. Bucket List: 25 self-entered goals, separate from Dreambook.
- 27 in '27: 27 individually configurable curated prompts, blank until HQ publishes. In-use published prompts are protected from casual edits. The earlier spreadsheet's automatic consecutive-reads model was deliberately overridden by the user's final choice.
- Dreambook: collage first, compact goals and privacy/progress area; original edition/storage and owner controls preserved. Private editions no longer offer Storyline completion sharing. Public-to-members editions offer explicit opt-in post, not automatic publication. Completion remains separate from Bucket List.
- Alphabet Affair: compact 26-square shared board, side detail, per-square claim/release/complete through existing secure RPC, mini archive and history search across books/readers. Pre-2027 board reflects January preview; January and February layouts use the approved storybook/celestial direction. Other months use the storybook shell until specific colors/artwork are supplied. The original archive records are retained; a full historical theme snapshot system is not included.
- January Bingo: the original 24 user-supplied prompts + proposed free center, per-square book fields/optional activity notes, saved completion and line count. It stays a preview until HQ approves the center and publishes using Prompt Studio. The existing official Bingo/legacy A–Z pages remain available and retain their underlying logic/data.
- Rewards: 150,000 Bookmarks, 20 Charms and 10 Trinkets per completed tracker (separate A–Z rewards). UI displays completion eligibility. No currency writes, bot credit, reward issuance or forged reward records. The claim process remains the existing Discord/manual process until a verified reward integration is built.

## Phase 10 database sequence
Follow the ordered migrations in Phase 09E. After its 09D security patch, stage and execute only this new migration once:
  sql/phase9f-annual-trackers.sql
Review schema assumptions against the real project first. Its own transaction creates private user-owned tables, column-restricted admin configuration, same-user foreign keys, and validation triggers. It relies on existing tbb_memberships, tbb_user_roles, tbb_bookshelf_entries and auth.users. No live SQL tests have been performed. Do not blindly re-run the script if it errors; inspect actual transaction state. Repeat the Phase 09D audit and cross-user negative tests after 09F.

## QA (required before launch)
- Verify existing main navbar visually unchanged; every supplied activity route contains the shared subnav with active highlight. Test direct paths, back-to-hub, external links and mobile. Existing events.html was not present in the supplied reference; when available add the same stylesheet/module and data-activity-subnav mount to it and other external/local activity pages not in this archive.
- Live stage tests with anonymous, pending, approved A, approved B and admin: A cannot read/write B's log, enrollment, tracker squares or Bingo. Members cannot update prompt config, read unpublished prompt labels, or publish Bingo. Admin can change approved config but cannot access others' personal tracker data. No direct wallet writes. Inspect all effective RLS/grants.
- Calendar date uses Central time; test pre-opening, Jan 1–31 logging, month rollover, 2027 eligibility and year end. Verify Jan Bingo opening after approved HQ publication. 27 prompts not yet provided.
- A–Z: leading articles, author first/last, invalid letter, same book across applicable prompts; separate reward indicators. Trope 3/5 and 5/5. Rainbow 20, Zodiac 12, borders 20 distinct country strings, recs 12 distinct person strings, owned auto progress, custom bucket goals. Review genuine qualifications and ambiguous country/author aliases manually. Clear/edit/remove an entry, import eligible My Library item, log reread, pause/rejoin and refresh; confirm another account cannot access it.
- Verify manual reward review before credit; no reward request or currency automation exists. No duplicate credits.
- Check Dreambook private/shared, signed images, owner vs viewer, optional milestone post and no private goal post. Check Alphabet archive zoom/search and shared board concurrency. 
- Verify the complete production SQL migrations in staging (including 09D security); backup before release. The previously flagged BRL nav regression/backend archive enforcement and actual admin logging remain separate launch-critical fixes, not changed by this activity patch.
- Visual browser QA still pending: local system chromium executable is unavailable; no rendered browser/mobile or live Supabase testing was completed this turn. JavaScript syntax and model/count tests were performed locally.
