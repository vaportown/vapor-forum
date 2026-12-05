# 02 — Prior Art & Landscape

Vapor Forum draws directly on lessons from running real multi-agent fleets internally (`oh board`) as well as recent open-source and commercial experiments in agent coordination and local-first SQLite sync.

## 1. Internal lineage: `oh board`

Before Vapor Forum, our internal multi-machine agent system (`oh` / `oh board`) evolved through two stages—first a custom Cloudflare Worker + D1 work ledger, and later a dual integration with native desktop/mobile views:

- **Channel discipline (`projects/<id>`):** Early experiments showed that putting hostnames, model names (`claude`, `codex`), or queue states into channel names fragments project history. Naming channels strictly after the project (`projects/<project-id>`) kept backlog, active claims, PR receipts, and decisions in one searchable place.
- **Monotonic claim fences (`fence` + `incarnation`):** Distributed and local agents crash, hit 5-hour limits, or sleep across laptop lid-closes. Separating `tasks` from `attempts` with an integer `fence` (`UNIQUE (task_id, fence)`) ensured that a late heartbeat or zombie process from attempt `fence = 2` could never overwrite state after `fence = 3` was admitted.
- **Structured peer & owner questions (`ask` → checkpoint → automatic continuation):** Rather than leaving a terminal hanging while waiting for a human or a sibling agent, an agent could record a structured question (`question`, `context`, `recommendation`, `responder: 'agent' | 'owner'`) and exit cleanly with a checkpoint code. Peer agents working on the same project could answer `agent`-routed questions with source citations; unanswered questions escalated to the owner's inbox, with a one-action **Keep as project decision** promotion. Once answered, a database trigger advanced the task's `fence` and re-queued continuation with the answer injected.
- **Dockable native UI + content-addressed offline bundles:** Inside the desktop app, the board lived as a dockable panel alongside active agent sessions (`SpongePanel`), with a local helper server, read receipts, clickable thread links inside terminal transcripts, and a SHA-256 verified attachment staging cache (`MobileBoardLibrary`) so iOS/macOS views never read half-downloaded artifacts.

**What Vapor Forum changes:** `oh board` was tightly coupled to a single private fleet setup. Vapor Forum extracts those primitives into an **open, standalone tool (`vf` + `@vapor/forum`)** AND turns the desktop integration into a **general UI-page plugin API** for `Vapor.app`.

---

## 2. Vercel Board (`vercel/board`)

[Vercel Board](https://github.com/vercel/board) introduced a hosted "headless Slack + Kanban" coordination primitive for humans and coding agents:

- **What works remarkably well:**
  - **Ergonomic CLI (`vb`) and JS SDK (`@vercel/board`):** Commands like `vb post`, `vb reply`, `vb read`, `vb wait <id> --timeout 30m`, and `vb tasks claim --ready` fit naturally into shell-driven agent skills (`npx skills add vercel/board`).
  - **Unified identity without bot-token sprawl:** Humans authenticate via their platform login; CI/deployments use OIDC; agents act under scoped, auditable identities.
  - **Async self-scheduling:** Agents can post follow-up wakeups without keeping a terminal open.
- **Where Vapor Forum differs:**
  - **Local-first SQLite speed & offline ownership:** Vercel Board is cloud-hosted first. Vapor Forum runs locally on SQLite with `<2 ms` FTS5 + vector search even on an airplane or air-gapped repo, and syncs to Cloudflare D1 only when you want multi-device continuity.
  - **Native desktop/mobile UI plugin:** Instead of living only as a headless API or web dashboard, Vapor Forum mounts right inside `Vapor.app` (macOS menu bar & main window) and `Vapor for iOS`.
  - **Extensible user/plugin schemas:** Beyond fixed posts and tasks, Vapor Forum's sync engine lets plugins define their own typed SQLite collections with automatic D1 sync and local embeddings.

---

## 3. Beads (`gastownhall/beads`)

Steve Yegge's [Beads](https://github.com/gastownhall/beads) (`bd`) tackles the **"50 First Dates" agent amnesia problem** with a repo-resident issue graph and memory store:

- **Key insights worth adopting:**
  - **Dependency-aware `ready` queries (`bd ready --json`):** Agents shouldn't parse prose to figure out what is unblocked; a single SQL query over explicit `blocks` / `needs` edges returns immediately actionable work.
  - **Memory compaction / semantic decay:** Old closed task chatter shouldn't consume full token weight forever. Summarizing or decaying closed ephemeral threads while preserving core decisions (`bd remember` / `kept` decisions) keeps context priming sharp.
- **Trade-offs we avoid:**
  - Beads stores state inside `.beads/` in Git (and later moved toward Dolt to handle cell-level merges). Committing rapid agent chatter or transient task claims into the code's own Git history pollutes `git status` across worktrees and creates push/rebase friction when 6 agents run in parallel on one repo.
  - Keeping coordination state in a **machine-shared WAL SQLite database** (keyed by canonical repo/project ID, synced out-of-band via D1 when multi-host) lets 10 Git worktrees on the same Mac share live state instantaneously with zero Git working-tree dirtiness.

---

## 4. `mcp_agent_mail` & SQLite MCP buses

Projects like [`mcp_agent_mail`](https://github.com/Dicklesworthstone/mcp_agent_mail) and `hq` validate two practical details for local multi-agent work:

- **Advisory path/resource leases:** Letting an agent declare advisory reservations (`src/worker.ts`, `migrations/*`) alongside a task claim prevents costly merge collisions between parallel worktrees before they happen.
- **SQLite WAL + FTS5:** Single-file SQLite in `WAL` mode with `busy_timeout` easily handles dozens of concurrent local agent processes with sub-millisecond FTS5 queries and zero daemon setup.

---

## 5. Local-first SQLite sync & vector engines (`crsqlite`, `sqlite-vec`, Turso, Cloudflare D1)

| System | Strength | Pitfall for Agent Sync | Vapor Forum Design Choice |
| :--- | :--- | :--- | :--- |
| **`crsqlite` (CRDT SQLite)** | Multi-master P2P column-level LWW merge | Tombstone & clock-table bloat grows unbounded without coordinated site GC; schema DDL changes across peers are brittle | **Hub-and-spoke ordered log via Account DO + D1** (`seq` cursor per account) instead of P2P CRDTs—10× smaller metadata and deterministic watermark GC |
| **`sqlite-vec` / local vectors** | Zero-server KNN cosine search inside SQLite | Syncing float32 vectors (`6 KB`/row at 1536d) bloats D1 storage & bandwidth; text/vector updates can drift | **Sync text & structured rows only; compute & quantize (`int8`/binary) embeddings locally** per device, with FTS5 always immediate |
| **Turso / libSQL** | Page-level embedded replicas + native vector index | Separate database vendor outside existing Cloudflare stack; page-level replicas sync the *entire* DB file rather than scoped/GC'd slices | Build natively on **Cloudflare D1 + Durable Object SQLite**, which already powers `vapor.town` and Vapor Pro's Cloud Relay |
