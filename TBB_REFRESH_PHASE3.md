# TBB 2027 — Phase 03 · The Enchanted Book Vault
December 22, 2026

## Install

Back up your current project first. This update builds on Phase 01 and Phase 02, including the compact Admin HQ. Extract the ZIP and copy these files into your existing website folder (preserve the folder structure; do NOT replace entire folders).

Replace at website root: library.html, admin.html
Replace in js/: workspaces.js
Add in js/: book-vault.js, vault-model.js, vault-player.js, audiobook-studio.js
Add in css/: book-vault.css, audiobook-studio.css

Keep all your existing files that are not in the package, including the Phase 02 homepage-content.js, workspaces.css, auth.js, config.js, site-navigation.js, and site-navigation.css. The centered shared navbar and restored top-left TBB logo are not replaced. The personal My Bookshelf page is unchanged in this phase.

## Supabase (essential for audio, not required for the eBook redesign)

1. Open the EXISTING TBB Supabase project, SQL Editor, and a new query. Review/paste/run **sql/phase3-audiobooks.sql**. Use the text editor to open the .sql file; it is plain text.
2. Verify Table Editor has public.tbb_vault_audio_tracks (initially empty), and Storage shows tbb-vault-audiobooks marked PRIVATE. This migration discovers your existing book ID's SQL type, adds an independent chapter table and audio-only bucket, and makes no changes to the existing book, series, membership, reading, or ebook-link records.
3. In Supabase Storage settings, check your project's global file size limit. The current Free-plan limit is 50 MB per file; paid projects can set a higher global limit. The new bucket inherits that global setting. The website accepts up to 500 MiB per chapter/file, but Supabase's actual smaller limit takes precedence. Split longer audio into separate chapter files where necessary. Larger transfers use TUS with retry/progress while the page stays open.
   Read: https://supabase.com/docs/guides/storage/uploads/file-limits
   Read: https://supabase.com/docs/guides/storage/uploads/resumable-uploads
4. Upload/publish the website files using your normal workflow. Hard-refresh and log in as an approved admin. The existing eBooks continue to work if the migration has not yet been applied; the format filters explain audio availability.
5. Go to Admin HQ > Book Vault > Audiobook Studio. Search a book title/author; select the correct existing record. Choose a test MP3 or other compatible audio that you own or are authorized to share, then upload. Multiple files are appended in natural filename order (e.g. 01, 02, 10). Rename or adjust chapter numbers after upload. Existing chapter order numbers must be unique.
6. For a NEW audio-only title, use the existing CSV Import Studio to add the title/author/genre and leave the Download Link cell blank (the header must still be present). Then select that title in Audiobook Studio. The Book Vault will display Audiobook without an eBook badge. Do not make a duplicate catalog record for an audiobook edition of a title that already exists.

## Book Vault

- Larger 2:3 covers, compact filter toolbar, responsive 5/4/3/2-column catalog.
- Series are grouped into one card, with matching title counts. Open a series for the existing book_number reading order; Back returns to the previous collections page. All Titles switches to individual titles.
- Original genre filters and four collections stay available; cozy, romantasy and classics also respond to the homepage links.
- Search title, author OR series; filter by eBook, audiobook or both, then sort.
- A single title can show both an Open eBook action (the current HTTPS download link) and a Listen action. If a title has neither, it remains as a catalog-only record.
- Player shows chapter selection, native audio controls, ±15 seconds, speed control, previous/next chapter, automatic next chapter and local-device chapter/time memory. It uses short-lived signed URLs (renewed as needed), not permanent public audio files. This is not a DRM system. Supported audio codecs depend on the browser; MP3 is the most broadly compatible.
- Audio playback is within the Book Vault; the player does not keep playing when navigating to a separate page. Progress is stored in that browser for the current TBB account, not synchronized across devices.
- Approved admins retain admin access. Adult-tagged or 18+ collection books are not rendered for junior or unverified members; 18+ filters remain available to verified adults/admins. The new audio policies also enforce membership, visible book records and verified adult access server-side. These policies do not retrofit security onto existing external eBook links or change existing tbb_books policies.

## Audiobook Studio

Uploads attach chapters to the existing book ID, preserving the original ebook URL and cover. Files are published upon successful attachment; use only audio you have authorization to distribute. Upload one complete audiobook or ordered separate chapters. Removing a chapter does not remove its book or eBook. If an upload fails after some files succeeded, completed chapters stay published. Check existing chapters before retrying unfinished ones. Keep the upload page open; large transfers retry transient errors but reopening the browser does not resume an interrupted upload. If file cleanup fails, the UI reports the path for an admin to review in Supabase Storage.

## Live QA — complete before rolling out to members

- [ ] Navbar retains your original logo, centered menu and account navigation on both changed pages.
- [ ] Logged-out/pending members cannot browse the Vault or obtain audio signed URLs.
- [ ] Approved non-admin can browse books but cannot access HQ, insert/update/delete chapter metadata, upload, overwrite or remove audio.
- [ ] Junior/unverified approved account cannot see or sign for adult audio; verified adult can. Verify these conditions directly through test accounts against the actual project policies.
- [ ] Existing eBook links and covers open unchanged.
- [ ] All genre filters, the four original collections, search, sort, grouped series and All Titles work; order matches book numbers.
- [ ] Desktop and phone: covers do not clip, mobile results paginate (12 tiles), no horizontal scrolling, player controls fit and do not obscure essential content.
- [ ] In HQ, search a title with an eBook and upload a small authorized MP3. Confirm both badges show on ONE title; open and play both formats.
- [ ] Upload a larger authorized audio file within the project limit to test TUS progress/retry.
- [ ] Upload multiple chapters, edit labels/order, and verify automatic advance, seek, playback speed and resume after refresh.
- [ ] Delete a test chapter; confirm neither title nor eBook was removed; verify storage file cleanup.
- [ ] Ensure previous Phase 02 functions (HP editor, Cover Closet, CSV import, moderation, etc.) still open.

## Verification performed locally

Fixture-based tests passed for series grouping, reading order, genre/filter matching (including 18+), search, collection, formats and safe HTTPS ebook URLs. JavaScript syntax checks, duplicate HTML ID checks, Phase 02 admin ID preservation and new module/menu target wiring passed. No live migration, upload, playback, SQL execution or authenticated visual browser tests were performed in the local environment. Test the real Supabase project's policies and file types before release. The migration is additive and rerunnable for its own new objects; review first and use a project backup.
