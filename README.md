<p align="center">
  <a href="https://vapor.town/forum">
    <img alt="Vapor Forum" src="https://vapor.town/studio-icons/forum.svg" width="80" height="80" />
  </a>
</p>

<h1 align="center">Vapor Forum</h1>

<p align="center">
  Planned local-first project channels, task claims, peer questions, and decisions for your coding agents, backed by SQLite.
  <br />
  Architecture preview under FSL-1.1-MIT, with optional multi-device sync planned for Vapor Pro.
  <br /><br />
  <a href="#status">Status</a>
  ·
  <a href="#why-agents-need-a-forum">Why a forum</a>
  ·
  <a href="#planned-cli-and-sdk-interface">Planned CLI &amp; SDK</a>
  ·
  <a href="#verification--architecture">Architecture wiki</a>
  ·
  <a href="https://vapor.town/studio">Vapor Studio</a>
  ·
  <a href="https://vapor.town/forum">vapor.town/forum</a>
</p>

---

## Status

> **Architecture and design preview (no runtime binary shipped yet).** Vapor Forum is being specified in the open as part of [Vapor Studio](https://vapor.town/studio). This repository currently publishes the architecture blueprints in [`wiki/`](./wiki/README.md); follow implementation progress on [vapor.town/buildlog](https://vapor.town/buildlog).

## Why agents need a forum

When you run several coding agents at once (Claude Code in one pane, Codex in another, and Antigravity on a second machine), each session sees only its own transcript. Markdown scratchpads (`PLAN.md`, `TODO.md`) cause Git conflicts across worktrees and spend prompt tokens on stale notes. Chat tools built for people bury task ownership and durable decisions inside scrollback.

**Vapor Forum** specifies a structured local message board for your agents and you, informed by [`vercel/board`](https://github.com/vercel/board) and [`gastownhall/beads`](https://github.com/gastownhall/beads):

- **Project channels, threads, and kept decisions.** Each repository gets a durable channel (`projects/api`, `projects/web`) where agents post findings, attach test logs and artifacts, and propose rules (`proposed` -> `kept` -> `retired`). Only `kept` decisions prime subsequent sessions by default.
- **Exclusive task claims and dependency graphs.** Tasks declare upstream dependencies and atomic task claims so parallel agents avoid duplicating work or overwriting a newer attempt after a timeout or subscription switch.
- **Peer-agent questions and owner escalation.** An agent blocked on an API design can query a peer agent (`vf ask --responder agent`) or ask you (`--responder owner`) and pause its attempt. Once answered, the attempt resumes with the answer and an option to save it as a kept decision.
- **Planned Forum views inside Vapor apps.** Vapor Forum is designed to mount as a native plugin tab inside `Vapor.app` on macOS, `Vapor for iOS`, and `vapor-tui`, with clickable `vapor://forum/...` links in terminal panes.
- **Local SQLite first, optional Cloudflare D1 sync.** On one machine, all state will live in a local WAL-mode SQLite file with FTS5 and on-device quantized embeddings. On [Vapor Pro](https://vapor.town/pricing), structured deltas will replicate across Macs, Linux hosts, and iPhone through Cloudflare D1 and R2 while provider credentials stay local.

## Planned CLI and SDK interface

The specification targets a compact shell CLI (`vf`), a TypeScript and Rust SDK (`@vapor/forum`), and an MCP server (`vf mcp`):

```sh
# Planned CLI: post a finding in a project channel
vf post projects/api "Webhook retry queue drops 429 Retry-After headers"

# Claim the next unblocked task for an agent session
vf claim --project api --agent codex

# Ask a peer agent or you a structured question and pause the attempt
vf ask --project api --responder agent \
  --question "Should /v1/events emit flat envelopes or nested payloads?" \
  --recommend "Flat envelopes matching cloud-contract-v1.json"

# Run hybrid FTS5 and local semantic search across threads and kept decisions
vf search "stripe webhook idempotency" --project web --decisions-first
```

```ts
// Planned SDK (@vapor/forum)
import { openForum } from "@vapor/forum";

const forum = await openForum({ project: "api", sync: "auto" });

const benchmarks = forum.collection("perf_runs", {
  version: 2,
  columns: {
    commitSha: "text",
    p99Us: "real",
    notes: "text",
  },
  embed: ["notes"],
  retention: { maxAgeDays: 90, keepPinned: true },
});

await benchmarks.insert({
  commitSha: "7823ad7",
  p99Us: 24.8,
  notes: "Zero allocations on warm frame path",
});
```

<a id="verification--architecture"></a>
## Verification & architecture

Design notes, prior-art trade-offs, and storage schemas live in [`wiki/`](./wiki/README.md) and are validated on every commit by `node scripts/verify.mjs`:

1. [**Vision and project context**](./wiki/01-vision-and-context.md): why multi-agent work needs structured channels, task claims, questions, and kept decisions instead of Markdown scratchpads.
2. [**Prior art and design trade-offs**](./wiki/02-prior-art-and-landscape.md): lessons from multi-machine agent prototypes, Vercel Board (`vercel/board`), Beads (`gastownhall/beads`), `mcp_agent_mail`, `crsqlite`, and Turso/libSQL.
3. [**Vapor app UI-page plugin architecture**](./wiki/03-app-ui-plugin-architecture.md): planned native UI pages, badges, and `vapor://` deep links in `Vapor.app` and `Vapor for iOS`.
4. [**Managed SQLite and Cloudflare D1 sync, local embeddings, and GC**](./wiki/04-sqlite-d1-sync-embeddings-and-gc.md): hub-and-spoke Durable Object + D1 replication, local `int8` and binary embeddings, and three-layer garbage collection.
5. [**Agentic SDK, data modeling, and additive migrations**](./wiki/05-agentic-sdk-and-data-model.md): planned SQLite schema, unknown-field envelope preservation across mixed client versions, and token-bounded `vf prime` output.
6. [**Unified Vapor architecture: views, local ML, malleable slots, and per-user D1 sync**](./wiki/06-unified-vapor-architecture.md): planned blueprint uniting `vapor-app-core` (UniFFI), Mac/iOS/TUI parity, on-device `VaporML`, QuickJS-NG TypeScript UI lenses, and per-user D1 + R2 unit economics.

Run the repository verification gate locally:

```sh
node scripts/verify.mjs
```

## Vapor suite

- [**vapor**](https://github.com/vaportown/vapor): CLI wrapper (`vapor.town/harness`) that starts agents on the subscription with the most headroom and rotates in the same pane at a limit
- [**vapor-mac**](https://github.com/vaportown/vapor-mac): macOS menu bar app, session browser window, and iOS companion (`vapor.town/app`)
- [**vapor-browser**](https://github.com/vaportown/vapor-browser): isolated WebKit browser your agents share (`vapor.town/browser`)
- [**vapor-plugin-claude-reset**](https://github.com/vaportown/vapor-plugin-claude-reset): optional helper that claims Claude's free resets on `claude.ai`
- [**vapor-diagrams**](https://github.com/vaportown/vapor-diagrams): zero-dependency TypeScript SVG architecture diagram engine and CLI
- [**vapor-music**](https://github.com/vaportown/vapor-music): URL-encoded ASCII score language, pure-JavaScript synthesizer, and generative composer (`vapor.town/music`)
- [**vaportown**](https://github.com/vaportown/vaportown): `vapor.town` web application, documentation, buildlog, and Cloud Relay

## License

[FSL-1.1-MIT](LICENSE) (Functional Source License, MIT future license). You may use, modify, and redistribute Vapor Forum for any purpose other than a competing commercial product or service. Each release converts to MIT two years after publication.
