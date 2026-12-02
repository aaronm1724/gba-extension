# GBA Extension Station — Implementation Roadmap

This document records the approved MVP phase sequence, dependencies, deliverables, decision gates, and acceptance criteria. It does not restate technical design or product scope:

- `ARCHITECTURE.md` — technical decisions and constraints (binding "Decided" items; unproven "To validate" items).
- `PROJECT.md` — product vision, MVP scope, stretch features, non-goals, and MVP success criteria.
- `PROGRESS.md` — verified phase results, test evidence, commit references, open issues, and handoffs.
- `.cursor/rules/gba.mdc` — persistent engineering workflow and constraints.

If this roadmap conflicts with `ARCHITECTURE.md` or `PROJECT.md`, those documents win; stop and raise the conflict. Phase order, scope, or gates change only with explicit developer approval.

---

## 1. How to use this roadmap

Each phase is planned, implemented, and verified by a fresh Cursor agent:

1. Read `.cursor/rules/gba.mdc`, `ARCHITECTURE.md`, `PROJECT.md`, this roadmap, and the latest `PROGRESS.md` entry.
2. Inspect the current repository state relevant to the assigned phase.
3. Propose a phase plan in Plan Mode: architectural decisions, tradeoffs, files to change, and the manual and automated test procedure.
4. Obtain explicit approval, then implement only that phase.
5. Verify against the phase's acceptance criteria and the cumulative smoke checklist (§5).
6. Record results in `PROGRESS.md`, commit the verified phase, and stop.

Applies to every phase (not repeated per phase):

- Pure logic introduced by the phase gets `node:test` / `node:assert` tests.
- The phase plan names its automated tests and the failure scenarios they cover. Phases with meaningful performance characteristics also name their measurements, which follow the protocol in `ARCHITECTURE.md` §14; other phases focus on correctness, reliability, and regression tests.
- Once CI exists (Phase 1), it passes before the phase closes.
- "To validate" items the phase resolves are proposed as `ARCHITECTURE.md` updates and applied only with approval.
- The cumulative smoke checklist passes before the phase closes; regressions are fixed within the phase.
- A phase never builds scaffolding for a later phase or for stretch features.
- Untested assumptions are reported as open issues, never as verified behavior.

Phase plans may refine the files and approaches listed below. Listed files are expectations, not mandates.

---

## 2. Phase summary

| # | Phase | Demonstrable outcome | Depends on | Gate |
|---|---|---|---|---|
| **A. Foundation and feasibility** |||||
| 1 | Extension shell and single dashboard | Icon opens or focuses exactly one dashboard; duplicates are inert | — | Repository baseline verified |
| 2 | Emulator candidate selection and boot spike | A vendored mGBA build boots a ROM under MV3 CSP and shows real whole-system speed-up | 1 | **G1** |
| 3 | Emulator capability validation | Every mandatory core criterion measured and recorded; adapter API outlined | 2, G1 | **G2** |
| **B. Core experience** |||||
| 4 | Library: linking, permissions, scan, cache | Persistent, recursively scanned deck that survives reload and restart | 1, G2 | |
| 5 | Play from library | Launch from deck, crisp scaling and audio, pause on hide, quit and switch with teardown | 3, 4 | |
| 6 | Keyboard controls | Default and rebindable keys with conflict rules; no stuck keys | 5 | `storage` permission |
| 7 | Fast Forward | Hold and toggle at 2×/3×/4×, measured, reliably reset, with indicator | 6 | |
| **C. Progress safety** |||||
| 8 | ROM identity and library resilience | Lazy SHA-256 identity; renames and moves reattach; identical copies share identity | 4, 5 | |
| 9 | Battery-save persistence | In-game saves load before boot and commit automatically; per-game lock | 7, 8 | |
| 10 | Recovery copy and save integrity | Recovery rules, corrupt-save recovery flow, storage durability evaluation | 9 | `unlimitedStorage` decision |
| 11 | Save export and import | Portable `.sav` round trip with confirmation and safeguards | 10 | |
| **D. Gated feature and finish** |||||
| 12 | Cheat manager (conditional on G2) | Named per-game cheats with a clean recovery copy | 10, G2 | Cheat gate re-check |
| 13 | Dashboard UX consolidation | Consistent console-style UI with no layout jumps between states | 11 (and 12 if run) | |
| 14 | Release-readiness verification | All MVP success criteria pass with recorded evidence | 13 | Packaging approval |

```mermaid
flowchart LR
  P1[P1 Shell] --> P2[P2 Boot spike]
  P2 --> P3[P3 Capability validation]
  P1 --> P4[P4 Library]
  P3 --> P4
  P3 --> P5[P5 Play from library]
  P4 --> P5
  P5 --> P6[P6 Keyboard]
  P6 --> P7[P7 Fast Forward]
  P5 --> P8[P8 ROM identity]
  P7 --> P9[P9 Save persistence]
  P8 --> P9
  P9 --> P10[P10 Recovery and integrity]
  P10 --> P11[P11 Export and import]
  P10 --> P12[P12 Cheats - gated]
  P11 --> P13[P13 UX consolidation]
  P12 --> P13
  P13 --> P14[P14 Release readiness]
```

Phase 4 technically depends only on the shell, but it is deliberately scheduled after G2 so no library or UI work is invested before the emulator core is proven.

---

## 3. Phase details

### Phase 1 — Extension shell and single dashboard

**Objective.** A loadable Manifest V3 extension whose icon opens or focuses a single dashboard tab. Everything builds on it, and it resolves the tab-detection item in `ARCHITECTURE.md` §2.

**Dependencies.** None.

**Prerequisite.** The repository baseline (Git on `main`, `.gitignore`, `.gitattributes`, README, license, GitHub remote) is completed and recorded in `PROGRESS.md` before this phase begins; it is not part of this phase. Each verified phase ends with one commit.

**Scope.**
- `manifest.json`: MV3, action with no `default_popup`, the `ARCHITECTURE.md` §11 CSP (`script-src 'self' 'wasm-unsafe-eval'; object-src 'self';`), and no permissions unless proven necessary.
- `background.js`: stateless open-or-focus of the dashboard.
- `dashboard.html`, base stylesheet, and module entry point with a dark baseline.
- Duplicate-dashboard detection and an inert duplicate notice with a "switch to the active dashboard" action.
- Placeholder icons.
- Test scaffolding runnable with `node --test`; a dependency-free `package.json` declaring `"type": "module"` only if needed for ES module tests (requires approval).
- Lightweight static checks as `node:test` tests (`ARCHITECTURE.md` §14): manifest invariants (exact CSP, permission allowlist, no `default_popup`, host permissions, or content scripts), and a scan of first-party executable source (not documentation, comments, fixtures, or `vendor/`) for prohibited patterns such as `eval`, `new Function`, string timers, `innerHTML`, `insertAdjacentHTML`, `document.write`, and remote script or module URLs. No static-analysis framework.
- A minimal GitHub Actions workflow running `node --test` on push and pull request, with a pinned Node version, no secrets, and no deployment (requires approval).

**Excluded.** Storage, library, emulator, styling beyond a dark baseline.

**Considerations for the phase agent.**
- `chrome.runtime.getContexts()` can locate the dashboard without the `tabs` permission (requires a minimum Chrome version; set `minimum_chrome_version` accordingly). Confirm focusing an existing tab and window needs no extra permission.
- The service worker's click guard can lose races or be terminated; a Web Lock held by the active dashboard is a candidate final arbiter.
- Decide what a duplicate does when the active dashboard closes: become active automatically or offer an explicit action.

**Risks.** Rapid clicks racing the asynchronous context lookup; service-worker termination mid-burst; restored sessions and duplicated tabs bypassing the icon path.

**Acceptance criteria.**
- Ten rapid icon clicks produce exactly one dashboard tab.
- Clicking the icon with the dashboard in another window focuses that window and tab.
- A dashboard opened via typed URL, tab duplication, or session restore shows the duplicate notice and remains inert.
- Behavior holds after reloading the extension and after the service worker is terminated (`chrome://serviceworker-internals`).
- No console errors in the service worker or dashboard; manifest declares no unnecessary permissions.
- Static checks pass locally and in CI, and each check is shown to fail on a deliberately introduced violation.

**Handoff.** Record the detection mechanism, race guard, and duplicate behavior (proposed for `ARCHITECTURE.md` §2). Later phases may assume at most one active dashboard and a known way for code to determine whether it is the active dashboard.

---

### Phase 2 — Emulator candidate selection and boot spike

**Objective.** Retire the existential risks first: does a candidate mGBA WebAssembly build run locally under MV3, boot a game, and offer a genuine whole-system speed mechanism?

**Dependencies.** Phase 1 (CSP can only be tested in a real extension page).

**Scope.**
- Desk review of candidates, at minimum the mGBA build used by gbajs3 and mGBA's own WebAssembly platform source, against `ARCHITECTURE.md` §6: speed/throttle control or frame-stepping loop, battery-save access, cheat interface, teardown, thread (`SharedArrayBuffer`) requirement, license of the build and every bundled dependency, and whether a build step is required.
- Select a primary and a fallback candidate.
- Vendor the primary into a version-pinned location (expected `vendor/mgba/`) with its license and a provenance record (source, version, file hashes). Requires G1 approval of the dependency.
- A throwaway harness page under `spikes/` that boots a ROM, renders, and runs a speed probe (emulated frames per real second at 1× versus an accelerated setting). The harness code is throwaway, but the measurement method is documented so Phases 3 and 7 can reproduce it under the `ARCHITECTURE.md` §14 protocol.
- A `node:test` vendor integrity check: the SHA-256 of each vendored file matches the provenance record.
- The license review covers the build's transitive dependencies, not only its top-level license.
- Identify legally distributable homebrew or public test ROMs covering SRAM, Flash 64K, Flash 128K, and EEPROM saves, plus one with a visible on-screen timer. Record their licenses. Test ROMs live only in the ignored local folder and are never committed or packaged.

**Excluded.** Production adapter, dashboard integration, saves, polish.

**Considerations.**
- Inspect the shipped glue code for `eval`, `new Function`, and remote fetches; do not assume Emscripten output is CSP-clean.
- mGBA often throttles via audio or video sync; "speed control" may mean disabling sync and stepping frames from the adapter.
- If the only viable path is compiling mGBA with Emscripten, stop and propose a reproducible build step for approval before proceeding. A pinned container for that toolchain may be proposed then, only if it genuinely improves reproducibility.

**Risks.** Wrapper fetches remote assets by default; hidden `SharedArrayBuffer` requirement (would need cross-origin isolation headers); glue that assumes a normal web origin.

**Acceptance criteria.**
- A homebrew ROM reaches its title screen from the spike page.
- No CSP violations; CSP exceptions remain exactly `'self' 'wasm-unsafe-eval'`.
- The speed probe shows emulated frames per real second at roughly 2× the 1× baseline, with every emulated frame executed.
- License compatibility of the build and all bundled dependencies is documented.

**Gate G1 (developer approval required).** Candidate choice, vendored dependency, and any build step. If no candidate passes the CSP, boot, or speed criteria, apply §4 item 6 of this roadmap.

**Handoff.** Candidate decision, provenance, and recorded properties 11–13 (threads, threading model, package size/build step) proposed for `ARCHITECTURE.md` §6; test ROM inventory and licenses in `PROGRESS.md`.

---

### Phase 3 — Emulator capability validation

**Objective.** Measure every remaining mandatory criterion and the cheat target before any production integration.

**Dependencies.** Phase 2 and G1.

**Scope (extending the spike).**
- Audio at 1×: latency, crackle, autoplay handling.
- Input API shape (bitmask or per-button).
- Loading battery-save bytes before boot and reading them back, including whether the game's latest write is readable without an explicit sync.
- Save-write notification, or a costed design for fallback change detection (`ARCHITECTURE.md` §10).
- Sustained 2×, 3×, and 4× with dashboard responsiveness; propose the reference hardware baseline (and any lower-end check) for approval.
- Audio under acceleration and the chosen strategy (accelerated pitch, reduced subset, or mute fallback).
- Cheat API: presence, accepted formats, invalid-code reporting, live toggling versus restart, stability.
- Teardown and re-instantiation over at least ten cycles while observing memory.
- Built-in BIOS replacement booting the test ROMs.
- Frame-pacing model, including correct ~59.7 fps on 120 Hz and 144 Hz displays.
- Battery-save behavior for each save type covered by available test ROMs.
- All speed, frame-pacing, and memory measurements follow the `ARCHITECTURE.md` §14 protocol, with raw results recorded in `PROGRESS.md`. Define how memory is measured across teardown cycles.

**Excluded.** Production code. The adapter API is outlined in documentation only, limited to verified capabilities.

**Considerations.**
- If teardown leaks, an isolation fallback (for example, an extension iframe reloaded per game) changes Phase 5 and requires approval.
- If 4× on the main thread starves the UI, a worker-based core is an architectural change requiring approval.

**Risks.** Stale save bytes; audio buffer growth during acceleration; WebAssembly heap growth across reloads.

**Acceptance criteria.**
- A completed pass/fail matrix for `ARCHITECTURE.md` §6 criteria 1–10 with measurements.
- Concrete, measurable Fast Forward acceptance metrics for Phase 7 (`ARCHITECTURE.md` §8): emulated fps per speed versus baseline, in-game timer advancement over a fixed interval, responsiveness, audio recovery on release.
- A list of save types that are, and are not, verifiable with available test ROMs.

**Gate G2 (developer decision required).**
- Go/no-go on the selected core against all mandatory criteria.
- Cheat gate: cheats stay in the MVP (Phase 12 runs) or move post-MVP.
- Approval of the hardware baseline, any isolation or worker fallback, and any cross-origin isolation headers.
- For each save type no test ROM covers: the developer supplies a legally owned dump or explicitly accepts the verification gap.

**Handoff.** Verified behavior proposed for `ARCHITECTURE.md` §6–§10; adapter API outline; Fast Forward metrics; save-type coverage.

---

### Phase 4 — Library: linking, permissions, scan, cache

**Objective.** A visible, persistent library, built before gameplay so the launch path is never temporary.

**Dependencies.** Phase 1; scheduled after G2.

**Scope.**
- Thin IndexedDB module with a versioned schema (directory handle and library metadata stores) and explicit upgrade path.
- Folder linking via `showDirectoryPicker({ mode: 'read' })` in a user gesture.
- Permission lifecycle per `ARCHITECTURE.md` §3, including the "needs reconnection" state.
- Recursive, case-insensitive `.gba` scan; unreadable entries skipped and reported.
- Rescan diffing: missing ROMs marked unavailable, never deleted.
- Basic horizontal deck rendered with `textContent`.
- Scan and diff logic accepts a directory-handle-like interface so `node:test` can exercise it with synthetic trees (nesting, mixed-case extensions, unreadable entries, missing files).
- Schema creation and upgrade verified against real IndexedDB, through a development-only in-browser test page (`ARCHITECTURE.md` §14, requires approval) or manually.

**Excluded.** Hashing and identity, launching, cover art.

**Considerations.** Yield to the event loop during large scans. Decide what linking a different folder does to cached entries without losing anything saves depend on. Measure permission persistence across reload, browser restart, and extension update (`ARCHITECTURE.md` §3 validation).

**Risks.** Permission revoked mid-scan; folder deleted or renamed; symlink and shortcut behavior on Windows; rescan racing a reconnect click. Removing the unpacked extension wipes IndexedDB; test procedures must warn about this.

**Acceptance criteria.**
- ROMs in nested subfolders appear; non-`.gba` files do not.
- After reload and full browser restart, the library loads directly or via one reconnect action.
- With permission unavailable, cached titles render with a clear reconnect action.
- A deleted folder falls back to "no library linked" with the cache preserved.
- A generated folder of 2,000+ dummy files nested 10 levels deep scans without freezing the UI; scan time is recorded under the measurement protocol.
- Automated tests cover scan diffing, relative-path handling, and skipped unreadable entries.

**Handoff.** Schema version, store layout, and measured permission behavior.

---

### Phase 5 — Play from library

**Objective.** The first end-to-end vertical slice: pick a game, play it, leave it.

**Dependencies.** Phases 3 and 4.

**Scope.**
- Production emulator adapter with lifecycle capabilities only (load, start, pause, resume, teardown), built cleanly rather than promoted from spike code.
- Launch from the deck: permission request inside the click, file read, ROM size validation.
- Player view: whole-number scaling with `devicePixelRatio`, letterboxing, `image-rendering: pixelated`.
- `AudioContext` created or resumed in the launch gesture.
- Pause on hide; paused overlay with explicit resume.
- Quit and switch with full teardown; only one emulator instance; duplicate dashboards cannot launch.

**Excluded.** Input mapping, Fast Forward, identity, saves. Testers are warned that in-game progress is not kept yet.

**Considerations.** The adapter exposes only what this phase uses; later phases each add their own capability. Frame pacing follows the Phase 3 model.

**Risks.** Launch racing a rescan or a second launch; tab hidden mid-boot; ROM vanishing between scan and read; memory growth across switches.

**Acceptance criteria.**
- A test ROM boots to its title screen with crisp scaling and clean audio.
- Hiding the tab pauses emulation and audio; on return it stays paused until resumed.
- Ten launch/quit cycles show no sustained memory growth, measured with the Phase 3 method and recorded.
- Window resizing preserves whole-number scaling and aspect ratio without clipping.
- Automated tests cover session state transitions (launch, pause, resume, quit, switch), including a hide during boot and rejection of a concurrent launch.

**Handoff.** Adapter surface and session state transitions documented.

---

### Phase 6 — Keyboard controls

**Objective.** Playable, configurable input. Precedes Fast Forward because the Fast Forward key shares the key map and conflict rules.

**Dependencies.** Phase 5.

**Scope.**
- Default bindings by `KeyboardEvent.code`, including the Fast Forward action as a bindable slot (behavior arrives in Phase 7).
- Pure key-map logic: translation, conflict detection, stored-map validation.
- One reused input state handed to the adapter.
- `preventDefault()` only for mapped keys during focused play; Ctrl/Alt/Meta combinations never intercepted; auto-repeat ignored.
- All input cleared on blur and hide.
- Rebinding UI and persistence in `chrome.storage.local`.

**Excluded.** Gamepad.

**Approval.** Adds the `storage` permission (expected by `ARCHITECTURE.md` §11, still requires explicit approval).

**Risks.** Stuck keys after Alt+Tab; rebind capture swallowing browser shortcuts; corrupt stored preferences (fall back to defaults).

**Acceptance criteria.**
- All ten GBA buttons work with default and customized bindings, persisted across reload.
- Conflicting bindings, including with the Fast Forward key, are rejected or resolved.
- No stuck keys after switching tabs or windows mid-press.
- Automated tests cover translation, conflicts, stored-map validation, and the key-event filter (auto-repeat ignored, modifier combinations passed through, `preventDefault` decision, input cleared on blur and hide).

**Handoff.** Key-map format and preference schema.

---

### Phase 7 — Fast Forward

**Objective.** Mandatory emulator-level acceleration (`ARCHITECTURE.md` §8) using the mechanism validated in Phase 3.

**Dependencies.** Phase 6.

**Scope.**
- Pure Fast Forward state machine: hold, toggle, and reset to 1× (toggle off) on pause, hide, blur, quit, switch, and teardown.
- Adapter speed capability with bounded emulation work per browser frame and graceful degradation.
- Audio strategy selected in Phase 3.
- Subtle selected-multiplier indicator and, where feasible, an under-target hint.
- Speed (2× default; 2×/3×/4×) and mode preferences; maximum read from configuration, not hard-wired.
- The simplest reproducible instrumentation that yields the benchmark measurements (emulated fps per speed, browser frame-time distribution, long tasks while accelerated), reusing the actual-speed measurement the under-target hint needs. A development-only diagnostics overlay is optional.

**Excluded.** Slow motion; speeds above 4×.

**Risks.** Toggle persisting across pause; audio backlog after release; UI starvation at 4×.

**Acceptance criteria.**
- Phase 3 metrics met at 2×; 3× and 4× selectable and degrade gracefully on the approved baseline hardware, with median results per speed recorded under the measurement protocol.
- In-game timer advances at roughly the selected multiple over a fixed real-time interval.
- Dashboard controls remain responsive while accelerated.
- Audio is clean promptly after release, with no delayed backlog.
- Speed returns to 1× in every reset case.
- Automated tests cover all state transitions.

**Handoff.** Measured speeds on baseline hardware, proposed for `ARCHITECTURE.md` §8.

---

### Phase 8 — ROM identity and library resilience

**Objective.** Stable SHA-256 identity (`ARCHITECTURE.md` §5), required before saves can exist safely.

**Dependencies.** Phases 4 and 5 (launch triggers lazy hashing).

**Scope.**
- Hash at launch, reusing the bytes already read.
- Reuse cached hashes when path, size, and last-modified time all match.
- Reattach renamed or moved ROMs to their existing identity; identical copies share identity; deleted ROMs remain as unavailable entries.
- Optional header-derived display data, treated as untrusted.
- Schema upgrade if required.

**Excluded.** Hashing during scans.

**Considerations.** Until saves exist, verify reattachment via DevTools (Application → IndexedDB) rather than building debug UI.

**Risks.** Rescan racing an in-progress hash; a file replaced with identical size and timestamp (accepted, documented limitation).

**Acceptance criteria.**
- Rename, move, and copy scenarios produce the expected identity records.
- Automated tests cover cache matching, reattachment rules, identity consistency across sequences of rescans, SHA-256 against known test vectors, and header parsing of malformed or hostile bytes.

**Handoff.** Identity is the key for Phases 9–12.

---

### Phase 9 — Battery-save persistence

**Objective.** The authentic battery-save loop (`ARCHITECTURE.md` §10), after its prerequisites are proven.

**Dependencies.** Phases 7 and 8.

**Scope.**
- Save object store whose record holds a current copy and a recovery copy, written atomically. This is the save record structure for the MVP; Phase 10 adds policy and failure handling on top of it, not a second schema.
- Save persistence sits behind a narrow storage interface so `node:test` can substitute an in-memory fake that simulates commit failure, quota errors, overlapping flushes, and a flush racing teardown.
- Load and checksum-verify the stored save before boot.
- Change detection via wrapper notification or the Phase 3 costed fallback.
- Short debounced flush; flush on hide; flush on quit and switch awaited before teardown; best-effort flush on `pagehide`.
- Save status that reports stored only after the transaction commits.
- Write failures surfaced and retried; in-memory copy kept until a write commits.
- Per-identity Web Lock (`ARCHITECTURE.md` §10 validation).
- Initial recovery point: the save loaded at session start.

**Excluded.** Recovery-copy advancement, corrupt-save restore flow, export and import. Real progress should not be trusted until Phase 10 is verified.

**Risks.** Flush racing teardown; overlapping flushes; change-detection cost under Fast Forward; quota errors; stale bytes if the core needs a sync call.

**Acceptance criteria.**
- MVP success criteria 11 and 12.
- Identical save behavior at 1× and 4×.
- A renamed ROM keeps its save; identical copies load the same save (criterion 4).
- Automated tests cover checksum verification, flush scheduling logic, and transactional write safety: a simulated failed commit leaves the previously stored record unchanged and keeps the in-memory copy for retry.

**Handoff.** Save record format and flush semantics proposed for `ARCHITECTURE.md` §10.

---

### Phase 10 — Recovery copy and save integrity

**Objective.** Make "progress is sacred" provable.

**Dependencies.** Phase 9.

**Scope.**
- Pure recovery policy: when the recovery copy is set and advanced, and what counts as a completed session.
- Checksum-failure flow: inform the user, offer the recovery copy, never overwrite stored bytes without confirmation.
- A safe fault-injection approach for interrupted writes (proposed in the phase plan): a matrix that injects failure at each step of a save write and recovery update, using the Phase 9 storage interface and, where approved, a real IndexedDB transaction abort on the in-browser test page. Uses the Phase 9 save record structure; any schema change needs an explicit upgrade path.
- `unlimitedStorage` versus `navigator.storage.persist()` evaluation (`ARCHITECTURE.md` §4), presented for decision.

**Approval.** Any storage permission requires explanation and explicit approval.

**Acceptance criteria.**
- MVP success criterion 14: an interrupted or failed write never destroys the recovery copy.
- A corrupted current copy is detected and the recovery copy is offered.
- Automated tests cover every recovery rule, and the fault-injection matrix shows that after any injected failure the recovery copy is intact and the current copy is entirely the old or entirely the new version, never partial.

**Handoff.** Recovery rules and the storage decision recorded.

---

### Phase 11 — Save export and import

**Objective.** Mandatory portability and protection against uninstall or profile loss.

**Dependencies.** Phase 10 (imports retain the replaced save as the recovery copy).

**Scope.**
- Export raw `.sav` via Blob download with a sanitized filename; no new permission.
- Import via file picker with core-grounded size and compatibility checks; never reject a save for looking blank.
- Explicit confirmation before replacing progress; replaced current save retained as recovery copy atomically.
- Import blocked while the target game is running.
- Lazy identity resolution when a ROM has not yet been hashed.

**Acceptance criteria.**
- MVP success criterion 13.
- An exported `.sav` loads in desktop mGBA.
- Import is refused while the target game runs.
- Automated tests cover byte-identical export/import round trips, filename sanitization, and rejected imports, including a check that blank-looking saves are not rejected.

---

### Phase 12 — Cheat manager (conditional)

**Runs only if G2 passed the cheat gate.** Otherwise the deferral is recorded in `PROGRESS.md` and the phase is skipped.

**Dependencies.** Phase 10 and G2; re-check the gate against the integrated adapter before implementation.

**Scope.**
- Cheat object store keyed by identity (schema upgrade), separate from battery saves.
- Entry validation: length limits; only formats the wrapper proved it supports.
- Adapter cheat capability using only the wrapper's own cheat support.
- Manager UI: add, edit, delete, enable, disable; off by default; warning shown.
- Enabled-cheat indicator during play; restart notice if live toggling is unsupported.
- Extend the recovery policy so a session with any enabled cheat never advances the recovery copy, with tests.

**Acceptance criteria.** MVP success criterion 15.

---

### Phase 13 — Dashboard UX consolidation

**Objective.** Unify presentation to the visual standards without adding features.

**Dependencies.** Phase 11 (and Phase 12 if run).

**Scope.** Consistent dark console theme and deck polish; keyboard navigation and focus handling; consistent empty, error, reconnect, and duplicate states; no layout jumps; consolidated settings; honest durability wording.

**Excluded.** New features, including stretch library enrichment.

**Accessibility.** Keyboard-only operation of the dashboard, visible focus, accessible names for controls, respect for `prefers-reduced-motion`, and a Chrome DevTools Lighthouse accessibility audit with findings recorded.

**Considerations.** This is the decision point for browser automation: if the multi-state, multi-size walkthrough proves too costly to repeat manually, a tool such as Playwright may be proposed under the `ARCHITECTURE.md` §14 exception process.

**Acceptance criteria.** A walkthrough of every state transition at several window sizes shows no layout jumps or clipping; accessibility checks recorded with no unresolved blocking issues; full smoke checklist passes.

---

### Phase 14 — Release-readiness verification

**Objective.** Prove the MVP is complete on a frozen build.

**Dependencies.** Phase 13.

**Scope.**
- Full regression against all `PROJECT.md` MVP success criteria with recorded evidence.
- Security audit: the Phase 1 static checks pass, plus a manual review of manifest permissions, CSP, and any patterns the automated scan cannot judge.
- License notices for vendored artifacts.
- Packaging exclusion list (`spikes/`, `tests/`, test ROMs, development-only files). The preferred reproducible approach is `git archive` from a tagged commit with `export-ignore` rules in `.gitattributes`, plus a check that the package contains no tests, spikes, ROMs, saves, or private keys. Any packaging step requires approval.
- README updated to present verified results, measured benchmarks, architecture overview, and known limitations.
- Memory soak: 30 minutes of play and 20 game switches.
- Final documentation updates.

**Rule.** Fix defects only. A non-trivial defect becomes its own approved fix phase.

**Acceptance criteria.** The release-readiness definition in §4 item 8 of this roadmap.

---

## 4. Critical dependencies and decision gates

1. **Highest-risk assumptions, in test order.** CSP compatibility without dynamic code execution (P2); genuine whole-system speed control or frame stepping (P2); sustainable 4× with a responsive UI (P3); fresh battery-save readback (P3); clean teardown or an acceptable isolation fallback (P3); stable audio under acceleration (P3); cheat API (P3, target only).
2. **Tested before other work.** Phases 2 and 3 precede all library, gameplay, and UI work. Only the shell comes first.
3. **Findings that may change phase order or size.**
   - A required build step inserts a reproducible core-build phase between Phases 2 and 3.
   - Teardown failure adds an isolated emulator host to Phase 5, which may split it.
   - A `SharedArrayBuffer` requirement adds cross-origin isolation headers to the manifest.
   - A required worker-based core reshapes Phases 5 and 7.
   - A failed cheat gate removes Phase 12 from the MVP.
4. **Approval points.** G1 (vendored core, build step); optional dependency-free `package.json` and the CI workflow (P1); development-only in-browser test pages (P4 onward); any test dependency under the `ARCHITECTURE.md` §14 exception process (any phase); `storage` permission (P6); `unlimitedStorage` (P10); packaging step (P14); any cross-origin isolation headers, isolation fallback, or worker architecture (G2).
5. **Prerequisites for safe battery saves.** Single-dashboard enforcement (P1); versioned IndexedDB with upgrade path (P4); verified save load and readback (P3); teardown and visibility ordering (P5); Fast Forward, so save timing is verified at every speed (P7); stable identity (P8).
6. **If no candidate supports a mandatory capability.** Stop at G1 or G2 and present options; none is chosen silently:
   - Compile mGBA's own WebAssembly port with Emscripten (requires build-tooling approval).
   - A minimal, documented wrapper change exposing an existing mGBA function such as frame stepping (requires approval; never memory patching).
   - The fallback candidate.
   - Pause or rescope the project.
   Abandoning mGBA is an architectural change requiring an explicit developer decision.
7. **Cheat gate.** Assessed in Phase 3, decided at G2, re-checked at the start of Phase 12.
8. **Release readiness.** The MVP is release-ready only when:
   - All `PROJECT.md` MVP success criteria pass, with evidence in `PROGRESS.md` (criterion 15 only if the cheat gate passed).
   - No MVP feature relies on an unresolved "To validate" item.
   - Every save type is verified, or each gap was explicitly accepted by the developer.
   - The security audit and license review are clean.
   - The package excludes spikes, tests, test ROMs, and development-only files.
   - The memory soak passes.

---

## 5. Cumulative smoke checklist

Run every item for completed phases before closing a phase (target: about five minutes). Each phase adds its items when verified. Always test the unpacked extension after reloading it in `chrome://extensions`; never remove it, which deletes all extension storage.

| From | Check |
|---|---|
| P1 | Rapid icon clicks open one dashboard; clicking again focuses it; a duplicated dashboard tab is inert. |
| P1 | No errors in the service worker or dashboard consoles. |
| P4 | Library renders after reload; nested ROMs listed; reconnect action appears when permission is unavailable. |
| P5 | A test ROM boots with crisp scaling and audio; hiding the tab pauses it; it stays paused until resumed; quit returns to the library. |
| P6 | All ten buttons respond; a custom binding persists; no stuck keys after Alt+Tab mid-press. |
| P7 | Hold and toggle reach the selected speed; indicator shows; release, pause, hide, and blur restore 1×. |
| P8 | A renamed ROM keeps its identity record. |
| P9 | Save in game, wait for the stored status, close the tab, reopen, relaunch: save restored. |
| P10 | Recovery copy present after a completed session; corrupt-save flow offers it. |
| P11 | Export then import restores the same progress; import blocked while the game runs. |
| P12 | An enabled cheat takes effect and is indicated; recovery copy not advanced after a cheat session. |
| P13 | No layout jumps across library, playing, paused, reconnect, and duplicate states. |

---

## 6. Agent handoff requirements

At the end of each phase, the agent:

1. Adds a `PROGRESS.md` entry using its template: date, phase, verified behavior, manual and automated test evidence, commit reference, deviations from the approved plan, open issues, and the next phase's handoff.
2. Proposes `ARCHITECTURE.md` updates for any resolved "To validate" item and applies them only with approval.
3. Adds the phase's items to the smoke checklist in §5.
4. Confirms the commit for the verified phase.
5. States what the next phase may assume is verified, and anything it must not assume.
6. Stops. The next phase begins in a fresh agent only after explicit developer approval.
