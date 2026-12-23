# TBB 2027 · Phase 03B — Doll Headquarters & The Enchanted Book Vault
December 22, 2026

This is a cumulative Phase 03 update: it includes the original Vault layout and audio features, plus the additions below. If you already installed Phase 03, overwrite its included files with these newer versions. Phase 01 and Phase 02 must already be installed.

## Installation

1. Back up your website and Supabase project. Extract this ZIP and copy the included root HTML, CSS, and JS files into the matching existing folders. Do not replace entire folders. Keep existing assets, auth.js, config.js, homepage-content.js, workspaces.css and other site files.
2. In your existing Supabase SQL Editor, run the included SQL migrations in order:
   - sql/phase3-audiobooks.sql (only if you have NOT already run Phase 03).
   - sql/phase3b-book-details-tags.sql (required for the new Book Entry and Tag Studio).
   Open them in a text editor to copy/paste the whole contents. The second migration uses the first migration's approval and book-access helpers. Both add data structures rather than rewrite your existing book records.
3. Publish the files as usual and hard-refresh. No repository writes or live SQL execution were made by ChatGPT.

The nav file in this bundle uses the EXACT logo-restored, centered 18px-gap code Jaiyah supplied, changing only the admin account item label from Admin HQ to Doll Headquarters. It keeps the same admin.html route and auth checks. The main HQ title, window title, sidebar name and shortcuts heading are also updated.

## Doll Headquarters → Book Vault

Library Management
Book Entry Studio  ★ NEW
Cover Closet (with Add New Book and Edit synopsis & tags)
Audiobook Studio (with Add New Book and Edit synopsis & tags)
Tag Studio  ★ NEW
CSV Import Studio

### Add a book, no CSV required

1. Open Cover Closet or Audiobook Studio and select **+ Add New Book**. Both open the same Book Entry Studio. The editor is also available directly in the sidebar.
2. Enter title, author, collection, primary genre, optional eBook link; for a series enter the existing or new series name and optional reading order. Blank eBook link is allowed, so titles can be audio-only.
3. Enter an original or authorized synopsis (up to 5,000 characters). Optionally select up to 30 created tags. Select **Create book**. A matching title/author already present in your catalog is detected before inserting; select the existing title instead.
4. Select **Open Cover Closet** or **Open Audiobook Studio** from the saved title, and the newly created record opens in the original editing workflow. Add a cover or upload authorized audio.
5. To add synopsis/tags to an existing title, select it in either studio and use **Edit synopsis & tags**, or Find existing book in Book Entry Studio. The existing core title data, cover, eBook URL and reading records are not overwritten. The editor intentionally does not alter existing title/author/collection fields during synopsis/tag edits.

The existing core book insert follows your Phase 03 CSV catalog's field mapping (including the existing series normalized_name index). If creation succeeds but saving the synopsis/tags fails, the newly created record stays selected. Use the Save synopsis & tags button to retry, instead of creating another title.

### Tag Studio

Create/edit a catalog-wide reusable tag by setting:
- Name and optional emoji.
- Solid tag color, or a two-color gradient.
- Independent text color.
- Optional verified-adults-only visibility.
- Live styled preview with contrast guidance.

Archive a tag to hide it from member views without deleting its book assignments. Restore it to show the same assignments again. The primary genre and original filter options are unchanged; custom catalog tags are a separate filter. The personal My Bookshelf tag feature is unchanged and remains personal.

### Member Book Vault

Book cards show up to two custom tags plus an overflow count, keeping covers large and cards compact. Choose Details to open an accessible book synopsis dialog with all assigned visible custom tags and format actions. The details dialog does not add scrolling to the catalog. New Custom tag selector appears when published tags are available; combine it with genre, format, collection, series or title search.

## Access and audio notes

The separate metadata and tag tables have grants and policies intended to restrict writes to approved admins. For member reads, they reuse the original Phase 03 book-access checks; tags marked adults-only remain unavailable to junior/unverified members. Admin-created tag colors are validated hex values and names/emoji/synopses are rendered as text. No arbitrary CSS or HTML is accepted.

The Phase 03 audiobook bucket remains private. Supabase storage project limits still apply, including the Free-project 50 MB max file size. TUS larger uploads retry while the page stays open; browser codec support varies. Only upload or distribute files you have permission to share. Current external eBook links retain their original access mechanisms; these migrations do not retrofit them.

## Live QA

- [ ] Doll Headquarters title/sidebar/account menu label and original top-left logo.
- [ ] Cover Closet → Add New Book → create test title → Cover Closet selected title → cover URL/upload.
- [ ] Audiobook Studio → Add New Book → create audio-only title → attach a compatible authorized audiobook.
- [ ] Add a new series and its first/second book; grouped Vault shows reading order.
- [ ] Duplicate title/author is rejected without deleting or replacing existing records.
- [ ] Edit synopsis and tags on an existing title, test save/reload; cover and eBook unchanged.
- [ ] Create solid and gradient tags with emoji and text colors; rename/edit and verify Vault updates; test archive and restore.
- [ ] Assign multiple tags, check compact book card and Details dialog, filter by tag.
- [ ] Non-admin cannot invoke the save-details RPC, create/update tags, or insert books through HQ. Signed-out/pending members cannot load member-only metadata. Verify actual project RLS using test accounts. Approved adult and junior test accounts should receive only intended book/tag/audio data.
- [ ] Desktop/mobile navigation and modal controls; previous Phase 02/03 features remain operational.
- [ ] Test small/large audio uploads and player, seek, chapters, resume. Check actual Supabase storage limits and permissions.

Local tests passed: original catalog model fixtures, tag labels/color validation/gradients/contrast, JavaScript syntax, no duplicate HTML IDs, old admin IDs retained, new panel wiring, and exact navigation source comparison except renamed account link. No live Supabase migration, database writes, uploads, playback or rendered browser tests were performed here. The supplied SQL must be reviewed and tested on your project before release.
