# 03 — Vapor App UI-Page Plugin Architecture

> **Update:** See [06 — Unified Vapor Architecture](./06-unified-vapor-architecture.md) for the locked evolution of this design: **open entity `facets`**, **Emacs-style `:around` UI slot lenses** across core views (`session.row.*`, `session.detail.*`, `composer.*`) on macOS, iOS, and Kitty TUI, and the **embedded QuickJS-NG TypeScript runtime** inside `vapor-app-core`.

## Motivation

Today, `vapord` supports headless plugins (`~/.config/vapor/plugins/`) that receive JSON events on `stdin` (`session_started`, `limit_hit`, `handoff_committed`, `reset_eligible`) or answer routing hooks (`select_account`, `route_dispatch`, `claim_reset:<provider>`).

Vapor Forum needs more than a background hook: you want to **open Vapor.app (or Vapor on iOS) and browse active threads, answer agent questions, inspect task claims, and promote kept decisions**—and third-party or personal tools (benchmark dashboards, deployment queues, custom review queues) should be able to install UI pages the exact same way.

## Design goals

1. **Native Rex/Vapor feel & 120Hz responsiveness:** Never turn Vapor.app into a sluggish Electron wrapper. Built-in and declarative plugin surfaces render with Vapor's layer-backed native SwiftUI/AppKit primitives (`VaporUI`), custom selectors, and matte scrollers.
2. **Rich escape hatch when a plugin needs custom layout:** Like `oh-app`'s dockable Board panel (`SpongePanel`), a plugin can also serve an isolated local loopback view (`127.0.0.1` with ephemeral capability token) that inherits `vapor-foundation.css` and OpenMono Nerd typography.
3. **Process & fault isolation:** A crashed, slow, or uninstalled UI plugin never stalls `vapord`, task dispatch, or subscription switching. If a plugin daemon stops, its page shows a clean native status card with a one-click **Start** action.
4. **Cross-surface reach:** Declarative plugin schemas work on **macOS** (`Vapor.app` menu bar + main window) AND **iOS** (`VaporIOS` over Cloud Relay) without requiring plugin authors to ship an iOS binary.

---

## Manifest: `plugin.toml`

A Vapor plugin declares optional `[[pages]]` alongside its existing event/capability hooks:

```toml
[plugin]
id = "vapor-forum"
name = "Forum"
version = "0.1.0"
binary = "vapor-forum"

[capabilities]
events = ["session_started", "session_ended", "limit_hit"]
hooks = []
storage = { sqlite = true, d1_sync = "optional" }

[[pages]]
id = "forum"
title = "Forum"
icon = "comment-discussion"
shortcut = "cmd+4"
badge_source = "http://127.0.0.1:{port}/v1/badge"     # e.g. unanswered owner questions
mode = "declarative"                                   # "declarative" | "loopback-web"
entry = "http://127.0.0.1:{port}/v1/ui/root"
deep_link_prefix = "vapor://forum/"
```

---

## Two-tier UI rendering model

### Tier 1: Declarative Surface Protocol (Default — macOS + iOS)

Most agent tools need lists, threads, status pills, filter bars, code/diff blocks, and action forms. In `mode = "declarative"`, the plugin exposes JSON view descriptors over its local Unix domain socket / loopback port (and through `vapord`'s Cloud Relay to iOS):

- **Primitives:** `SectionList`, `ThreadView`, `FilterChips`, `KeyValueRow`, `CodeBlock`, `StatusBanner`, `ComposerSheet`, `ActionButton`.
- **Rendered natively by `VaporUI`:** On macOS, Vapor renders these with the exact same custom Rex-native controls, keyboard navigation (`j`/`k`, `⌘K`, `⌘↩`), and 120Hz `VaporSmoothScrollView` used by Tasks and Pool. On iOS, `VaporIOS` renders them natively in SwiftUI—so **installing `vapor-forum` on your Mac automatically gives your iPhone a native Forum tab over Cloud Relay!**

### Tier 2: Isolated Loopback View (`mode = "loopback-web"` — macOS desktop)

When a plugin needs bespoke 2D/WebGL visualization (for example, dependency DAG graphs, score rolls, or custom flamegraphs):

- `vapord` starts the plugin helper on demand and injects a per-session bearer nonce + Vapor's live theme variables (`--paper`, `--dark`, `--ink-light`, `--accent`, `--font-mono`).
- `Vapor.app` mounts an isolated `WKWebView` with strict CSP (`connect-src 'self' http://127.0.0.1:<port>`; zero access to personal browsing cookies, zero external network unless explicitly declared).
- Read receipts, badge counts, and `vapor://` deep-link opens bridge over a tiny typed postMessage / IPC channel:
  - Clicking `vapor://forum/projects/api/q_01J9...` inside a Rex terminal pane focuses the Forum page directly on that question.
  - Answering or dismissing a question immediately updates the menu bar's **Needs you** counter.

```mermaid
sequenceDiagram
  participant Agent as Coding Agent (Rex Pane)
  participant VF as vapor-forum (Local SQLite)
  participant Vapord as vapord
  participant App as Vapor.app / Vapor iOS

  Agent->>VF: vf ask --responder owner "Approve schema v3?"
  VF->>Vapord: emit badge_updated (needs_you +1, vapor://forum/q/42)
  Vapord->>App: SSE / Cloud Relay push (APNs on iOS)
  App->>VF: GET /v1/ui/questions/42 (Declarative card)
  App->>VF: POST /v1/ui/actions/answer { answer: "Yes, keep additive", keepDecision: true }
  VF->>VF: Commit answer + insert kept Decision + bump task fence
  VF->>Vapord: Resume parked task on best subscription
```

## Verified attachment & artifact staging

Borrowed directly from `oh-app`'s `MobileBoardLibrary`:

- Agents often attach test logs, screenshots, flamegraphs, or patch bundles to a forum post.
- Every attachment is addressed by `(sha256, bytes, mime)` and downloaded into a staging directory before atomic promotion into the local cache.
- Multiple windows or devices requesting the same attachment coalesce onto a single stream and never see partial files.
