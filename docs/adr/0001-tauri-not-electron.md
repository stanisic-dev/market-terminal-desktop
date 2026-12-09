# 1. Tauri 2 instead of Electron

- Status: accepted
- Date: 2026-12-09

## Context

The terminal is already a finished web app. The desktop version needs a native window, a tray icon, a second small
window, a settings file and installers for Windows, macOS and Linux. Electron does all of that and ships a known
Chromium, at the price of a ~150 MB download and a Node.js main process with full system access.

## Decision

Use Tauri 2: the system web view (WebView2 on Windows, WKWebView on macOS, WebKitGTK on Linux) with a Rust process for
the native parts.

## Consequences

- Installers are a few megabytes and idle memory is a fraction of an Electron app's.
- The native side is Rust, so the reconnect logic and settings handling are tested with `cargo test` like any library.
- Rendering differs slightly per OS (three engines). market-terminal targets evergreen browsers and its Canvas 2D path
  works on all three; I check new UI on WebKitGTK before release.
- Linux builds need the WebKitGTK 4.1 development packages; CI installs them, and the README lists them.
