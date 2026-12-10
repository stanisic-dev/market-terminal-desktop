<!-- market-terminal-desktop · README styled per stanisic-dev README-STYLE.md -->
<p align="center">
  <a href="https://github.com/stanisic-dev/market-terminal-desktop">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="docs/media/banner-dark.png">
      <source media="(prefers-color-scheme: light)" srcset="docs/media/banner-light.png">
      <img alt="market-terminal-desktop — Native desktop shell for market-terminal" src="docs/media/banner-dark.png" width="100%">
    </picture>
  </a>
</p>

<p align="center">
  <a href="https://github.com/stanisic-dev/market-terminal-desktop/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/stanisic-dev/market-terminal-desktop/actions/workflows/ci.yml/badge.svg"></a>
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-2ea44f?style=flat-square"></a>
  <a href="https://github.com/stanisic-dev/market-terminal-desktop/releases"><img alt="Release" src="https://img.shields.io/github/v/release/stanisic-dev/market-terminal-desktop?style=flat-square&color=ff8a3d"></a>
  <a href="https://github.com/stanisic-dev/market-terminal-desktop"><img alt="Rust" src="https://img.shields.io/badge/language-Rust-b7410e?style=flat-square&logo=rust&logoColor=white"></a>
  <a href="https://github.com/stanisic-dev/market-terminal-desktop"><img alt="Tauri 2" src="https://img.shields.io/badge/Tauri-2-24c8db?style=flat-square"></a>
  <a href="https://github.com/stanisic-dev/market-terminal-desktop"><img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5-3178c6?style=flat-square"></a>
  <a href="https://github.com/stanisic-dev/market-terminal-desktop"><img alt="Platforms" src="https://img.shields.io/badge/Windows%20·%20macOS%20·%20Linux-installers-555?style=flat-square"></a>
</p>

# market-terminal-desktop

**Native desktop shell for market-terminal**

A native desktop app for my [market-terminal](https://github.com/stanisic-dev/market-terminal): the live order-book
heatmap, footprint and DOM in its own window, with a **tray icon**, **automatic reconnect** when the network drops,
**settings saved on disk** and an **always-on-top mini price ticker** you can keep in a corner while you work in
something else. Built with Tauri 2 — a Rust process and the system web view — so the Windows installer is a few
megabytes, not a bundled browser.

<p align="center">
  <a href="https://github.com/stanisic-dev/market-terminal-desktop/releases/latest"><img alt="Download the latest release" src="https://img.shields.io/badge/%E2%AC%87%20%20Download-latest%20release-ff5a1f?style=for-the-badge"></a>
</p>

![market-terminal-desktop — terminal in replay mode with the mini ticker on top (Linux build, recorded under Xvfb)](docs/media/hero.gif)

[Full clip (MP4)](docs/media/hero.mp4)

## Background

I build [Formion](https://formion.ai), a trading terminal, and traders kept asking for the same thing: "can I have it
as an app, not a browser tab I lose among forty others?" A tab also gives up quietly. Laptop sleeps, Wi-Fi changes, the
tab shows a dead page and nobody notices until a move is over.

This repository is my answer for the open-source terminal: a small shell that keeps the page alive. The Rust side
watches the connection and brings the terminal back by itself; the tray tells you the state even when the window is
hidden; the ticker keeps four prices in view without the whole terminal open. It contains no Formion code, servers or
data.

## What it does

|                    |                                                                                                                                                                                                                                                                                                                                    |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Native window**  | The published market-terminal (or any build of it you point it at) fills the window. The page runs in a cross-origin frame and gets no access to the app's commands.                                                                                                                                                               |
| **Auto-reconnect** | A Rust thread checks the terminal host. One failed check shows an amber _unstable_ banner and keeps the page; two in a row show the offline card, then retries with growing pauses (1 s → 1 min, ±20 % jitter) and reloads the terminal when it answers again. _Retry now_, the tray and the OS network events cut the wait short. |
| **Tray icon**      | Status line (Online · 84 ms / Offline · retry 3), show / hide, mini ticker on / off, settings, reconnect now, quit. Left click toggles the window; closing the window hides it to the tray (configurable). Starting a second copy focuses the first.                                                                               |
| **Mini ticker**    | 320 px, frameless, always on top (pin button to release), up to six USDT perpetuals from Binance USD-M or Bybit linear public streams: price with tick flash, 24 h change, 3-minute sparkline. The socket closes when the window does.                                                                                             |
| **Settings**       | Terminal URL, health-check interval, close to tray, start hidden, theme (system / dark / light), ticker source, symbols and pin. Stored as JSON in the app data folder, repaired on load if edited by hand, validated in Rust on save with errors shown under each field.                                                          |

Keyboard: `Ctrl+,` settings · `Ctrl+R` reload terminal · `Ctrl+T` mini ticker · `Esc` closes the dialog.

### Screenshots

All of these are the real Linux release build running under Xvfb — nothing is mocked up.

|                                                                                     |                                                                                     |
| ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| ![Main window with the mini ticker, dark](docs/media/screen-dark.png)               | ![Main window, light shell, Bybit ticker](docs/media/screen-light.png)              |
| Main window with market-terminal in replay mode and the Binance mini ticker on top. | Light app shell; the ticker on Bybit linear. The terminal page keeps its own theme. |
| ![Offline card, dark](docs/media/offline-dark.png)                                  | ![Offline card, light](docs/media/offline-light.png)                                |
| Host unreachable: countdown to the next try, _Retry now_.                           | The same card in the light theme.                                                   |
| ![Settings dialog](docs/media/settings-dark.png)                                    | ![Repaired settings toasts](docs/media/repair-dark.png)                             |
| Settings, validated by the Rust side.                                               | A broken `settings.json` is repaired at start and the app says what it changed.     |
| ![Mini ticker, Binance](docs/media/ticker-dark.png)                                 | ![Mini ticker, Bybit, light](docs/media/ticker-light.png)                           |
| Mini ticker on the Binance USD-M public stream.                                     | Bybit linear, light theme.                                                          |

The [offline clip](docs/media/offline.mp4) shows the back-off countdown live.

## Install

Download the installer for your system from [Releases](https://github.com/stanisic-dev/market-terminal-desktop/releases):

| system                              | file                                                                                                |
| ----------------------------------- | --------------------------------------------------------------------------------------------------- |
| Windows 10 / 11                     | `Market Terminal_1.0.0_x64-setup.exe` (per-user, no admin) or `Market Terminal_1.0.0_x64_en-US.msi` |
| macOS 12+ (Intel and Apple silicon) | `Market Terminal_1.0.0_universal.dmg`                                                               |
| Linux                               | `Market Terminal_1.0.0_amd64.AppImage` or `Market Terminal_1.0.0_amd64.deb`                         |

**The installers are not code-signed yet.** Windows SmartScreen will say _"Windows protected your PC — unknown
publisher"_: choose _More info → Run anyway_ only after you checked the file. macOS needs _System Settings → Privacy &
Security → Open Anyway_. Every release has a `SHA256SUMS.txt`:

```powershell
Get-FileHash ".\Market Terminal_1.0.0_x64-setup.exe" -Algorithm SHA256   # compare with SHA256SUMS.txt
```

```sh
sha256sum -c SHA256SUMS.txt --ignore-missing
```

Signing and auto-update are on the [roadmap](ROADMAP.md).

## Quick start (from source)

```sh
git clone https://github.com/stanisic-dev/market-terminal-desktop && cd market-terminal-desktop
npm ci
npm run dev
```

You need Node.js 22+, stable Rust and the platform web view packages (on Debian/Ubuntu:
`libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev`). `npm run ui:dev` runs the UI alone in a browser
with a preview bridge, no Rust needed. `npm run app:build` produces the installers for your OS.

## How it is built

```mermaid
flowchart LR
  core["mtd-core<br/>(plain Rust, tested)"] --> app["src-tauri<br/>commands · tray · windows"]
  mon(["monitor thread"]) --> app
  app -- events --> shell["shell page<br/>status · offline card · settings"]
  shell --- frame["market-terminal<br/>(frame, no IPC)"]
  app -- events --> ticker["ticker page"]
  ticker -- public WS --> ex((Binance / Bybit))
```

- **`crates/mtd-core`** holds everything that does not need a window: settings model and repair, URL policy, symbol
  normalisation, backoff, the reconnect state machine, the monitor loop with an injected probe, the HTTP probe, and a
  controller that turns a settings change into effects through two traits (`KvStore`, `Effects`).
- **`src-tauri`** implements those traits with `tauri-plugin-store` and real windows, plus the tray and commands.
- **`ui/`** is two Vite pages in TypeScript, no framework: the shell and the ticker.

More in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and the [decision records](docs/adr).

## Tests

```sh
npm run verify
```

runs ESLint + Prettier, `tsc`, Vitest with coverage, Playwright, `cargo fmt --check`, `clippy -D warnings` and
`cargo test` for the workspace.

| suite                   | count | what                                                                                                                                                                                                                                                 |
| ----------------------- | ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Rust (`mtd-core` + app) | 48    | URL policy, symbols, backoff bounds, every state-machine transition, monitor loop with a scripted probe, settings repair / validation / migration, controller effects, HTTP probe against local sockets (200, 404, 503, redirect, refused, timeout). |
| Vitest                  | 34    | Formatting, connection view model, feed parsers incl. Bybit delta merging, sparkline, settings dialog behaviour, toasts and modal, both bridges.                                                                                                     |
| Playwright              | 19    | The production UI with a fake Tauri bridge and mocked exchange sockets: connect / unstable / offline / recovery, settings with server errors, toggles, preview mode, both ticker feeds, and a layout sweep at 360–1920 px in dark and light theme.   |

CI runs the core on Linux, Windows and macOS and builds the full app on Linux and Windows.

## Building the Windows installer

Installers are built by GitHub Actions, never on a developer machine. From the repository page:
**Actions → Release → Run workflow**, pick the branch and _platforms: windows_ (or _all_). The run uploads
`installers-windows` (`.exe`, `.msi` and a screenshot of the app running on the Windows runner) and `SHA256SUMS`
as artifacts. Pushing a tag `vX.Y.Z` does the same for all three systems and attaches everything to a draft release.

With the GitHub CLI:

```sh
gh workflow run release.yml --ref main -f platforms=windows
gh run watch && gh run download --name installers-windows
```

## Project structure

```text
Cargo.lock
Cargo.toml
crates/mtd-core/
e2e/fake-tauri.ts
e2e/responsive.spec.ts
e2e/shell.spec.ts
e2e/ticker.spec.ts
package.json
playwright.config.ts
rustfmt.toml
src-tauri/Cargo.toml
src-tauri/build.rs
src-tauri/capabilities/
src-tauri/icons/
src-tauri/src/
src-tauri/tauri.conf.json
src-tauri/wix/
tools/app-icon.svg
ui/index.html
ui/package.json
ui/public/
ui/src/
ui/test/
ui/ticker.html
ui/tsconfig.json
ui/vite.config.ts
vitest.config.ts
```

## Limits

- Offline means offline: the app does not bundle a copy of the terminal yet (on the roadmap).
- The ticker shows USDT-margined perpetuals only, from Binance USD-M or Bybit linear.
- On Linux the tray needs an AppIndicator-compatible panel (most desktops; GNOME needs the AppIndicator extension).
- Rendering uses the system web view: WebView2, WKWebView or WebKitGTK. market-terminal targets all three.

## Roadmap

What is planned next is in [ROADMAP.md](ROADMAP.md).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Issues and pull requests are welcome. Please keep changes small and run the tests before opening a PR; a bug report with a failing input is the most useful thing you can send me.

## License

MIT © Stanišić (stanisic-dev)

---

<p align="center">
  <a href="https://github.com/stanisic-dev"><img alt="stanisic-dev" src="docs/media/banner-mark.svg" width="28" height="28"></a><br>
  <sub>Part of the <a href="https://github.com/stanisic-dev"><b>stanisic-dev</b></a> portfolio · built by Stanišić in Belgrade · <a href="mailto:stanisic.dev@gmail.com">stanisic.dev@gmail.com</a></sub>
</p>
