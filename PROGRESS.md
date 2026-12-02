# GBA Extension Station — Progress Log

Verified phase results and agent handoffs. Phase definitions and acceptance criteria live in `ROADMAP.md`; technical decisions live in `ARCHITECTURE.md`.

Rules:

- Record only behavior that was actually verified. Untested or partially tested behavior goes under open issues.
- Add one entry per phase, newest last. Do not rewrite earlier entries; append corrections as dated notes.
- A phase is complete only when its `ROADMAP.md` acceptance criteria and the cumulative smoke checklist pass.

## Current status

- **Last verified phase:** Phase 1 — Extension shell and single dashboard (verified with open issues; see Entries)
- **Next phase:** Phase 2 — Emulator candidate selection and boot spike (awaiting approval of its plan)
- **Blocking issues:** none

---

## Entry template

Copy this block for each completed phase.

```markdown
## Phase N — <name>

- **Date:** YYYY-MM-DD
- **Status:** Verified | Verified with open issues | Blocked
- **Commit:** <hash> — <message>
- **Chrome version / OS:** <version> / <OS>

### Verified behavior
- <observable behavior that was demonstrated>

### Manual test evidence
| Scenario | Result | Notes |
|---|---|---|
| <ROADMAP acceptance criterion or smoke check> | Pass / Fail | <observations, measurements> |

### Automated test evidence
- Command: `node --test <path>`
- Result: <passed / total>, <notable coverage>
- CI run: <link, or n/a before CI exists>

### Measurements (phases with meaningful performance characteristics only)
- Environment: <Chrome version, OS, CPU, display refresh rate>
- Method and results: <protocol per ARCHITECTURE.md §14; median of N runs>

### Decisions and deviations
- <approved decisions made during the phase; any deviation from the approved plan and its approval>
- <ARCHITECTURE.md sections updated, if any>

### Open issues
- <unresolved problem, unverified assumption, or accepted limitation>

### Handoff to Phase N+1
- **May assume verified:** <capabilities>
- **Must not assume:** <unverified or limited capabilities>
- **Smoke checklist items added:** <ROADMAP §5 rows>
```

---

## Entries

## Baseline — Repository setup (pre-Phase 1)

Not a roadmap phase. It satisfies the Phase 1 prerequisite in `ROADMAP.md`; Phase 1 itself has not started.

- **Date:** 2026-12-01
- **Status:** Verified
- **Commit:** `93de54d56e6747ac708ad2df370602b5b6fbdd14` — docs: establish project baseline
- **Environment:** Windows 10.0.26200, Git 2.52.0, Node.js 24.12.0 (no application code, so no Chrome verification)

### Verified behavior
- Git repository initialized on `main`. Commit email set to the GitHub noreply address in the repository-local config only; global Git config unchanged.
- Baseline commit contains exactly nine files: `.cursor/rules/gba.mdc`, `.gitattributes`, `.gitignore`, `ARCHITECTURE.md`, `LICENSE` (MIT), `PROGRESS.md`, `PROJECT.md`, `README.md`, `ROADMAP.md`.
- Pre-commit review: staged list matched expectations; no binaries; a search for personal emails, local paths, keys, and tokens found only policy wording.
- `.gitignore` verified with `git check-ignore`: ROMs, saves, BIOS dumps, `.pem` keys, `.env`, and local Cursor state are ignored; `vendor/**/*.wasm`, source files, and `.cursor/rules/` are not.
- Remote `origin` = `https://github.com/aaronm1724/gba-extension.git` (empty before the first push; no existing remote). After `git push -u origin main`, `git ls-remote origin` reports `refs/heads/main` at the baseline commit.

### Decisions and deviations
- Documentation updated before the baseline commit (approved): outdated roadmap and source-of-truth references fixed; engineering-quality principles (`PROJECT.md`), test-dependency exception process, CI, static checks, and measurement protocol (`ARCHITECTURE.md` §14); per-phase test and verification additions (`ROADMAP.md`); phase terminology, verification expectations, and comment standards (`gba.mdc`).
- Project license: MIT. Repository: public.

### Open issues
- **Accepted risk: project lives in OneDrive.** Sync can conflict with `.git` internals, and an unpacked extension's ID (and therefore all its IndexedDB data) is derived from its folder path. Keep test ROMs outside OneDrive and outside the repository; mark the project folder "Always keep on this device"; never move or rename the folder after Phase 1 without first exporting any saves.
- GitHub CLI is not installed; Git Credential Manager handles HTTPS authentication. Not needed for current work.

### Handoff to Phase 1
- **May assume verified:** Git on `main` tracking `origin/main`; ignore rules for ROMs, saves, BIOS files, keys, and generated artifacts; the five foundational documents are mutually consistent.
- **Must not assume:** any extension code, `package.json`, tests, or CI exist; none do. CI and static checks are Phase 1 scope and need approval in its plan.
- **Smoke checklist items added:** none.

## Phase 1 — Extension shell and single dashboard

- **Date:** 2026-12-01
- **Status:** Verified with open issues
- **Commit:** `342367116ccb5b35199512e83a95d00d0d75fa6a` — feat: implement MV3 extension shell and single-dashboard lifecycle (the hash and CI result were added in the follow-up commit "docs: record Phase 1 verification and CI results")
- **Chrome version / OS:** Chrome 158.0.8127.88 (read from the Windows registry by Cursor; the developer did not report `chrome://version`) / Windows 10.0.26200; Node.js 24.12.0

### Verified behavior
- An unpacked Manifest V3 extension with no declared permissions, the exact `ARCHITECTURE.md` §11 CSP, no `default_popup`, and `minimum_chrome_version` 116.
- The toolbar icon opens a full-tab dashboard and focuses the existing one on later clicks.
- A second dashboard page is an inert duplicate with a "Switch to the active dashboard" action, and is promoted automatically when the active dashboard closes.
- Routing keeps working after the idle service worker goes inactive and is woken by an icon click.
- Implementation summary (details in `ARCHITECTURE.md` §2):
  - **Safety guarantee:** a page-lifetime Web Lock in the dashboard (`dashboard/active-dashboard.js`).
  - **UX routing:** `chrome.runtime.getContexts()` plus a locate message answered only by the lock holder, with serialized clicks and a bounded wait for a new tab to load (`background/open-or-focus.js`).

### Manual test evidence
Results as reported by the developer in Chrome on Windows. Individual sub-scenarios the developer did not explicitly report are listed under Open issues, not here.

| Scenario | Result | Notes |
|---|---|---|
| Unpacked extension loads in `chrome://extensions` | Pass | |
| Icon opens the full-tab dashboard showing "Dashboard ready" | Pass | |
| Clicking the icon again focuses the existing dashboard without a new tab | Pass | |
| From another Chrome tab, clicking the icon returns to the existing dashboard | Pass | |
| Duplicate-dashboard handling, switch-to-active navigation, and automatic promotion | Pass | Reported as working as expected, as a group |
| Service worker goes inactive when idle and is reactivated by an icon click | Pass | Natural idle; a forced stop was not reported |
| No errors in the service worker or dashboard | Pass | "No observed errors" |

### Automated test evidence
- **Command:** `npm test` (runs `node --test "tests/*.test.js"`).
- **Result:** 75 of 75 passed (Node.js 24.12.0, Windows), on the closeout run before commit.
- **Coverage:**
  - `manifest.test.js`: all manifest invariants, plus 15 deliberately broken manifests each rejected.
  - `static-checks.test.js`: each prohibited-pattern rule detected in a fixture, and not flagged in comments or harmless code.
  - `source-safety.test.js`: all 7 first-party source files clean.
  - `open-or-focus.test.js`: create versus focus, ten queued clicks creating one tab, the fallback when no dashboard answers, malformed replies, the load-wait timeout and early exit, and recovery after a failed click.
  - `active-dashboard.test.js`: lock-based role, locate responses, duplicate inertness, promotion, and the switch action.
- **Deliberate violations in real files:** adding a `tabs` permission to `manifest.json` and an `innerHTML` assignment to `dashboard/main.js` failed the suite (exit code 1, both violations named). Both files were restored and confirmed identical by hash.
- **Race guard:** with the load wait disabled, ten simulated rapid clicks created two tabs, so the rapid-click test does exercise the race.
- **CI run:** [GitHub Actions run 46832411599](https://github.com/aaronm1724/gba-extension/actions/runs/46832411599) on push of `3423671`: success. Job `test` on `ubuntu-latest`: checkout, setup-node (Node 24.12.0), and `npm test` all succeeded. Per-test counts appear only in the run log, which was not read through the unauthenticated API.

### Decisions and deviations
- Approved in the plan:
  - Automatic promotion of duplicates.
  - A dependency-free `package.json` (`"type": "module"`).
  - A GitHub Actions workflow: `actions/checkout` v7.0.1 and `actions/setup-node` v7.2.0, pinned to commit SHAs; Node 24.12.0; `contents: read`; no secrets.
  - Placeholder icons generated once by a script that was not committed.
  - A two-commit closeout.
- Minor refinements within the plan's scope:
  - Manifest rules live in `tests/support/manifest-checks.js` so each rule can be tested against broken manifests.
  - The switch action is `switchToActiveDashboard` in `shared/dashboard-protocol.js` so it can be unit-tested.
- The static scanner is deliberately lightweight (regular expressions with comment blanking). It is a guard against common mistakes, not comprehensive security analysis.
- `ARCHITECTURE.md` updated:
  - §2: tab detection marked Decided, with the confirmed behavior and a "To validate" list.
  - §11: the `tabs` permission is confirmed unnecessary.
  - §13: item 18 resolved.

### Open issues
- Acceptance-criterion scenarios not explicitly reported in Chrome (they remain "To validate" in `ARCHITECTURE.md` §2):
  - Ten rapid icon clicks producing exactly one tab (automated with a simulated API only).
  - Focusing a dashboard in another window, including a minimized one.
  - A duplicate opened by typed URL, as distinct from tab duplication.
  - `Ctrl+Shift+T` restore.
  - Session restore after a full Chrome restart.
  - Behavior after an extension reload.
  - A forced service-worker stop.
  - The permissions shown on the extension's Details page.
- Known limitations, not tested:
  - A service-worker restart in the middle of a click burst, or a Memory Saver discard of the active dashboard, may produce an extra tab. That tab is always inert because of the Web Lock.
- `'wasm-unsafe-eval'` is declared but unexercised until an emulator build is vendored (Phase 2).

### Handoff to Phase 2
- **May assume verified:**
  - The extension loads unpacked with no permissions under the §11 CSP.
  - `dashboard.html` is the single dashboard page, and `dashboard/active-dashboard.js` (`claimDashboardRole`, `getRole()`) reports whether the page is the active dashboard.
  - `npm test` and CI run all `tests/*.test.js` files, including the manifest and source-safety checks, which a Phase 2 spike page or vendored code must also satisfy. `vendor/` and `spikes/` are excluded from the source scan.
- **Must not assume:** the unreported scenarios listed under Open issues; that the CSP accepts any particular WebAssembly glue code; any storage, library, or emulator code (none exists).
- **Smoke checklist items added:** the existing P1 rows in `ROADMAP.md` §5 apply unchanged.
