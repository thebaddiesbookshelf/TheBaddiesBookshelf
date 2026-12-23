# Phase 09E | What remains

Status is based on the 11 supplied Phase 06A–09D ZIPs, inspected locally. Earlier package notes and code identify drafts, not proven live features. Phase numbers are checkpoints, not evidence of completion.

## Critical implementation and design decisions

### BRL — existing final season must remain available

- Keep active through New Year's Eve, with January 1 available for wrap-up; archive at **January 2, 2027, 12:00 a.m. CST (06:00 UTC)**. Keep historical scores and logs.
- **Confirmed file regression:** Phase 06E's `js/site-navigation.js` used the cutoff to switch BRL to Legacy Archive and hide My Reading Stats. Phase 08 and the latest 09B replacement reverted both to unconditional BRL links. Merge the cutoff into the current navigation without losing mobile or Discord updates. Keep the archive accessible only to the authorized audience.
- Existing cutoff code uses device time; implement and test server-enforced retirement for writes at the agreed time. Preserve authorized historical reads and decide whether archive adjustments are explicitly necessary. Never delete the old records.
- BRL admin workspace is still a draft: the manual form exports JSON only. The owner needs a searchable Baddie selection, title, author, pages and start/finish dates, with the existing scoring and proper authorized staff submission. Need the two read-only inspection results from SQL, then implement a tested admin-only submission endpoint with audit trail and duplicate protection. No impersonation or direct insert workaround.
- Review compact HQ layout and independently scrollable panels. Ensure 07's admin/member replacements still preserve archive and Activities Studio links (the supplied files contain the relevant markers; live behavior not tested).
- Treat these as critical if BRL remains active when release occurs. If the release is delayed past cutover, coordinate existing site retirement separately rather than losing history or silently disabling log entry.

### Activity Hub and monthly activity redesign — visuals first

Do **not** code the new visual direction before Jaiyah approves visual mockups.
- TBB (The Baddies Bookshelf), not Books & Besties. Permanent hub in TBB pink/plum, playful Y2K/MySpace, glossy rounded/bubbly cards and small square/rectangular side panels. Separate tabs/sections for monthly, bimonthly and annual; avoid endless page scrolling.
- Once an activity opens, use that month's theme colors/elements: January fairytale/Once Upon a New Year, February celestial/Written in the Stars. Show mockups for desktop and phone, then implement approved designs. Month palette/artwork rotation, archive theme retention and artwork management still need work.
- Hub must show real published activities, links, date ranges and chapter titles, no misleading fake progress. Revised hub fallback is planning-only when data is unavailable. Legacy challenge pages/data remain, but the revised hub no longer lists old tbb_challenges cards separately; verify all intended paths.
- Chapter I (Jan–Feb): Pokémon: The Baddie League and Booked for Business. Informational event cards with original themed artwork and signup channel link; no playable recreation on website. Booked for Business can use original fairytale bookstore imagery. Signup links need final IDs. Book Chain remains a standalone site with editable HQ URL placeholder until its actual URL exists; do not fabricate one.

### Monthly Alphabet Affair™
- Shared board, title-only letter (ignore A/An/The); title, author and optional image link. Books started or finished within the applicable month. Separate rounds after all 26 completed; archived rounds as small squares with zoom/readable details and full-month search.
- Unlimited claims, no expiry, claim/release/complete per square, name and book shown. No reuse in the same month across all rounds. Normalized title + author matching is in draft; verify title variants/reprints and concurrent actions. Prior history in old A–Z is not migrated.
- Current board uses polling, not realtime; January styling and January activity seed dates only. Repeatable monthly visibility and retained archive colors are unresolved.

### Monthly Bingo
Current January preview contains 24 supplied prompts plus a proposed free square; not an interactive logging board and not the new hub destination. Keep the existing Bingo intact until Angel's commands/rules are approved, then implement per-square book/activity logging, completion criteria and persistence. No invented rules or automatic awards.

### The Dreambook™
Annual personal vision board, collage at top, self-entered goals (title, description, optional image, target and completion dates), private by default, optional member sharing. End-of-2027 member choice; original edition retained. Finish and test visual approval, editing, privacy, shared access, storage cleanup and rollover. A signed image link may still work briefly until expiration. Do not expose the private collage/description in Storyline.
Storyline sharing draft uses explicit opt-in text posts for selected milestones, existing audiences all_baddies / besties_only; no rich covers, review/reread-specific events, server dedupe or saved sharing preference. Check actual start/finish event coverage before describing it as automatic. Verify private goal completion never publishes without explicit consent.

### 09F — Annual challenge trackers (next build)

Source of truth: [2027 Master Reading Challenge Tracker](https://docs.google.com/spreadsheets/d/1r5xZY01pmaQMXvSua64w-z_DtbPiHPCnFhOrWrCC30g/edit?usp=sharing).
Inspect all relevant tabs, prompts, fields, formulas and instructions before coding; do not invent unknown prompts or edit the master spreadsheet. Show visual mockups for the annual dashboard and tracker views first.
- 12 Recs From 12 Friends
- The A–Z Challenge (annual; distinguish from monthly Alphabet Affair)
- Trope Trials
- Read the Rainbow
- Between Borders
- 27 in '27
- The Bookish Zodiac
- Read What You Own
- Bookish Bucket List
All nine optional and independent; books finished Jan 1–Dec 31 2027; all formats and rereads count; a book can count toward multiple challenges/applicable prompts. No required check-ins.
Provide each approved Baddie with per-member records and edits, optional My Library linking for finished reads, preserved progress and master spreadsheet link. Avoid public exposure of personal tracker records. Bookish Bucket List and Dreambook relationship should be confirmed from actual tracker and user intent, not silently merged.
Completion reward per annual challenge: 150,000 Bookmarks, 20 Charms and 10 Trinkets, claimable during the year. Do not automate credit without verified completion and authorized bot/account integration; confirm repeat-claim and review rules. The master sheet was not opened or modified during 09E.

## Integration features not yet complete

| Area | Current draft / gap | What must happen |
|---|---|---|
| Discord | Existing-account linking and server sync function drafted; no automatic refresh or complete unlink lifecycle. | Verify identity and UUID preservation, revoked membership, collisions; use trusted role IDs and backend policies, not browser flags. |
| Role-gated features | Helper and display mapping only; role IDs undecided. | Default all listed challenges/activities and Book Chain to approved members without special role gate; enforce future restrictions on server-side operations. |
| Currency and badges | Wallet is read-only; badge directory is informational. | Design trusted bot-to-site sync, exact currency source and verified balances/earned badges. No fake balances/awards. |
| Announcements | Website-only publication; no cross-post automation. | Confirm what Discord integration should do; finish edit/remove controls. |
| PWA | Install/offline scaffold and provisional TBB monogram. | Test actual mobile installs and replace artwork if approved; remote push subscription storage, protected sender and delivery are absent. |
| Audiobook player | 09C targeted restore/retry changes. | Test actual signed audio, formats, upload permissions, seek/resume, chapter progression and mobile behavior. |
| Security | 09D patch only, not an audited live environment. | Audit overlapping storage/RLS policies and grants, Edge Function auth/role cache, account linking and negative tests. |

## Go / no-go

Do not represent the above open items as finished. Resolve launch-critical failures (auth, privacy, preservation, BRL cutover, unauthorized writes, inaccessible core paths) before publishing. Explicitly approve any intentionally deferred noncritical functionality, disable misleading controls, and document the later owner and next action.

## Latest Checkpoint
Discord sign-in and TBB Media Player implemented. Remaining: audiobook playback testing, BRL cutoff verification, desktop/mobile/PWA testing, production backup and deployment review. Deferred: activity redesigns, Bingo, Discord bot integrations, remote notifications and Book Chain URL.
