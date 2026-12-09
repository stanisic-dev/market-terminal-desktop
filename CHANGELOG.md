# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [1.0.0] - 2026-12-09

### Added

- README with screenshots and a clip of the running app (Linux build under Xvfb), install notes for unsigned
  installers and SHA256 checks.
- Release workflow can be started by hand (`workflow_dispatch`, all platforms or Windows only); a manual run uploads
  the installers and a screenshot of the running Windows build as workflow artifacts.

### Changed

- Version 1.0.0 in `package.json`, `ui/package.json` and the Cargo workspace.

### Fixed

- Binance mini ticker now connects to the USD-M `/market/stream` path. The legacy `/stream` path still opens the
  socket but sends no miniTicker frames, so the ticker kept showing dashes.

## [0.5.0] - 2026-12-09

### Added

- `docs/ARCHITECTURE.md` with the component and data-flow diagram, six ADRs, roadmap, contributing guide, security
  policy, milestones and `tools/gh-bootstrap.json` for labels, milestones and issues.

### Changed

- `Effects::ticker` receives the ticker settings, so a new ticker window is sized for its symbol count without
  reading the controller it is called from.

## [0.4.0] - 2026-12-09

### Added

- Playwright suite against the production UI build with a fake Tauri bridge: connection states, offline card and
  recovery, settings dialog with server-side field errors, theme and ticker toggles, tray "Settings…" event, browser
  preview mode, mini ticker on mocked Binance and Bybit sockets, and a 6-width × 2-theme layout sweep.
- CI: UI lint, types and coverage on Node 22 and 24; Rust core on Linux, Windows and macOS; full Tauri app build with
  clippy and tests on Linux and Windows.
- Release workflow: `tauri-action` on Windows (NSIS `.exe`, `.msi`), Linux (`.AppImage`, `.deb`) and macOS (universal
  `.dmg`), draft GitHub Release, `SHA256SUMS.txt`.

## [0.3.0] - 2026-12-09

### Added

- Tauri 2 application: settings stored with `tauri-plugin-store`, the connection monitor on its own thread, tray icon
  with status line, show / hide, mini ticker, settings, reconnect now and quit; close-to-tray; single instance; the
  always-on-top ticker window created on demand and destroyed when closed.
- Core: connection monitor loop with an injected probe, and the settings controller (validate → persist → apply).
- App icon in every size the bundlers need.

## [0.2.0] - 2026-12-09

### Added

- Shell page: title bar with address chip and status pill, terminal frame, checking and offline overlays with a
  countdown bar and *Retry now*, unstable banner, toasts, dark / light / system theme, keyboard shortcuts.
- Settings dialog with switches, segmented controls, symbol chips and inline field errors from the Rust side.
- Mini ticker page on Binance USD-M `miniTicker` or Bybit linear `tickers` streams, with sparklines and its own
  reconnect.
- Browser preview bridge so the UI runs without Rust during development.

## [0.1.0] - 2026-12-09

### Added

- `mtd-core` crate: terminal URL policy, symbol normalisation, backoff with bounded jitter, reconnect state machine,
  settings model with repair-on-load, strict save validation and v1 → v2 migration, HTTP reachability probe.
- Cargo + npm workspace scaffold, editor and format settings, MIT licence.

[Unreleased]: https://github.com/stanisic-dev/market-terminal-desktop/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/stanisic-dev/market-terminal-desktop/compare/v0.5.0...v1.0.0
[0.5.0]: https://github.com/stanisic-dev/market-terminal-desktop/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/stanisic-dev/market-terminal-desktop/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/stanisic-dev/market-terminal-desktop/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/stanisic-dev/market-terminal-desktop/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/stanisic-dev/market-terminal-desktop/releases/tag/v0.1.0
