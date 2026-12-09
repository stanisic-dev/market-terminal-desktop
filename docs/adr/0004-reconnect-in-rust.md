# 4. Reconnect logic lives in a Rust thread, not in the page

- Status: accepted
- Date: 2026-12-09

## Context

The shell has to notice that the terminal host is gone and come back on its own. A `setInterval` in the page would
work, but it stops when the web view is throttled or hidden in the tray, and its state would be lost on every reload of
the page.

## Decision

A dedicated `connection-monitor` thread owns the probe loop and the `Connection` state machine. It reports every step to
the pages as a `connection` event and keeps the latest state for the `connection_state` command. The pages only draw.
One failed health check while online is treated as _unstable_, not _offline_; the second consecutive failure takes the
shell offline with exponential backoff and jitter.

## Consequences

- The tray tooltip and menu show the true state even while the window is hidden.
- A short blip never tears the terminal down; a real outage shows the offline card within two probes.
- Desktops that lost the same network do not retry in lock-step, thanks to ±20 % jitter.
- The web view's own `online` / `offline` events are forwarded as hints that cut the wait short; they are not trusted
  as the source of truth.
