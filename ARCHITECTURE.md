# GBA Extension Station — Architecture

This is the authoritative technical design document. It records architectural decisions, platform constraints, and non-obvious Chrome Extension behavior that implementation must respect. If an implementation needs to diverge from this document, stop and explain the conflict before changing direction, then update this document once the change is approved.

Product scope and MVP definition live in `PROJECT.md`; the implementation phase sequence lives in `ROADMAP.md`; verified progress lives in `PROGRESS.md`. Working rules for development live in `.cursor/rules/gba.mdc`.

## Decision status

Every technical statement in this document is one of:

- **Decided** — an agreed architectural decision or requirement. Implementation must follow it.
- **To validate** — an assumption or candidate approach that must be proven experimentally before it is relied on. Do not describe these as guaranteed capabilities in code, comments, or UI.

Statements without a label are background facts about the platform.

---

## 1. Application overview

GBA Extension Station is a Manifest V3 Chrome extension that runs as a dedicated full-tab Game Boy Advance gaming dashboard. Users link a local folder of legally obtained ROMs once; the dashboard remembers the library, launches games through an existing mGBA WebAssembly build, persists each game's authentic in-game battery saves, and provides emulator-level Fast Forward and, subject to feasibility, a basic cheat manager.

### Architectural principles

- **Local-first (Decided).** All emulation, rendering, input, and persistence run inside the browser on the user's machine. There is no backend, no account system, and no mandatory network access. The extension never fetches remote code, assets, or data (including cheat codes) at runtime.
- **GBA only (Decided).** No multi-system or multi-core abstraction layer.
- **Reuse, don't build, the emulator (Decided).** Use an existing mGBA WebAssembly build. Do not write emulation logic, a custom cheat engine, or a memory-patching layer.
- **Wrapper capabilities are proven, not assumed (Decided).** Desktop mGBA features (speed control, cheats, save callbacks) are not assumed to be exposed by any WebAssembly wrapper until verified (§6).
- **Vanilla web platform (Decided).** Vanilla JavaScript (ES6+ modules), semantic HTML5, and CSS3. No React, Vue, or other UI frameworks, and no UI or CSS libraries.
- **Minimal dependencies (Decided).** Every third-party artifact (including the emulator build) must be justified, vendored locally, version-pinned, and license-reviewed.
- **Build tooling only when justified (Decided).** Application code should load directly as an unpacked extension with no build step. A reproducible build or packaging step is permitted when it is genuinely required (for example, compiling or packaging the WebAssembly core), but must be proposed and approved before it is introduced, and documented so it can be re-run.
- **Hard boundary between emulator and UI (Decided).** Dashboard presentation code never touches WebAssembly memory, pointers, or wrapper internals. See §6.

---

## 2. Manifest V3 lifecycle and runtime boundaries

### Background service worker (`background.js`) — Decided

- Lightweight, event-driven, and non-persistent. Chrome may terminate it at any time when idle.
- Its primary responsibility is handling the extension action (toolbar icon) click by opening the dashboard tab, or focusing it if it is already open.
- It must not hold application state in memory between events, and must not run emulation, scanning, or persistence work.
- It must not depend on any in-memory value surviving between events. Anything it needs is re-derived per event.
- The manifest must not declare an `action.default_popup`, because a popup suppresses `chrome.action.onClicked`.

### Dashboard tab (`dashboard.html` and its modules) — Decided

The dashboard is an extension page (`chrome-extension://<id>/dashboard.html`) and owns:

- All UI rendering and navigation.
- Library management and folder permission flows.
- Emulator lifecycle (load, run, pause, speed control, teardown).
- Input capture.
- Persistence coordination (battery-save load, flush, export, and import; cheat definitions; preferences).

### Single active dashboard — Decided

- In a normal browser profile, at most one dashboard tab is active and at most one emulator instance runs.
- Clicking the extension icon focuses the existing dashboard rather than opening another.
- A dashboard that is opened by other means while one already exists (for example, a typed URL, a restored session, or a duplicated tab) must not become a second active dashboard and must not run a game.
- This limit reduces, but does not replace, the save-concurrency guard in §10.

### Tab detection and duplicate handling — Decided in Phase 1 (verified in part)

Two levels of guarantee are kept distinct:

- **Safety guarantee: at most one active dashboard.** Each dashboard page requests the Web Lock `gba-extension-station:active-dashboard` with `ifAvailable: true` on boot and holds it for the page's lifetime. A page that cannot obtain it is an inert duplicate. This holds regardless of how the page was opened, and does not depend on the service worker. Later phases determine whether they are the active dashboard through `dashboard/active-dashboard.js`.
- **UX expectation: the toolbar icon opens or focuses one tab.** The service worker finds dashboard tabs with `chrome.runtime.getContexts({ contextTypes: ['TAB'] })`, filtered to `/dashboard.html`, then broadcasts a locate message that only the lock holder answers with its current `tabId` and `windowId` (re-read through `chrome.tabs.getCurrent()` per request). It focuses that tab with `chrome.tabs.update` and `chrome.windows.update`. If dashboard tabs exist but none answers, it focuses the first one rather than opening another. Clicks are serialized within one worker lifetime, and after `chrome.tabs.create` the next click waits (bounded) for the new tab to finish loading. This is best effort; any extra tab it fails to prevent is inert.
- **Duplicates.** A duplicate shows a notice, marks its title "(inactive)", and offers "Switch to the active dashboard". After its failed attempt it queues a normal lock request, so when the active page closes, the oldest waiting duplicate is promoted automatically.
- **Permissions.** `minimum_chrome_version` is 116 for `getContexts`. The extension declares no permissions.

Confirmed by manual testing in Chrome 158 on Windows (Phase 1, `PROGRESS.md`): this works without the `tabs` permission or host permissions; the icon opens the dashboard and focuses it on later clicks, including from another tab; duplicate dashboards are inert, the switch action works, and duplicates are promoted when the active dashboard closes; and routing keeps working after the idle service worker goes inactive and is woken by an icon click. No console errors were observed.

To validate (not explicitly verified in Chrome):

- Ten rapid icon clicks producing exactly one tab (covered by automated tests with a simulated Chrome API only).
- Focusing a dashboard in another window, including a minimized one.
- Behavior after session restore on a Chrome restart, `Ctrl+Shift+T`, extension reload, and a forced service-worker stop.
- A service-worker restart in the middle of a click burst, and a dashboard tab discarded by Memory Saver; either may produce an extra, inert tab.

---

## 3. Local ROM directory access and permission management

### Folder selection — Decided

- The user links a ROM folder with `window.showDirectoryPicker({ mode: 'read' })`, triggered by a user gesture on the dashboard.
- The extension requests **read access only**. It never writes into the linked ROM folder in the MVP. Save export/import does not require write access to that folder (§10).
- ROM contents stay on the user's filesystem. They are not copied into extension storage by default.

### Handle persistence — Decided

- The resulting `FileSystemDirectoryHandle` is stored in **IndexedDB**. Handles are structured-cloneable and survive in IndexedDB; they are not JSON-serializable and therefore cannot be stored in `chrome.storage.local`.
- Persisting a handle persists the *reference* to the folder, not the permission to read it.

### Permission lifecycle — Decided

On every dashboard boot:

1. Load the stored handle from IndexedDB.
2. Call `handle.queryPermission({ mode: 'read' })`.
3. If `granted`, rescan the folder.
4. Otherwise, render the library from cached metadata (§5) in a "needs reconnection" state, and offer a clear reconnect action.
5. Call `handle.requestPermission({ mode: 'read' })` only inside a user gesture (for example, the reconnect button or the click that launches a game). Chrome rejects permission requests without transient user activation.

Constraints:

- Chrome does not guarantee that folder permission persists across tab reloads or browser restarts. Recent Chrome versions may offer users a persistent "allow on every visit" option, but the design must work correctly when the user does not choose it or the permission is revoked. **To validate:** observed permission behavior for extension pages across reload, browser restart, and extension update in the target Chrome version.
- If the stored handle is missing, invalid, or the folder no longer exists, fall back to the "no library linked" state without discarding cached metadata, saves, or cheats.

### Scanning — Decided

- Scan the linked folder **recursively, including all subfolders**, and include files whose extension is `.gba` (case-insensitive). Ignore everything else.
- Each discovered ROM is recorded by its path relative to the linked folder.
- Scanning reads directory entries and file metadata (name, size, last-modified time). It does not read or hash full ROM contents (§5).
- A subfolder or file that cannot be read is skipped and reported, without aborting the rest of the scan.
- **To validate:** scan time and UI responsiveness on large or deeply nested folders, and how the File System Access API treats symbolic links and shortcuts on each operating system.

### Renamed, moved, or deleted ROMs — Decided

- File reads can fail with `NotFoundError` or `NotAllowedError` at any time. Every file access must handle failure without crashing the dashboard.
- A ROM that disappears from a scan is marked unavailable in the cached library rather than deleted, so its saves, cheats, and metadata remain intact.
- A renamed or moved ROM is reconnected to its existing identity, saves, and cheats once its content hash matches (§5).

---

## 4. Storage responsibilities and durability

### Storage map — Decided

| Data | Storage |
|---|---|
| Directory handle | IndexedDB |
| ROM library metadata and identity cache | IndexedDB |
| Battery-save binaries (current and recovery copy) | IndexedDB |
| Cheat definitions | IndexedDB (separate object store) |
| Future emulator save-state binaries | IndexedDB (separate object store) |
| Preferences: input mappings, Fast Forward speed, shortcut, and mode | `chrome.storage.local` |
| Original ROM files | User filesystem only |

Rationale:

- IndexedDB stores binary data (`ArrayBuffer`, `Blob`) and file handles natively, with transactional writes.
- Cheat definitions are per-ROM user data that can grow over time, so they live in IndexedDB keyed by ROM identity rather than in the settings store.
- `chrome.storage.local` stores only JSON-serializable values, has a quota, and is suited to small settings. It must not hold binary data or handles.

### Rules — Decided

- The IndexedDB schema is versioned, and every schema change ships with an explicit upgrade path. Never silently drop existing object stores containing saves or cheats.
- Battery saves, cheat definitions, and any future save states live in separate object stores and are never written by each other's code paths.

### Durability limits — Decided

- All extension storage is deleted when the extension is uninstalled, and is lost if the browser profile is deleted or lost. No permission or API prevents this. Save export (§10) is the user's protection against it.
- IndexedDB data can also be evicted under storage pressure unless storage is marked persistent.

### `unlimitedStorage` evaluation — To validate in the battery-save milestone

- The battery-save milestone must explicitly evaluate requesting the `unlimitedStorage` permission, and the alternative of `navigator.storage.persist()`.
- The evaluation covers: whether each actually exempts extension IndexedDB from quota limits and eviction in the target Chrome version, any install-time permission warning, and Chrome Web Store review implications.
- `unlimitedStorage` may reduce quota and eviction risk. It does **not** protect against extension uninstall or profile deletion.
- No new permission is requested without explaining it and obtaining approval.

---

## 5. ROM identity and metadata caching — Decided

### Identity

- A ROM's stable identity is the **SHA-256 hash of its full file contents**, computed with the Web Crypto API (`crypto.subtle.digest`).
- Battery saves, cheat definitions, and future save states are keyed by this identity, not by filename or path. Renaming or moving a ROM therefore does not disconnect it from its saves or cheats.
- Byte-identical copies of a ROM share one identity and therefore **one battery save and one cheat list**. Each copy may still appear as its own library entry.
- A modified ROM (for example, a patched ROM hack) has a different identity and its own saves and cheats.

### Avoiding repeated hashing

- The library cache stores, per discovered file: relative path, filename, size, last-modified time, and identity hash once computed.
- On rescan, a file whose path, size, and last-modified time all match a cached entry reuses the cached hash without reading the file.
- A new or changed file is hashed lazily, when it is first needed (launching it, managing its cheats, or exporting or importing its save), rather than during the scan. Saves and cheats can only be attached to a ROM after its hash is known, so deferring the hash cannot disconnect any data.
- When a lazily hashed file's identity matches an existing identity (a rename or move), the existing metadata, saves, and cheats are reattached to the new path.

### Display metadata

- The default display title is the filename without its extension.
- The GBA cartridge header (internal title at offset `0xA0`, game code at `0xAC`) may be read for display or disambiguation. Header bytes and filenames are untrusted input (§11).

---

## 6. WebAssembly emulator integration boundaries

### Emulator adapter — Decided in principle, API To validate

All interaction with the mGBA WebAssembly build goes through a single **emulator adapter** module. The dashboard depends only on the adapter, never on the wrapper directly.

Required capabilities (Decided as requirements; how each is provided is To validate):

- Load ROM bytes and existing battery-save bytes before execution starts.
- Start, pause, and resume execution.
- Receive input state.
- Read current battery-save bytes.
- Let the dashboard learn when battery-save memory may have changed, through a wrapper notification if one exists or a fallback otherwise (§10).
- Set the emulation speed multiplier and return to normal speed (§8).
- Tear the instance down.

Target capability (MVP target, feasibility-gated):

- Add, enable, disable, and remove cheat codes through the wrapper's own cheat support (§9).

The exact adapter API is **not** defined until a WebAssembly build has been selected and validated. Do not design it speculatively beyond what the chosen build supports, and never assume a capability exists because desktop mGBA has it.

### Lifecycle — Decided

- Only one emulator instance runs at a time.
- Before loading a different game, the current instance's battery save is flushed (§10), then the instance is torn down and its resources released.
- **To validate:** whether the selected build can be torn down and re-instantiated cleanly in one page without leaking memory. If not, an acceptable fallback (for example, isolating the emulator in a dedicated extension page or frame that is reloaded between games) must be designed and approved.

### Core selection and feasibility — To validate

No mGBA WebAssembly wrapper is assumed to be production-ready. Candidates to evaluate include community-maintained mGBA WebAssembly builds (such as the build used by the gbajs3 project) and compiling mGBA's own source with Emscripten. An early feasibility evaluation tests each candidate against the criteria below.

**Mandatory criteria** — a candidate failing any of these does not satisfy the MVP:

1. Runs from local extension files under MV3 CSP, with no remote loading and no `eval` or `new Function` in its glue code.
2. Correct 240×160 rendering, and the degree of control it gives over the canvas and context.
3. Acceptable audio output at normal speed, and how it handles browser autoplay rules.
4. A usable input API.
5. Battery-save access: loading save bytes before boot and reading them back. A save-write notification is desirable, not required.
6. **Speed control:** a viable way to run the whole emulated system faster than real time, as defined in §8. This means either a speed or throttle control exposed by the wrapper, or an execution-loop interface (for example, running one emulated frame per call) that lets the adapter run more emulated frames per second of real time. A wrapper whose loop is locked to 1× with no control fails this criterion.
7. Stable audio behavior under acceleration, or a clean way to mute or rate-adjust audio while accelerated (§8).
8. Clean teardown and re-instantiation, or an acceptable isolation fallback.
9. A license, for the build and every bundled dependency, compatible with distribution (§11).

**Target criterion** — evaluated and recorded, but not disqualifying on its own:

10. **Cheat support:** whether the wrapper exposes mGBA's cheat system, which formats it accepts (for example, GameShark, Action Replay, CodeBreaker), and whether cheats can be toggled during gameplay or require a restart (§9).

**Recorded properties:**

11. Whether it requires threads (`SharedArrayBuffer`) and therefore cross-origin isolation.
12. Whether emulation runs on the main thread or in a worker, and what that means for UI responsiveness under Fast Forward.
13. Package size, and whether a reproducible build or packaging step is needed.

The outcome of this evaluation is recorded in this document before dependent milestones are planned.

### BIOS — Decided

- mGBA can boot games without an official GBA BIOS. The MVP does not require or ship a BIOS file.
- **To validate:** that the selected build's built-in BIOS replacement boots the test library acceptably.

---

## 7. Input, rendering, audio, and visibility

These are design expectations. Concrete implementation depends on the selected core's API (§6).

### Input — Decided

- Key mappings bind `KeyboardEvent.code` values (physical keys, independent of keyboard layout) to actions: the ten GBA buttons (A, B, L, R, Start, Select, Up, Down, Left, Right) and the Fast Forward shortcut (§8).
- Mappings are user-configurable, persisted in `chrome.storage.local`, and loaded into memory once at startup and whenever they change. Defaults ship with the extension.
- One physical key maps to at most one action. The settings UI must reject or resolve conflicting bindings, including a GBA button bound to the Fast Forward key.
- Keyboard handlers are kept simple as a practical performance safeguard: they update a single, reused input state that is handed to the adapter, and avoid per-event logging, asynchronous work, and needless allocation. These are sensible defaults, not a mandate for speculative micro-optimization; further tuning happens only in response to measured input latency or garbage-collection stutter.
- Auto-repeat `keydown` events (`event.repeat`) are ignored.
- `preventDefault()` is called only for mapped keys while a game is running and focused, so arrow keys and Space do not scroll the page. Key combinations involving Ctrl, Alt, or Meta are never intercepted, so browser shortcuts keep working.
- All held input, including a held Fast Forward key, is cleared when the dashboard loses focus (`blur`) or becomes hidden, to prevent stuck buttons and stuck acceleration.
- **To validate:** whether the selected core accepts a bitmask or per-button calls.

### Rendering — Decided

- The GBA's native resolution is 240×160, a 3:2 aspect ratio.
- The display is scaled by whole-number factors where space allows, accounting for `devicePixelRatio`, and letterboxed to preserve the aspect ratio.
- The canvas uses `image-rendering: pixelated` so pixels stay crisp at every scale.
- Frame pacing is driven by the core's own loop or `requestAnimationFrame`. `setInterval` and `setTimeout` are never used to drive frames.
- Low-latency context options (for example, `desynchronized: true` on a 2D context) are used only if the selected core lets the dashboard own the rendering context. **To validate.**

### Audio — Decided

- Browsers block audio until the user interacts with the page. The `AudioContext` is created or resumed inside the user gesture that launches a game.
- Audio behavior under Fast Forward is specified in §8.
- **To validate:** audio latency and the absence of crackling under normal load with the selected core.

### Visibility and focus — Decided

- When the dashboard becomes hidden (`visibilitychange`), emulation and audio pause, speed returns to 1×, and the battery save is flushed (§10). `requestAnimationFrame` stops in hidden tabs, but audio may not, so pausing is explicit.
- When the user returns to the tab, the game **stays paused** behind a paused overlay until the user explicitly resumes it, at 1× speed. The resume action also serves as the user gesture needed to resume audio.

---

## 8. Game execution speed control (Fast Forward)

Fast Forward is a mandatory MVP feature.

### Definition — Decided

- Fast Forward accelerates the **entire emulated GBA system**. The emulator executes simulated CPU and hardware cycles at a higher rate relative to real-world time.
- At 2×, approximately two seconds of emulated time advance per second of real time. Game logic, animations, hardware timers, and sound generation all advance together.
- It is traditional emulator-level Fast Forward. It is **not** animation acceleration, visual frame skipping alone, CSS or playback manipulation, or a game-specific speed modification.
- Correct emulated timing relationships are preserved. Acceleration only changes how much emulated time runs per unit of real time; it never alters timer, CPU, video, or audio behavior as seen by the game.
- Only the emulated system accelerates. Dashboard UI, its animations, and its timers keep running at normal real-world speed.
- Rendering fewer frames than are emulated is acceptable, provided every emulated frame is executed, the entire system advances faster, and gameplay timing remains correct. Skipping *emulation* is not acceptable.

### Speeds and controls — Decided

- Normal gameplay runs at approximately 1× native GBA speed (about 59.7 emulated frames per second).
- The default accelerated target is **2×**. Users can select **2×, 3×, or 4×**. 4× is the maximum selectable speed for the MVP. This is a product limit, not a permanent architectural one, so the speed options must not be hard-wired in a way that prevents raising it later. Acceleration is always bounded by a configured maximum.
- **Hold mode:** holding the Fast Forward key accelerates; releasing it returns to 1× immediately.
- **Toggle mode:** pressing the key switches acceleration on or off, so the user does not need to hold it.
- The proposed default key is **Space** (`KeyboardEvent.code` value `Space`), which is not bound to any GBA button by default. Users can rebind it under the conflict rules in §7.
- Speed target, key, and mode are persisted in `chrome.storage.local` with the other preferences.
- Speed returns to 1×, and toggle mode switches off, whenever the game is paused, the dashboard is hidden or loses focus, the game is quit or switched, or the emulator is torn down.
- While accelerated, the dashboard shows a subtle indicator of the **selected multiplier** (2×, 3×, or 4×). It is hidden at 1×.
- Where feasible, the indicator also subtly shows when actual speed falls significantly below the selected target.

### Implementation approach — To validate

The mechanism depends on the selected wrapper (§6, criterion 6). Candidates:

1. **Wrapper speed control.** The wrapper exposes a speed multiplier or frame-rate throttle, and the adapter sets it.
2. **Adapter-driven loop.** The wrapper exposes a way to run one emulated frame at a time, and the adapter runs multiple emulated frames per real-time frame. Every emulated frame is fully executed; only the latest completed frame needs to be presented.

Constraints on either approach (Decided):

- **Bounded work per real-time frame.** The adapter limits the emulation work done per browser frame, so acceleration never starves input handling, rendering, or the dashboard UI. Keeping the UI responsive takes priority over reaching the target speed.
- **Graceful degradation.** If the hardware cannot sustain the selected target (for example, 4×), the effective speed falls below the target rather than destabilizing the emulator, desynchronizing audio, or freezing the page.
- **To validate:** how actual speed is measured with the selected core, and what counts as "significantly below target" for the under-target indication.
- **To validate:** whether main-thread emulation can sustain 4× on typical hardware while keeping the dashboard responsive, or whether a worker-based core is needed.

### Audio under acceleration — Decided requirements, approach To validate

- Audio must stay stable during and after Fast Forward. Audio buffers must not grow without limit, and normal-speed audio must resume cleanly, without crackle or a backlog of delayed sound, as soon as speed returns to 1×.
- Candidate behaviors: muting while accelerated; playing accelerated audio (higher pitch, like desktop emulators); or playing a reduced subset of generated audio. Muting is the fallback if the others prove unstable.
- The chosen behavior is selected based on the actual core's audio output and recorded here.

### Verification — Decided in principle

Measurable Fast Forward criteria are defined during milestone planning. They are expected to include: emulated frames per real second at each speed, compared with the 1× baseline; in-game timer advancement over a fixed real-time interval; dashboard input responsiveness while accelerated; audio stability on release; and correct reset to 1× on pause, hide, blur, and quit.

---

## 9. Cheat codes

A basic cheat manager is an MVP target, **gated on the selected wrapper's capabilities**.

### Requirements — Decided

- Users paste cheat codes manually. Multi-line codes are supported where the format requires them.
- Each cheat has a user-defined name, the code text, and an enabled flag.
- Cheats are associated with a ROM identity (§5), not a filename.
- New cheats are **disabled by default**; only the user enables them.
- Enabled cheats are clearly indicated during gameplay.
- The cheat manager shows a clear warning that cheats can alter or corrupt game progress, including battery saves the game writes while cheats are active.
- Supported formats are whatever the selected wrapper actually supports, potentially including GameShark, Action Replay, and CodeBreaker. The UI only offers formats proven to work.
- No cheat database is bundled, and cheats are never fetched from remote servers.

### Architecture — Decided

- Cheats are applied only through the wrapper's own cheat support, via the emulator adapter.
- The extension does not implement a cheat engine, code parser that patches memory, or any direct manipulation of WebAssembly memory from UI code.
- Cheat definitions are persisted in their own IndexedDB object store keyed by ROM identity, separate from battery-save binaries (§4).
- Cheat text is untrusted input: it is length-limited, passed to the wrapper as data only, never executed or rendered as HTML, and wrapper rejection of a code is reported without crashing the session.
- Normal in-game saving and persistence of the current save work identically whether cheats are enabled or not. Cheats can still affect what the game itself writes to its save, which is why the warning exists.
- The one difference: the recovery copy is not advanced after a session in which any cheat was enabled, so a clean pre-cheat save remains recoverable (§10).

### Feasibility — To validate

- Whether the selected wrapper exposes cheat support at all, and through what interface.
- Which code formats it accepts, and how it reports invalid codes.
- Whether cheats can be enabled and disabled during active gameplay, or require a game restart. If a restart is needed, the UI says so.
- Whether toggling cheats affects emulator stability.

### Gate — Decided

If the selected wrapper does not expose cheat support, or exposing it would require significant invasive changes to the wrapper, the limitation is documented here and the developer decides whether cheats move to a post-MVP milestone. Emulator stability is never compromised, and no custom cheat engine is built, to meet this feature.

---

## 10. Battery-save semantics, lifecycle, and recovery

### Semantics — Decided

Battery saves are the game's own cartridge save memory (SRAM, Flash, or EEPROM). They are the **only** gameplay-save mechanism in the MVP.

- The player saves through the game's own interface (for example, choosing SAVE in a Pokémon game). The game writes to its virtual cartridge save memory.
- The extension's job is to persist that memory to IndexedDB and restore it on later launches.
- A flush never creates gameplay progress. It only preserves what the game has already written.
- The MVP does not implement automatic in-game saving, Quick Resume, or emulator save states (§12).

### Session lifecycle — Decided

1. The user launches a ROM, and its identity is resolved (§5).
2. The stored current battery save, if any, is read from IndexedDB and its checksum verified.
3. The bytes are provided to the emulator before execution starts.
4. The user plays and saves through the game's own interface.
5. Changes to cartridge save memory are detected, by notification or periodic check (see Detecting save changes).
6. Changed save data is promptly persisted to IndexedDB.
7. On a later launch, the game cold boots with the stored battery save available.

If a stored save cannot be read or fails its checksum, the dashboard tells the user and offers the recovery copy, if one exists. It never silently overwrites or discards the stored bytes, and the session does not persist new save data over them without the user's confirmation.

### Flush triggers — Decided

The battery save is written to IndexedDB:

- Shortly after a change to save memory is detected, debounced so that one in-game save produces one write. The delay is kept short to narrow the window in which written progress has not yet been committed.
- When the dashboard becomes hidden.
- Before quitting or switching games, awaited before the emulator is torn down.
- On `pagehide`, as a best-effort attempt only.

Constraints:

- `beforeunload` and `pagehide` cannot wait for asynchronous work. They are never relied on to complete a save.
- `unload` listeners are never used.
- Timers may schedule save flushes, but never drive frames (§7).
- Flushing behaves the same at every emulation speed. Fast Forward and cheats do not change save timing or storage.

### Detecting save changes — To validate

- It is not assumed that the selected build notifies the dashboard when the game writes to save memory.
- If it does, that notification drives the debounced flush.
- If it does not, a fallback is required. One candidate is comparing the current save bytes with the last committed bytes at a low frequency and on the flush triggers above. The fallback is designed and approved after core validation, with its cost measured against frame pacing, including under Fast Forward.

### Durability — Decided

- A battery save is durable **once its IndexedDB write transaction has committed successfully**. Only then is that version treated as stored.
- Progress the game has not yet written to save memory, and written progress not yet committed, can be lost if the tab, browser, or operating system terminates abruptly. The design narrows this window but does not eliminate it. Neither the product nor the documentation may claim otherwise.
- If a write fails, the error is surfaced to the user and retried. The in-memory copy is not discarded until a write commits.

### Current save and recovery copy — Decided requirements, mechanism To validate

- Each game's save record holds:
  - a **current** save: the latest successfully committed save data; and
  - a **recovery copy**: an earlier known usable save.
- Writes and recovery-copy updates are atomic, in a single IndexedDB transaction. A failed or interrupted write never destroys the existing recovery copy.
- The save successfully loaded at session start may serve as the initial recovery point.
- The recovery copy may advance after a successfully completed session (for example, a clean quit after saves were committed), subject to verification of the selected emulator's save behavior.
- The recovery copy is a **clean** copy: it is never advanced automatically after a session in which any cheat was enabled (Decided). The current save still updates normally in such sessions.
- The MVP has one current save and one recovery copy per game. No multi-version save history.
- **To validate** after the emulator's battery-save API is understood: exactly when the recovery copy is set and advanced, and what counts as a successfully completed session.

### Integrity and validation — Decided

- Each stored version records a checksum of its bytes, verified on load. Checksums establish **byte integrity** (the bytes were not corrupted in storage). They do not establish gameplay validity.
- Legitimate saves are never rejected because their contents are zero-filled, blank-looking, or unusual. Games may legitimately write such data.
- Save-size and compatibility checks are grounded in the selected core's actual behavior: the save types and sizes it reports or accepts. Size alone is never treated as proof that a save is valid. **To validate** once the core is selected.

### Concurrency — Decided in principle, mechanism To validate

- The single-dashboard rule (§2) is the primary protection against two sessions racing on one save.
- As a defensive guard, a session holds an exclusive lock for the ROM identity while a game runs. The proposed mechanism is the Web Locks API (`navigator.locks`). **To validate** in extension pages.

### Export and import — Decided, MVP

- Save export and import are mandatory MVP features, and the user's protection against extension uninstall and profile loss (§4).
- Saves use the raw `.sav` format used by mGBA and most other emulators, so exported files are portable.
- Export downloads a `.sav` file from the dashboard. Import reads a user-selected file through a file picker. Neither requires write access to the ROM folder.
- Imports pass the core-grounded compatibility checks above and require explicit confirmation before replacing existing progress. The replaced current save is retained as the recovery copy.
- Importing a save while its target game is running is prohibited.

---

## 11. Extension security and minimum permissions — Decided

### Content Security Policy

- Extension pages use the MV3 default CSP plus the single exception WebAssembly requires: `'wasm-unsafe-eval'` in `script-src`. The expected policy is `script-src 'self' 'wasm-unsafe-eval'; object-src 'self';`. **To validate** with the selected build.
- `eval`, `new Function`, string-based timers, inline scripts, and remotely hosted scripts remain prohibited. No broader CSP exception is added.
- All executable code, including the emulator glue code and `.wasm` binary, is packaged inside the extension.

### Cross-origin isolation

- If, and only if, the selected build requires `SharedArrayBuffer`, the manifest adds `cross_origin_opener_policy` and `cross_origin_embedder_policy` for cross-origin isolation. **To validate.**

### Permissions

- Request the minimum set. The expected manifest permission is `storage`. `unlimitedStorage` is added only if the §4 evaluation justifies it and the developer approves.
- No new permission is ever added without explaining why and obtaining approval.
- No host permissions, content scripts, or access to unrelated tabs.
- Do not request `tabs`. The extension-shell milestone confirmed that opening, finding, and focusing the dashboard work without it (§2).
- No `web_accessible_resources` unless a validated need exists.

### Distribution

- Development and testing use the unpacked extension loaded from `chrome://extensions`.
- Design decisions keep eventual Chrome Web Store publication possible: minimal permissions, no remote code, a single clear purpose, and no ROMs, BIOS files, or cheat databases in the package.
- **To validate** before publication: Chrome Web Store policy requirements for emulator extensions, required privacy disclosures, license obligations for distributing the selected build (§6), and the minimum supported Chrome version.

### Untrusted data

Filenames, ROM header bytes, imported save files, cheat code text, and any data emerging from the emulator are untrusted:

- Render text with `textContent` or equivalent safe DOM APIs. Never use `innerHTML`, `insertAdjacentHTML`, or `document.write` with such data.
- Validate the size and shape of data before storing it or passing it to the emulator.

---

## 12. Future extensibility: Quick Resume and save states (not in MVP)

Quick Resume means automatically restoring a full emulator snapshot (CPU registers, memory, video, and audio state) when a game is reopened. Manual save states are user-triggered snapshots. Both are stretch features and must not add complexity to the MVP. The MVP keeps the door open only through decisions it needs anyway:

- Saves are keyed by stable ROM identity (§5).
- Battery saves have their own object store. Save states would get a separate one, keyed by ROM identity and core version, and would never modify battery saves.
- All emulator access goes through the adapter (§6), so snapshot and restore operations could be added there later.

Constraints any future design must respect:

- There is no reliable event when Chrome crashes or is killed, and unload-time hooks cannot complete asynchronous writes. Quick Resume would therefore depend on periodic or visibility-triggered snapshots, not on tab-close events.
- Snapshots are tied to the core version. A snapshot that fails to restore must fall back to a cold boot with the battery save, never to a crash.
- Snapshots are much larger than battery saves, so storage quota must be revisited.

Until a save-state milestone is approved, implement no snapshot scheduling, state formats, or restore paths.

---

## 13. Open questions and feasibility risks

### Product decisions needed

None are currently open. Resolved decisions are recorded in the relevant sections: a single active dashboard (§2), recursive scanning (§3), shared saves and cheats for identical ROM copies (§5), staying paused on return (§7), Fast Forward behavior (§8), cheat scope and gate (§9), save export and import (§10), and distribution (§11).

The cheat gate (§9) may produce a future product decision on whether cheats move post-MVP.

### Technical validation required

Emulator feasibility (§6):

1. Which mGBA WebAssembly build meets the mandatory criteria, and whether it needs a build step.
2. Whether it runs under the §11 CSP without broader exceptions.
3. Whether it needs threads and cross-origin isolation, and whether it runs on the main thread or in a worker.
4. How it exposes battery-save bytes, whether it signals save writes, and, if not, the design of fallback change detection (§10).
5. Whether it exposes speed control or a frame-stepping execution loop suitable for whole-system Fast Forward (§8).
6. Whether 2×, 3×, and 4× can be sustained on typical hardware while the dashboard stays responsive (§8).
7. Audio behavior under acceleration, and the selected strategy (§8).
8. Whether it exposes cheat support, which formats, and whether cheats can be toggled live (§9).
9. Whether it can be torn down and reloaded without leaking memory (§6).
10. Audio latency and stability at normal speed.
11. License obligations of the build and all of its dependencies.

Saves and storage:

12. When the recovery copy is set and advanced, and what counts as a completed session (§10).
13. Save-size and compatibility checks grounded in the core's actual save types (§10).
14. Whether the Web Locks API works as a per-game guard in extension pages (§10).
15. The `unlimitedStorage` and `navigator.storage.persist()` evaluation (§4).

Browser and platform:

16. Folder-permission persistence for extension pages across reloads, restarts, and extension updates (§3).
17. Recursive scan performance on large or deeply nested folders, and symbolic-link handling (§3).
18. Resolved in Phase 1: tab detection and duplicate handling need no permissions (§2). The remaining unverified browser scenarios are listed there.
19. Chrome Web Store policy, privacy-disclosure requirements, and the minimum supported Chrome version (§11).

### Highest risk

The emulator build is the largest feasibility risk. Rendering, input, audio, battery saves, Fast Forward, and cheats all depend on its API. Fast Forward in particular is a mandatory MVP requirement that a wrapper with a locked 1× loop cannot meet, so speed control must be validated before dependent milestones are planned in detail.

---

## 14. Testing approach — Decided

- Every milestone has an explicit manual test procedure run against the unpacked extension in `chrome://extensions`.
- Pure logic with no browser dependencies is structured so it can be tested automatically. Examples include key-map translation and conflict detection, Fast Forward state transitions (hold, toggle, and reset to 1×), identity-cache matching, cheat-entry validation, checksum verification, and recovery-copy rules.
- Automated tests use Node.js's built-in `node:test` runner and `node:assert`. No test frameworks, assertion libraries, or other dependencies are added, except through the exception process below.
- Behavior that depends on Chrome extension APIs, the File System Access API, or the emulator is verified manually unless an approved automated approach covers it. The preferred dependency-free option is a development-only in-browser test page that exercises real browser APIs (for example, IndexedDB transactions) and is excluded from the packaged extension.
- **Test-dependency exception process.** A development-only test dependency (for example, a browser-automation tool such as Playwright) may be added only when all of the following hold: it replaces a named, repeatedly run manual procedure that neither `node:test` nor an in-browser test page can cover; it is a pinned development dependency with a committed lockfile; it is never packaged with or loaded by the extension; and the developer approves it, with the decision recorded in this section.
- Once introduced, continuous integration (GitHub Actions) runs the automated tests on every push and pull request. It uses no secrets and deploys nothing.
- Lightweight static checks enforce §11 automatically: manifest invariants, and a scan of first-party executable source for prohibited patterns. They are scoped to avoid false positives from documentation, comments, legitimate links, and test fixtures, and use no static-analysis framework.
- Phases with meaningful performance characteristics (emulator speed, frame pacing, Fast Forward, large scans, memory across teardown) follow one measurement protocol: record the environment (Chrome version, OS, CPU, display refresh rate), use a fixed test ROM or input, warm up, measure over a fixed duration across repeated runs, and report the median. Instrumentation is the simplest reproducible approach that yields these numbers; nothing is sent off the machine.
- Fast Forward verification uses measurable criteria defined during phase planning (§8).
