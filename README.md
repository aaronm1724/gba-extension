# GBA Extension Station

A local-first Chrome extension (Manifest V3) that turns a browser tab into a Game Boy Advance gaming dashboard. Link a folder of your own ROMs once, pick games from a console-style library, and play them through an existing mGBA WebAssembly build with emulator-level Fast Forward and reliable in-game battery saves. Everything runs on your machine: no backend, no accounts, no network access.

## Status

Early development. Phase 1 (extension shell) is complete: the unpacked extension loads in Chrome with no permissions, and its toolbar icon opens or focuses a single dashboard tab. There is no emulator, library, or save support yet; those arrive in later phases. Verified progress is recorded in [PROGRESS.md](PROGRESS.md).

## Development

- Load the extension: open `chrome://extensions`, enable Developer mode, click **Load unpacked**, and select this folder. Use the reload button after changes; never **Remove**, which deletes the extension's stored data.
- Run the automated checks with `npm test` (Node.js 24; no dependencies to install). CI runs the same checks on every push and pull request.

## Documentation

- [PROJECT.md](PROJECT.md) — product vision, MVP scope, non-goals, and engineering-quality principles.
- [ARCHITECTURE.md](ARCHITECTURE.md) — technical design, decisions, and items still to validate.
- [ROADMAP.md](ROADMAP.md) — implementation phases, gates, and acceptance criteria.
- [PROGRESS.md](PROGRESS.md) — verified results and phase handoffs.

## Legal

This project does not include, download, or link to any ROMs or BIOS files. Use only games you legally own. GBA Extension Station is not affiliated with or endorsed by Nintendo. Game Boy Advance is a trademark of Nintendo.

## License

[MIT](LICENSE). Third-party components, including the emulator build, will carry their own licenses, recorded alongside them when vendored.
