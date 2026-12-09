# 3. A core crate with no Tauri dependency

- Status: accepted
- Date: 2026-12-09

## Context

Tauri apps tend to put logic straight into `#[tauri::command]` functions. Those only compile with the platform web view
libraries present and are awkward to test, because every test needs a mock app and runtime.

## Decision

Everything that does not need a window lives in `crates/mtd-core`: settings, URL policy, backoff, the connection state
machine, the monitor loop (with the probe function injected), the HTTP probe and a `Controller` that talks to the
outside world through two traits, `KvStore` and `Effects`. `src-tauri` implements those traits and keeps each command
to a few lines.

## Consequences

- `cargo test -p mtd-core` runs on any machine in under a second of test time, including the networked probe tests
  against a local socket.
- The state machine is deterministic: the jitter source is seeded and passed in, time is never read inside it.
- Adding a platform feature means adding an `Effects` method and a recorder line in the tests, not a mocked runtime.
