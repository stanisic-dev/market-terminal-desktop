# Roadmap

## Done (1.0.0)

- Native window around the published market-terminal, URL configurable.
- Reconnect state machine in Rust: unstable vs offline, exponential backoff with jitter, reload on recovery.
- Tray icon with status, show/hide, mini ticker toggle, settings, reconnect now, quit; close-to-tray; single instance.
- Settings on disk via `tauri-plugin-store`, repaired on load, validated on save, schema migration v1 → v2.
- Always-on-top mini ticker on Binance USD-M or Bybit linear public streams, up to six symbols, sparklines.
- Dark / light / system theme, keyboard shortcuts, no native dialogs.
- CI on three operating systems; tag-driven release with `.exe`/`.msi`, `.AppImage`/`.deb`, `.dmg` and `SHA256SUMS.txt`.

## Next (1.1)

- Bundled offline copy of the terminal in replay mode, shown when the host is unreachable for longer than a minute.
- Start at login (`tauri-plugin-autostart`), off by default.
- Remember window size and position for both windows.
- Ticker: Hyperliquid as a third source.

## Later

- Code signing: Windows (Azure Trusted Signing or an OV certificate) and macOS notarisation, so SmartScreen and
  Gatekeeper stop warning.
- Auto-update via `tauri-plugin-updater` with signed update manifests on GitHub Releases.
- Price alerts in the ticker with OS notifications.
- A global shortcut to show / hide the terminal.
