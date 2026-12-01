# HoverPad — Pre-Launch Checklist & Future Roadmap

## Phase 1: Must-Do Before Public Launch (Security & Polish)

- [ ] **Lock Down Legacy `anon` RLS Policies in Supabase (High Priority)**
  - Migration ready in `supabase/migrations/20261202_lockdown_rls_and_delete_account.sql` — run once in Supabase SQL Editor to drop legacy `anon_*_all` policies and enable `delete_own_account()`.
- [ ] **Finish SignPath Foundation Code Signing**
  - Submit `https://github.com/JustNathan25/HoverPad` at https://signpath.org/projects/submit/ and add `SIGNPATH_API_TOKEN`, `SIGNPATH_ORGANIZATION_ID`, `SIGNPATH_PROJECT_SLUG`, and `SIGNPATH_SIGNING_POLICY_SLUG` to GitHub Actions secrets once approved.
- [ ] **Update `v2.8.1` GitHub Release Binaries**
  - Replace the `.exe` files on GitHub Release `v2.8.1` with the freshly built `dist/HoverPad-Setup.exe` and `dist/HoverPad-Portable-2.8.1.exe` (with unified floating-notepad logo, `New Update` pill, and Sign Up UI fixes).
- [ ] **Verify Supabase Redirect URLs & OAuth End-to-End**
  - Confirm `https://hoverpad.vercel.app/**`, `https://justnathan25.github.io/HoverPad/**`, and `hoverpad://auth/callback` are whitelisted in Supabase URL Configuration, and test fresh sign-up with Email, GitHub, and Discord on a clean Windows install.
- [ ] **Test Full OTA Update Cycle (`v2.8.1` → `v2.8.2`)**
  - Bump `version.json` to `2.8.2` to verify installed users silently download the update, see the green `New Update` pill, and cleanly restart into the new build.

---

## Phase 2: High-Impact Convenience Upgrades (v2.9 – v3.0)

- [x] **True Global Quick-Summon Hotkey (`Ctrl+Shift+H` / `Alt+Shift+Space`)**
  - Summons/focuses or hides HoverPad from anywhere on Windows.
- [ ] **Clipboard History Ring (Auto-Capture Recent Copies)**
  - Optional toggle to remember the last 10–20 copied items locally so users can paste older snippets with `Alt+1..9`.
- [x] **Floating Note Opacity Controls**
  - Built-in transparency slider (`45%–100%`) in floating pinned notes (`src/note-pad.html`).
- [x] **Password Reset ("Forgot Password?") & Account Deletion**
  - Added `resetPasswordForEmail` + `PASSWORD_RECOVERY` modal on Sign In and self-serve "Delete Account" in Settings → Account.
- [x] **Interactive Checklists (`- [ ]` / `- [x]`)**
  - Clickable checkboxes directly inside Quick Snippets view that auto-sync back to the note and Supabase.
- [ ] **Full Binary Auto-Updates (`electron-updater`)**
  - Pair OTA JS/CSS updates with `electron-updater` against GitHub Releases for seamless Electron runtime upgrades.

---

## Phase 3: Growth & Ecosystem (Post-Launch)

- [ ] **Multi-Platform Builds:** macOS (`.dmg`) and Linux (`.AppImage` / `.deb`) via GitHub Actions.
- [ ] **WinGet Package Submission:** Publish HoverPad to Microsoft's `winget` catalog so `winget install hoverpad` works natively on Windows 10/11.
- [ ] **Workspace Role Permissions & Shareable Read-Only Links:** Viewer vs Editor roles and read-only snippet links.
- [ ] **Import / Export:** 1-click export of workspaces as Markdown `.zip` or JSON backups.
