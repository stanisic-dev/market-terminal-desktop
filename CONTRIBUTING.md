# Contributing

Thanks for looking. The project is small on purpose; these notes keep it that way.

## Setup

You need Node.js 22 or 24, Rust (stable) and the platform web view dependencies:

- **Windows:** WebView2 (already on Windows 10/11) and the MSVC build tools.
- **macOS:** Xcode command line tools.
- **Linux (Debian/Ubuntu):**
  `sudo apt install libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev build-essential curl wget file libxdo-dev libssl-dev`

```sh
npm ci
npm run dev        # desktop app with hot reload of the UI
npm run ui:dev     # UI only, in a browser (preview bridge, no Rust needed)
```

## Before you open a PR

```sh
npm run verify     # ESLint + Prettier, tsc, Vitest with coverage, Playwright, cargo fmt, clippy -D warnings, cargo test
```

- Logic that does not need a window goes into `crates/mtd-core` with a unit test. `src-tauri` should stay thin.
- Settings changes: add a field with a default, extend `sanitize` / `validate`, and add a migration plus a test if the
  stored shape changes (bump `SCHEMA_VERSION`).
- UI: no `alert` / `confirm` / `prompt` (ESLint fails on them); use the modal and toasts in `ui/src/ui.ts`. Check dark
  and light theme and a narrow window.
- Commits follow [Conventional Commits](https://www.conventionalcommits.org/) (`feat(core): …`, `fix(ui): …`).

## Releasing

1. Update `CHANGELOG.md`, bump the version in `package.json`, `Cargo.toml` (`workspace.package.version`) and
   `ui/package.json`.
2. `git tag vX.Y.Z && git push --tags`. The release workflow builds all three platforms and opens a **draft** release
   with the installers and `SHA256SUMS.txt`.
3. Check the draft, install the Windows build once, publish.
