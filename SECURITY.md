# Security policy

## Reporting

Please email **stanisic.dev@gmail.com** with "market-terminal-desktop security" in the subject. Do not open a public
issue for a security problem. I answer within a few days.

## What the app can and cannot do

- It holds **no exchange keys or accounts** and places no orders. It reads public market data only.
- The only file it writes is `settings.json` in its app data folder.
- The terminal page is loaded in a cross-origin frame and has **no access** to the app's commands. Only the two local
  pages bundled with the app (shell and ticker) can call them (`src-tauri/capabilities/default.json`).
- Framed URLs must be `https://` (or `http://` on loopback) without credentials; this is enforced in Rust both when
  settings are loaded and when they are saved.
- The Content-Security-Policy limits scripts to the app bundle and sockets to the two exchange hosts the ticker uses.

## Installers are not code-signed yet

Windows SmartScreen shows "Windows protected your PC — unknown publisher" for the `.exe` / `.msi`, and macOS
Gatekeeper refuses the unsigned `.dmg` until you allow it in _System Settings → Privacy & Security_. Each release
publishes `SHA256SUMS.txt`; compare before you run anything:

```powershell
Get-FileHash .\Market.Terminal_1.0.0_x64-setup.exe -Algorithm SHA256
```

```sh
sha256sum -c SHA256SUMS.txt --ignore-missing
```

## Supported versions

Only the latest release receives fixes.
