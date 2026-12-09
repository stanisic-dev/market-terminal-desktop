# 2. Load the published terminal in a frame, not a bundled copy

- Status: accepted
- Date: 2026-12-09

## Context

Two ways to ship the terminal inside the app: bundle its build into the installer, or load the published site.
Bundling works offline but freezes the terminal at the app's release, and every terminal fix would need a new desktop
release. Loading the remote site directly into the main web view would give that page the app's IPC bridge.

## Decision

The main window loads a small local shell page. The shell embeds the terminal URL (default: the published GitHub Pages
build, configurable) in a cross-origin `<iframe>` that fills the window.

## Consequences

- Terminal fixes reach desktop users on the next reload, with no desktop release.
- The remote page gets no IPC: capabilities apply to local pages only, and the frame is a different origin.
- The shell can show its own status bar, offline card and settings around the terminal, which it could not do if the
  web view navigated away to the remote site.
- Offline means offline. The card says so and retries; a bundled fallback copy is on the roadmap.
- The CSP `frame-src` has to allow `https:` (any terminal host) and loopback for local development.
