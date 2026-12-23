# TBB 2027 — Phase 02: The Vanity & Admin HQ
December 22, 2026

## Copy/paste installation

1. Back up your current website folder (including the Phase 01 changes).
2. Extract this ZIP. Copy the included HTML files into the WEBSITE ROOT:
   `admin.html`, `member.html`, `home.html`.
3. Copy `css/workspaces.css` into your existing `css` folder, and
   `js/workspaces.js` and `js/homepage-content.js` into your existing `js` folder.
   Do not replace the entire css or js folder.
4. Your centered shared navigation file is intentionally NOT included. Keep your
   existing `js/site-navigation.js` / `css/site-navigation.css` from Phase 01.
   Keep the existing Supabase config, auth script, assets and every other page.
5. Optional: to enable editable homepage text, open your existing Supabase project,
   go to SQL Editor, paste the contents of `sql/phase2-homepage-content.sql`, review
   and run once. This creates one new singleton table, grants read access to the four
   homepage text fields, and permits edits only for approved admins. It does not modify
   existing reading, member, role, catalog, or social data. If you skip this step,
   your original homepage remains unchanged and the Homepage Studio explains how to enable it.
6. Commit/upload the copied website files using your normal workflow. No GitHub
   changes were pushed by ChatGPT. Hard-refresh the changed pages after deploying.

## What changed

Vanity: compact Overview, Profile & Library Card, Shared Pages (diary, quote, writing),
Settings (Discord account, friendship, privacy), and Baddie Post tabs. The Library Card's
existing editing form opens on request; the existing Baddie Era accents are confined to the
card, the overview profile tile, and the era picker. The Golden Shelf tile retains its
existing permission check. Reading League tools are grouped in one expandable tile; the
underlying season data and pages are untouched. Social links still go to their original
pages until the later social refresh. Existing notification counters are moved to visible
overview shortcuts.

HQ: one active section, with collapsible grouped navigation and access to existing external
studios. New group/submenu entries preserve original destinations. Loads catalog, staff,
moderation and communication collections only when their section is opened. Forms remain
in the DOM; create/edit activity, announcement, private mail, and emoji forms open on
demand. Existing edit buttons reopen the correct form. Control Room and moderation refresh
controls, report pagination, emoji refresh, and a missing status helper are wired.
Challenge cards are listed read-only in HQ and link to the existing builder; choose the
specific challenge inside the builder. The Homepage Studio updates only four text fields:
welcome description, month, monthly title, and theme description. Theme artwork, hero
images and other homepage content still require normal code/asset updates.

## Manual QA checklist (do this on your deployed test copy first)

- [ ] Signed-out visitor sees the same navbar and cannot enter Vanity or HQ.
- [ ] Approved normal member can open Vanity, but cannot open HQ or update homepage text.
- [ ] Approved admin signs in through the normal sign-in and reaches HQ.
- [ ] HQ begins in Control Room; each sidebar group reveals its submenu, and links open one section.
- [ ] Desktop collapse/expand, mobile menu, browser Back/Forward, direct #coverCloset and #profilePrivacy links.
- [ ] Membership applications, Role Desk, staff links, catalog counts, Cover Closet search/upload,
      CSV preview, Activities save/edit, challenge builder, moderation report refresh and paging,
      announcement editor, private mail, Emoji Vault, and HQ shortcuts operate as before.
- [ ] Vanity: verify profile card, profile picture crop/upload, Baddie Era, friendship/privacy save,
      Discord linking, announcements and shared pages. Confirm unread mail and friend counts.
- [ ] Golden Shelf is hidden for ineligible members and visible for eligible members.
- [ ] BRL tile opens all three original season tools; none of its history is removed.
- [ ] If SQL was run, update a test homepage field, refresh Home as signed out, and verify update.
      Restore your intended text afterward; clear a field to restore its original HTML fallback.
      Verify a normal member and an anonymous user cannot edit the row through Supabase.
- [ ] Test desktop plus an iPhone-sized browser and check devtools console for errors.

Local verification: edited inline scripts and new modules passed Node syntax checks; original
HTML IDs were preserved and the workspace panel IDs were verified. No live Supabase writes,
authenticated browser session, or visual mobile/desktop rendering test was performed here.
The supplied source must be checked with the production project's actual policies and records.
Maintenance mode is deferred until real access enforcement can be designed and tested;
this phase does not turn off the site or archive BRL yet.
