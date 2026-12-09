# Milestones

The machine-readable version of this file is `tools/gh-bootstrap.json`; it is used to create the labels, milestones and
issues on GitHub.

## v1.1 — Works offline

| #   | issue                                                                        | labels               |
| --- | ---------------------------------------------------------------------------- | -------------------- |
| 1   | Bundle a replay-mode copy of the terminal and show it after a minute offline | `shell`, `offline`   |
| 2   | Show "offline copy" clearly in the status pill and switch back on recovery   | `shell`, `ui`        |
| 3   | Remember size and position of the main and ticker windows                    | `native`             |
| 4   | Start at login (off by default) via tauri-plugin-autostart                   | `native`, `settings` |

## v1.2 — Ticker

| #   | issue                                             | labels                   |
| --- | ------------------------------------------------- | ------------------------ |
| 5   | Hyperliquid as a third ticker source              | `ticker`                 |
| 6   | Price alerts with OS notifications                | `ticker`, `native`       |
| 7   | Drag to reorder symbols in the settings chip list | `ui`, `good first issue` |

## v2.0 — Trusted installers

| #   | issue                                                      | labels              |
| --- | ---------------------------------------------------------- | ------------------- |
| 8   | Sign the Windows installers (Azure Trusted Signing)        | `release`           |
| 9   | Notarise the macOS build                                   | `release`           |
| 10  | Auto-update with tauri-plugin-updater and signed manifests | `release`, `native` |
