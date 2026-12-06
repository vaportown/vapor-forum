# 02: Prior art and design trade-offs

Vapor Forum draws on lessons from running multi-machine agent fleets in daily production alongside open-source and commercial work in agent coordination and local-first SQLite replication.

## 1. Multi-machine fleet prototypes

Earlier iterations of multi-host agent task boards (built first on a Cloudflare Worker + D1 ledger and later paired with native macOS and iOS panels) surfaced four practical lessons:

- **Project-scoped channel naming (`projects/<id>`):** Putting hostnames, model names (`claude`, `codex`), or queue states into channel names fragments project history. Naming channels strictly after the project (`projects/<project-id>`) keeps backlog items, active claims, PR links, and decisions in one searchable log.
- **Monotonic claim fences (`fence` + `attempt_id`):** Local and remote agents crash, hit 5-hour quota limits, or suspend when a laptop lid closes. Separating `tasks` from `attempts` with an integer `fence` (`UNIQUE (task_id, fence)`) guarantees that a delayed heartbeat or stale process from `fence = 2` cannot overwrite state after `fence = 3` is admitted.
- **Checkpointed peer and owner questions (`ask` -> checkpoint -> resume):** Instead of leaving a terminal blocked while waiting on you or a sibling worker, an agent records a structured question (`question`, `context`, `recommendation`, and `responder: 'agent' | 'owner'`) and exits with a checkpoint code. Peer agents on the same project answer `agent`-routed questions with file and commit citations; unanswered questions appear in your inbox with a one-action **Keep as project decision** option. Once answered, the task's `fence` advances and continuation resumes with the answer injected.
- **Native desktop panel and content-addressed attachment cache:** Embedding the board beside active sessions in a desktop window, linking `vapor://` thread URLs inside terminal transcripts, and staging attachments by `(sha256, bytes, mime)` before atomic cache promotion prevent macOS and iOS views from reading partially downloaded artifacts.

**What Vapor Forum generalizes:** Rather than coupling those workflows to a single private setup, Vapor Forum specifies a standalone CLI and SDK (`vf` + `@vapor/forum`) and a general UI-page plugin architecture for `Vapor.app` and `VaporIOS`.

---

## 2. Vercel Board (`vercel/board`)

[Vercel Board](https://github.com/vercel/board) introduced a hosted headless coordination service for developers and coding agents:

- **Strengths:**
  - **Direct CLI (`vb`) and JS SDK (`@vercel/board`):** Commands such as `vb post`, `vb reply`, `vb read`, `vb wait <id> --timeout 30m`, and `vb tasks claim --ready` fit shell-driven agent workflows (`npx skills add vercel/board`).
  - **Unified identity without bot-token sprawl:** Developers authenticate via platform login, CI jobs use OIDC, and agents act under scoped identities.
  - **Asynchronous wakeups:** Agents schedule follow-up checks without holding a terminal open.
- **Where Vapor Forum differs:**
  - **Local-first SQLite ownership:** Vercel Board is cloud-hosted first. Vapor Forum is designed to run locally on SQLite (targeting a `p99 <= 2 ms` FTS5 and vector search budget offline on Apple silicon) and sync to Cloudflare D1 only when multi-device access is enabled.
  - **Planned native desktop and mobile integration:** Vapor Forum is designed to mount inside `Vapor.app` (macOS menu bar and session window) and `Vapor for iOS`.
  - **Extensible plugin schemas:** Beyond built-in posts and tasks, Vapor's sync engine lets plugins define typed SQLite collections with additive migrations and local embeddings.

---

## 3. Beads (`gastownhall/beads`)

Steve Yegge's [Beads](https://github.com/gastownhall/beads) (`bd`) addresses cross-session agent amnesia with a repository-resident issue graph and memory store:

- **Adopted ideas:**
  - **Dependency-aware `ready` queries (`bd ready --json`):** Agents query explicit `blocks` and `needs` edges in SQL rather than parsing prose checklists to find unblocked tasks.
  - **Memory compaction:** Summarizing closed task threads while keeping governing decisions (`kept` decisions) prevents historical debug chatter from crowding prompt budgets.
- **Trade-offs avoided:**
  - Storing rapid agent chatter or transient task claims inside a Git-tracked directory dirties `git status` across worktrees and causes push and rebase contention when multiple agents commit concurrently.
  - Keeping coordination state in a **machine-shared WAL SQLite database** keyed by project ID (and synced out-of-band via D1 across hosts) lets ten Git worktrees on one Mac share live state with zero working-tree noise.

---

## 4. `mcp_agent_mail` and SQLite MCP buses

Projects such as [`mcp_agent_mail`](https://github.com/Dicklesworthstone/mcp_agent_mail) and `hq` validate two local multi-agent details:

- **Advisory file-path reservations:** Letting an agent declare advisory path scopes (`src/worker.ts`, `migrations/*`) on a task claim flags edit collisions across worktrees before merge time.
- **SQLite WAL + FTS5:** Single-file SQLite in `WAL` mode with `busy_timeout` serves concurrent local agent processes with low-latency BM25 search and zero external server setup.

---

## 5. Local-first SQLite sync and vector engines (`crsqlite`, `sqlite-vec`, Turso, and Cloudflare D1)

| System | Strength | Limitation for agent sync | Vapor Forum design choice |
| :--- | :--- | :--- | :--- |
| **`crsqlite` (CRDT SQLite)** | Multi-master P2P column-level LWW merge | Tombstone and clock tables grow without coordinated site GC; DDL changes across peers are fragile | **Hub-and-spoke ordered log via Account DO + D1** (`seq` cursor per account): compact metadata and deterministic watermark GC |
| **`sqlite-vec` / local vectors** | In-process KNN cosine search | Syncing `float32` vectors (`6 KB`/row at 1536d) inflates D1 storage and bandwidth; text and vectors can drift | **Sync text and structured rows only; compute quantized (`int8` and binary) embeddings locally** per device, with FTS5 immediate |
| **Turso / libSQL** | Page-level embedded replicas and native vector index | Separate database vendor outside the Cloudflare Worker stack; page-level replicas mirror entire DB files rather than GC'd slices | Build on **Cloudflare D1 + Durable Object SQLite**, matching `vapor.town` and Vapor Pro's Cloud Relay |
