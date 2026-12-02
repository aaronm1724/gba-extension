# GBA Extension Station — Product Scope

This document defines what we are building. Technical design lives in `ARCHITECTURE.md`; the approved implementation phase sequence lives in `ROADMAP.md`; verified progress lives in `PROGRESS.md`; development rules live in `.cursor/rules/gba.mdc`.

## Product vision

GBA Extension Station is a full-tab Game Boy Advance gaming dashboard delivered as a Chrome extension. It combines the convenience of playing in the browser with the feel of a dedicated console interface and the features modern emulator users expect. Users link their folder of legally obtained ROMs once, then pick a game from a polished library, play with Fast Forward when they want it, and keep their in-game progress, with no file browsing per session, no accounts, and no servers.

### Target experience

1. The user clicks the extension icon and the dashboard opens in its own tab, or comes to the front if it is already open. There is only ever one active dashboard.
2. On first use, the user links a local ROM folder. Every game in it, including those in subfolders, appears in a dark-themed, horizontally scrolling deck.
3. On later visits, the library appears immediately. If Chrome requires folder access to be re-granted, the user gets a single, clear reconnect action rather than a broken or empty screen.
4. The user picks a game. It cold boots with crisp, correctly scaled graphics and sound, with any previously stored in-game save available, and plays with the keyboard.
5. Holding Space (or a key of the user's choice) fast-forwards the whole game, by default at 2×, through grinding, long animations, and slow text. Releasing it returns to normal speed instantly. A toggle mode lets the user leave it on.
6. If the user switches away from the tab, the game pauses at normal speed and waits for them to resume it.
7. When the player saves through the game's own menu, the extension stores that save automatically. Once stored, it is there the next time they play, even if the tab is later closed unexpectedly.
8. The user can export any game's save as a standard `.sav` file and import one back, so their progress is never locked inside the browser.
9. Subject to emulator support, the user can paste cheat codes for a game, name them, and switch them on and off.

## Product principles

1. **Library first, files second.** Users link a folder once. They should never have to browse for an individual ROM to play it.
2. **Progress is sacred.** The game's own saves are stored automatically and promptly once the game writes them. A stored save is never silently discarded or overwritten, and a recovery copy of an earlier usable save is kept. The product is honest that progress not yet saved in-game, or not yet stored, can be lost in a crash.
3. **Authentic emulation, modern conveniences.** Games run as they would on hardware, using their own save systems. Conveniences like Fast Forward and cheats come from the emulator itself, never from hacks layered on top.
4. **Local and private.** Everything runs on the user's machine. ROMs stay where the user keeps them. No backend, accounts, or mandatory cloud services.
5. **Honest about the browser.** Where Chrome imposes limits (for example, re-granting folder access), the dashboard handles them gracefully and explains them clearly instead of pretending they don't exist.
6. **Premium, nostalgia-driven presentation.** A dark, console-style interface with smooth horizontal decks and stable layouts that don't jump between states.
7. **Lightweight by default.** Vanilla web technologies, minimal dependencies, and only the permissions the product needs.

## MVP scope

### Mandatory

The MVP is usable only when all of the following work:

- **Single dashboard.** Clicking the extension icon opens one full-tab dashboard, or focuses the existing one. Only one dashboard and one running game are active at a time.
- **Library linking.** The user links a local folder; the extension lists the `.gba` files in it and in all of its subfolders.
- **Persistent library.** The linked folder and the discovered games are remembered across reloads and browser restarts, with a reconnect flow when Chrome requires permission again.
- **Resilient library.** Renamed, moved, or deleted ROMs are handled without crashes or lost saves. Identical copies of the same ROM share one save.
- **Gameplay.** Launching a game cold boots it through an existing mGBA WebAssembly build, with crisp 240×160 pixel scaling and working audio.
- **Pause on leave.** A game pauses when its tab is hidden and stays paused until the user resumes it.
- **Keyboard controls.** Sensible default key bindings for all GBA buttons, configurable by the user and remembered, with conflicting bindings prevented.
- **Fast Forward.** Emulator-level acceleration of the whole GBA system:
  - Hold mode (default) and toggle mode.
  - Default key Space, rebindable.
  - Default speed 2×, with 2×, 3×, and 4× selectable, subject to performance. 4× is the MVP maximum, not a permanent limit.
  - Instant return to normal speed on release, pause, hide, focus loss, or quit.
  - A subtle indicator of the selected multiplier while accelerated, with a subtle hint where feasible if actual speed falls well below it.
  - Speed, key, and mode remembered.
- **Battery saves.** The game's own in-game saves are the only gameplay-save mechanism. They load before a game starts and are stored automatically when the game writes them, when the tab is hidden, and when quitting or switching games. A current save and a clean recovery copy are kept.
- **Save export and import.** Any game's battery save can be exported as a standard `.sav` file and imported back. Imports require confirmation before replacing existing progress, and are blocked while that game is running.

### Target, feasibility-gated

- **Cheat manager.** Users paste cheat codes (including multi-line codes) for a specific game, give each a name, and enable or disable them individually. Cheats are off by default, clearly indicated during play, and accompanied by a warning that they can alter or corrupt progress. In-game saving keeps working with cheats enabled, but the recovery copy is not advanced after a session that used cheats. Formats are limited to those the emulator build supports, such as GameShark, Action Replay, or CodeBreaker.
- **Gate:** cheats ship in the MVP only if the selected emulator build supports them without invasive changes or stability risk. Otherwise the limitation is documented and we decide together whether to move cheats post-MVP.

## Distribution

The extension is developed and tested unpacked. Eventual Chrome Web Store publication is the intended outcome, so decisions that would block it (broad permissions, remote code, bundled ROMs, BIOS files, or cheat databases) are avoided from the start. Publication itself is not part of the MVP.

## Stretch features (post-MVP)

These are deliberately excluded from the MVP. The MVP must not be shaped around them beyond the decisions recorded in `ARCHITECTURE.md` §12.

- **Quick Resume.** Automatically restore a full emulator snapshot so a game reopens exactly where it was left, Xbox-style.
- **Manual save states.** User-triggered save and load slots.
- **Gamepad support** through the Gamepad API.
- **Library enrichment.** User-supplied cover art, favorites, recently played, and play time.
- **Emulation conveniences.** Screenshots, display filters, and slow motion.
- **Cheat manager**, only if the feasibility gate moves it out of the MVP.

## Non-goals

- Emulating systems other than the Game Boy Advance.
- Writing or maintaining our own emulator core, cheat engine, or memory-patching layer.
- Automatic in-game saving. The game decides when it saves; the extension only preserves what it writes.
- Speed-ups that are not whole-system emulation, such as visual-only acceleration or game-specific speed hacks.
- Unbounded speed. Fast Forward is capped at the selectable targets.
- Any backend, account system, cloud sync, or telemetry.
- Downloading, bundling, or linking to ROMs, BIOS files, cheat databases, or cover art from the internet.
- Writing into the user's ROM folder.
- Supporting browsers other than Chrome.
- Multiplayer or link-cable emulation.
- UI frameworks or component libraries.

## Development philosophy

- Development proceeds in sequential, narrowly scoped milestones.
- Each milestone is planned, approved, implemented, and verified before the next begins.
- Each milestone ends with an explicit manual test procedure, plus automated tests where practical.
- Verified progress and unresolved issues are recorded in `PROGRESS.md` as milestones complete.

## Engineering quality principles

These practices exist to make the product reliable; their value as a demonstration of engineering skill is a by-product, never the reason to add tooling.

- **Regression prevention.** Pure logic is covered by automated tests, and every fixed defect gains a test where practical.
- **Measurable performance.** Performance claims (emulation speed, Fast Forward, responsiveness, memory) are backed by reproducible measurements with a recorded environment.
- **Data integrity and recovery.** Save-handling code is tested against simulated failures, and recovery behavior is proven rather than assumed.
- **Reproducible development and release.** Vendored artifacts have recorded provenance, automated tests run in CI once they exist, and any packaging step is repeatable.
- **Evidence-based verification.** A phase is complete only when its results are demonstrated and recorded in `PROGRESS.md`; limitations are documented, not hidden.
- **Tooling only when justified.** No tool, dependency, or infrastructure is added unless it solves a demonstrated need in this project.

## Implementation roadmap

The approved phase sequence, dependencies, feasibility gates, and acceptance criteria are in `ROADMAP.md`. Stretch features depend on a verified MVP and are not part of that roadmap.

## MVP success criteria

The MVP is complete when, in a current version of Chrome with the unpacked extension:

1. Repeated icon clicks never produce duplicate dashboard tabs, and a dashboard opened by other means while one is active does not run a game.
2. A linked library survives a tab reload and a full browser restart, either loading directly or via one reconnect action.
3. ROMs in nested subfolders appear in the library.
4. Renaming or moving a ROM that has a save keeps that save attached to it, and identical copies of a ROM load the same save.
5. A game from the test library boots to its title screen with crisp scaling and clean audio.
6. All ten GBA buttons work with default and user-customized bindings, with no stuck keys after switching tabs or windows.
7. Switching away from a running game pauses it, and it stays paused at normal speed on return until the user resumes it.
8. Holding the Fast Forward key runs the whole game at the selected speed, and releasing it restores normal speed immediately. Toggle mode works the same without holding.
9. At 2×, in-game time, animations, and sound advance at roughly twice real time, measured against the criteria defined during milestone planning. 3× and 4× are selectable and degrade gracefully if the hardware cannot sustain them.
10. Fast Forward never sticks on after pausing, hiding the tab, switching windows, or quitting, and the dashboard stays responsive while it is active.
11. Saving through the game's own menu, waiting for the save to be stored, then closing the tab without quitting, then reopening the game restores that save.
12. Saving in-game, quitting, and relaunching restores that save on a cold boot.
13. An exported `.sav` file, imported back after the stored save is deleted, restores the same progress.
14. A failed or interrupted save write never destroys the recovery copy.
15. If the cheat gate passed: a named cheat can be added for a game, is off by default, takes effect when enabled, is indicated during play, and persists across sessions. In-game saves made with cheats enabled are stored normally, and the recovery copy still holds the last pre-cheat save.

## Progress

Verified milestone progress is recorded in `PROGRESS.md`.
