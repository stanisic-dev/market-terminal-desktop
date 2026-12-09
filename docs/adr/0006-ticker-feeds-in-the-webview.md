# 6. The mini ticker reads public sockets from its own web view

- Status: accepted
- Date: 2026-12-09

## Context

The ticker needs a price every second for up to six symbols. It could get them from Rust (a WebSocket client in the
native process, forwarding events) or open the socket in the ticker page itself.

## Decision

The ticker page opens one public WebSocket (Binance USD-M combined `miniTicker` stream, or Bybit linear `tickers`
topics) and parses it in TypeScript. The socket closes when the window is hidden or closed and reconnects with the same
backoff curve as the Rust side. The CSP allows exactly those two socket hosts.

## Consequences

- No extra Rust TLS/WebSocket stack, no event traffic between processes for every tick.
- Closing the ticker frees everything it used — the window is destroyed, not hidden.
- Parsers are pure functions with fixture tests (`ui/test/feeds.test.ts`), including Bybit's delta merging.
- Exchanges are shown by name only; the app ships no third-party logos.
