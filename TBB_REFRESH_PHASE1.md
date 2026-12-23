# TBB 2027 refresh — phase 1 (development)

Prepared against the repository's `main` commit `136cda86e9e7c380c92c82713948e3562781c951`.

## Applying this update safely
This is an overlay of changed/new files, not a complete copy of the website. Create a development branch from the matching repository revision, then extract the ZIP contents into the repository root, preserving the folder structure. Keep all existing assets, images, scripts, styles, CNAME and other unchanged files. Review the Git diff before committing. Do not copy the overlay directly onto the production branch.

## Verification completed
- Parsed all 40 updated HTML pages and checked each inline script's JavaScript syntax.
- Checked the two new JavaScript modules and ran the isolated identity-link and role-routing tests in `tests/auth-unit.mjs` with simulated Supabase responses.
- Full rendering, deployed-page behavior and live OAuth testing remain outstanding; no actual accounts or Supabase records were changed.

## Changes
- Shared top navigation component and responsive menus on all content/authentication pages, with the root URL retaining its existing redirect.
- Original headers remain as fail-safe markup; the shared header hides superseded navigation only after it mounts. Feature-specific controls (including admin workspaces, challenge actions and Reading League links) are preserved for their own redesign phases.
- One sign-in page with server-verified approved member/admin routing. Existing email registration, pending approvals, password recovery and age selection are retained.
- A Discord connection control in the Vanity for existing approved members. It invokes Supabase identity linking for the authenticated user, not a new OAuth registration.

## Before enabling Discord in production
1. Back up existing data and configure Discord OAuth on the correct Supabase project. Store the Discord OAuth credentials in Supabase, never in these frontend files.
2. Enable manual identity linking and allow the exact HTTPS return URL for `member.html` (and a separate authorized staging return URL if testing there).
3. Verify a disposable approved existing member retains the same Supabase user ID, membership, roles, profile and reading records after linking. Test denied consent, already-linked identity, a Discord account linked to a different TBB account, and password recovery.
4. Do not enable broad Discord sign-in / sign-up until Discord onboarding, approval, age-group selection and duplicate-account handling are validated.
5. Keep the existing email sign-up and login flow during January. End-of-January signup retirement is a proposed release decision, not an automatic date-trigger in this code. Maintain account recovery and an admin fallback until all migration acceptance criteria pass.

## Release acceptance checks
- Desktop and mobile header consistency, keyboard menu access, links, dropdown behavior and role-dependent account items.
- Logged-out, pending, approved member, admin, staff and Golden Shelf access; verify authorization at the underlying pages/database, not from navigation visibility.
- Report and preserve the current unread notification counts and member/admin functionality.
- Confirm the live deployment is still on the existing production branch until review and release are approved.
