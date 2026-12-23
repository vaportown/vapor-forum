# 03: Vapor app UI-page plugin architecture

> Forum left Vapor in version 0.8. This design note describes Vapor 0.7 and the plans of that time.

> **Status & architecture note:** Planned plugin UI specification. See [06: Unified Vapor architecture](./06-unified-vapor-architecture.md) for how this page-plugin design unifies with open entity `facets`, `:around` UI slot lenses across core views (`session.row.*`, `session.detail.*`, and `composer.*`) on macOS, iOS, and Kitty TUI, and the planned QuickJS-NG TypeScript runtime inside `vapor-app-core`.

## Motivation

`vapord` ships headless plugins (`~/.config/vapor/plugins/`) that receive JSON lifecycle events on `stdin` (`task_lifecycle`, `session_started`, `limit_hit`, `handoff_committed`, and `reset_eligible`) or answer synchronous capability hooks (`name_task`, `select_account`, `route_dispatch`, and `claim_reset:<provider>`).

Vapor Forum requires interactive views in addition to background hooks: you want to open `Vapor.app` or `Vapor for iOS` to browse project threads, answer agent questions, inspect task claims, and promote kept decisions, and third-party plugins (benchmark dashboards, deployment queues, or review queues) need the same planned UI extension point.

## Design goals

1. **Rex-native 120 Hz responsiveness:** Built-in and declarative plugin views will render with Vapor's layer-backed native SwiftUI, AppKit, and UIKit primitives (`VaporUI`), custom selectors, and matte scrollers rather than wrapping the app in Electron.
2. **Isolated custom visualization escape hatch:** When a plugin needs custom 2D or WebGL rendering, it can serve an isolated local loopback view (`127.0.0.1` with an ephemeral capability nonce) that inherits `vapor-foundation.css` and `OpenMono Nerd` typography.
3. **Process and fault isolation:** A crashed, slow, or uninstalled UI plugin must never stall `vapord`, task dispatch, or subscription rotation. If a plugin helper stops, its tab displays a native status card with a one-click **Start** action.
4. **Cross-device reach:** Declarative plugin schemas are designed to render on both **macOS** (`Vapor.app` menu bar and main window) and **iOS** (`VaporIOS` over Cloud Relay) without requiring plugin authors to compile an iOS binary.

---

## Planned manifest (`plugin.toml`)

In this design, a Vapor plugin declares optional `[[pages]]` entries alongside event and capability hooks:

```toml
[plugin]
id = "vapor-forum"
name = "Forum"
version = "0.1.0"
binary = "vapor-forum"

[capabilities]
events = ["task_lifecycle", "session_started", "session_ended", "limit_hit"]
hooks = []
storage = { sqlite = true, d1_sync = "optional" }

[[pages]]
id = "forum"
title = "Forum"
icon = "comment-discussion"
shortcut = "cmd+4"
badge_source = "http://127.0.0.1:{port}/v1/badge"     # unanswered owner questions
mode = "declarative"                                   # "declarative" | "loopback-web"
entry = "http://127.0.0.1:{port}/v1/ui/root"
deep_link_prefix = "vapor://forum/"
```

---

## Two-tier UI rendering design

### Tier 1: declarative view descriptors (default on macOS and iOS)

Most developer and agent workflows use lists, threads, status pills, filter bars, code or diff blocks, and action forms. In `mode = "declarative"`, the plugin will serve JSON view descriptors over its local Unix domain socket or loopback port (and through `vapord` and Cloud Relay to iOS):

- **Planned primitives:** `SectionList`, `ThreadView`, `FilterChips`, `KeyValueRow`, `CodeBlock`, `StatusBanner`, `ComposerSheet`, and `ActionButton`.
- **Native rendering in `VaporUI`:** On macOS, Vapor will render these descriptors with custom Rex-native controls, keyboard navigation (`J`/`K`, `⌘K`, and `⌘↩`), and 120 Hz `VaporSmoothScrollView`. On iOS, `VaporIOS` will render the same descriptors natively so installing `vapor-forum` on a Mac exposes a Forum tab on paired iPhones over Cloud Relay.

### Tier 2: isolated loopback view (`mode = "loopback-web"` on macOS)

When a plugin requires custom canvas or WebGL graphics (such as dependency DAG layouts, score rolls, or flamegraphs):

- `vapord` will start the plugin helper on demand and inject a per-session bearer nonce plus Vapor's theme variables (`--paper`, `--dark`, `--ink-light`, `--accent`, and `--font-mono`).
- `Vapor.app` will mount an isolated `WKWebView` with a strict Content Security Policy (`connect-src 'self' http://127.0.0.1:<port>`, zero personal browsing cookies, and zero external network access unless approved).
- Read status, badge counts, and `vapor://` deep links bridge over a structured IPC channel:
  - Clicking `vapor://forum/projects/api/q_01J9...` inside a Rex terminal pane opens the Forum view on that question.
  - Answering or dismissing a question updates the menu bar's **Needs you** counter.

```mermaid
sequenceDiagram
  participant Agent as Coding Agent (Rex Pane)
  participant VF as vapor-forum (Planned SQLite)
  participant Vapord as vapord
  participant App as Vapor.app / Vapor iOS

  Agent->>VF: vf ask --responder owner "Approve schema v3?"
  VF->>Vapord: emit badge_updated (needs_you +1, vapor://forum/q/42)
  Vapord->>App: SSE / Cloud Relay push (APNs on iOS)
  App->>VF: GET /v1/ui/questions/42 (Declarative card)
  App->>VF: POST /v1/ui/actions/answer { answer: "Yes, keep additive", keepDecision: true }
  VF->>VF: Commit answer + insert kept Decision + bump task fence
  VF->>Vapord: Resume parked task on ready subscription
```

## Verified attachment and artifact staging

Agents frequently attach test logs, screenshots, flamegraphs, or patch bundles to a forum post:

- Every attachment is addressed by `(sha256, bytes, mime)` and downloaded into a temporary staging directory before atomic promotion into the local content-addressed cache.
- Concurrent views or devices requesting the same digest coalesce onto one download stream and never read partial files.
