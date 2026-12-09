# Architecture

market-terminal-desktop is a thin native shell around a web app that already works on its own. The rule I kept while
building it: **the shell never touches market data on behalf of the terminal** — the terminal page keeps its own
sockets, replay and storage. The shell adds what a browser tab cannot: a tray icon, a window that survives the network
going away, settings that live on disk, and a small always-on-top price window.

```mermaid
flowchart LR
  subgraph Rust["Rust process"]
    direction TB
    core["mtd-core (plain Rust)<br/>Settings · URL policy · Backoff<br/>Connection state machine · Monitor loop<br/>Controller · HTTP probe"]
    app["src-tauri<br/>commands · effects · tray"]
    store[("settings.json<br/>tauri-plugin-store")]
    mon(["monitor thread"])
    app --> core
    core <--> store
    mon -- "probe(url)" --> net((terminal host))
    mon -- "Step" --> app
  end
  subgraph Main["Main window (local page)"]
    shell["shell.ts<br/>status pill · offline card · settings dialog"]
    frame["iframe → market-terminal<br/>(remote, no IPC)"]
    shell --- frame
  end
  subgraph Ticker["Ticker window (local page)"]
    tk["ticker.ts<br/>rows · sparklines"]
  end
  app -- "events: connection · settings ·<br/>reload-terminal · open-settings" --> shell
  app -- "events: settings" --> tk
  shell -- "invoke: get/save_settings, retry_now,<br/>set_ticker, network_changed" --> app
  tk -- "invoke: set_ticker, set_ticker_on_top" --> app
  tk -- "public WebSocket" --> ex((Binance USD-M /<br/>Bybit linear))
  frame -- "its own sockets" --> ex
  tray{{"tray icon + menu"}} --> app
```

## Pieces

| piece       | where                                | job                                                                                                                                                                                                                                                                                                                                   |
| ----------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mtd-core`  | `crates/mtd-core`                    | Everything that can be decided without a window: the settings model and its repair, which URLs may be framed, symbol normalisation, backoff, the reconnect state machine, the monitor loop, the HTTP probe and the controller that turns a settings change into effects. No Tauri dependency; `cargo test -p mtd-core` runs anywhere. |
| Tauri layer | `src-tauri`                          | Implements `KvStore` with `tauri-plugin-store`, `Effects` with real windows and events, the tray menu, the commands, close-to-tray and single-instance.                                                                                                                                                                               |
| Shell page  | `ui/index.html`, `ui/src/shell.ts`   | Title bar, status pill, the terminal `<iframe>`, the checking / offline overlays and the settings dialog.                                                                                                                                                                                                                             |
| Ticker page | `ui/ticker.html`, `ui/src/ticker.ts` | 320 px window with one row per symbol: price, 24 h change, a 3-minute sparkline. Owns one exchange socket.                                                                                                                                                                                                                            |

## Data flow: losing and regaining the network

1. The monitor thread probes the terminal URL (GET, 8 s timeout, redirects followed; any status below 500 counts as
   reachable) every `healthIntervalSecs` while online.
2. One failure moves the machine to **Unstable**: the terminal stays on screen, a small amber banner appears and the
   probe repeats after 3 s. This absorbs a single dropped request without a flash.
3. A second failure moves it to **Offline** with exponential backoff (1 s → 2 s → … → 60 s, ±20 % jitter). The shell
   hides the frame and shows the offline card with a countdown bar and _Retry now_.
4. The web view's `online` / `offline` events and the tray's _Reconnect now_ cut the wait short.
5. The first success after Offline emits `reload-terminal`; the shell reloads the frame, because the page inside may
   have given up on its own sockets in the meantime.

Every transition is a unit test in `crates/mtd-core/src/connection.rs` and `monitor.rs`.

## Data flow: changing a setting

`save_settings` → `Controller::save` → `Settings::validate` (field errors go back to the dialog and nothing is
written) → `store::save` → effects for what actually changed: `MonitorCmd::Reset(url)` for a new terminal URL,
`MonitorCmd::Interval` for a new health interval, open / close / pin the ticker window, then a `settings` event to
every window so the shell and the ticker re-theme and the ticker re-subscribes.

## Security boundaries

- The two local pages are the only content with IPC (`capabilities/default.json`, `local: true`). The terminal runs in
  a cross-origin frame and cannot call a single command.
- Framed URLs: `https://` anywhere, `http://` only on loopback, no credentials in the URL. Checked in Rust on load and
  on save.
- The CSP allows sockets only to the two exchange hosts the ticker uses; scripts only from the app bundle.
- The app has no exchange keys, no accounts and writes nothing but its own settings file.

## Release

`release.yml` builds on `windows-latest` (NSIS `.exe` + `.msi`), `ubuntu-22.04` (`.AppImage` + `.deb`) and
`macos-latest` (universal `.dmg`) with `tauri-action`, attaches them to a draft GitHub Release and publishes a
`SHA256SUMS.txt` computed over every asset.
