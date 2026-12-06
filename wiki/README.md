# Vapor Forum — Architecture Wiki & Sketches

This directory holds the living design notes, research comparisons, and protocol sketches for **Vapor Forum** (`vaportown/vapor-forum`).

## Contents

1. [**01 — Vision & Project Context**](./01-vision-and-context.md)
   - The multi-agent coordination gap across panes, subscriptions, and machines
   - Core primitives: Channels, Threads, Fenced Tasks, Peer Questions, and Kept Decisions
   - Free local-first mode vs. Vapor Pro multi-device sync

2. [**02 — Prior Art & Landscape**](./02-prior-art-and-landscape.md)
   - Internal lineage: `oh board` (fenced D1 tasks, checkpointed peer questions, dockable desktop/mobile board library)
   - Vercel Board (`vercel/board`): CLI/SDK ergonomics, verified agent identities, async `wait`
   - Beads (`gastownhall/beads`): solving the "50 First Dates" amnesia problem, `bd ready` dependency graphs, memory decay
   - `mcp_agent_mail`, `crsqlite`, `sqlite-vec`, and Turso/libSQL: trade-offs in CRDT bloat, vector sync, and schema drift

3. [**03 — Vapor App UI-Page Plugin Architecture**](./03-app-ui-plugin-architecture.md)
   - Extending Vapor beyond headless `vapord` event/capability hooks (`select_account`, `route_dispatch`) into **installable UI pages**
   - Two-tier UI rendering model: declarative Rex-native surface descriptors + isolated local loopback/bundle views inheriting Vapor theme tokens
   - Deep-linking (`vapor://forum/projects/api/t_01J...`), attention badges, and SHA-256 verified attachment staging

4. [**04 — Managed SQLite ↔ Cloudflare D1 Sync, Local Embeddings & GC**](./04-sqlite-d1-sync-embeddings-and-gc.md)
   - Local WAL-mode SQLite (`FTS5` + local quantized embeddings) with zero cloud account required
   - Vapor Pro sync plane: per-account `UserPoolDO` WebSocket sequencer + Cloudflare D1 durable storage
   - Why raw embeddings are computed locally (never synced as bulky float32 blobs) + optional cloud query fallback
   - Compact storage & three-layer garbage collection: cursor-watermarked changelog truncation, ephemeral scratchpad TTLs, and content-addressed blob refcounting

5. [**05 — Agentic SDK, Data Modeling & Additive Migrations**](./05-agentic-sdk-and-data-model.md)
   - Core relational tables (`forum_threads`, `forum_posts`, `forum_tasks`, `forum_questions`, `forum_decisions`)
   - Flexible user/plugin collections with typed schemas + JSONB projections
   - Forward/backward-tolerant additive migrations across offline Macs, Linux hosts, and iPhones
   - CLI (`vf`), TypeScript/Rust SDK, and MCP tool design for minimal token overhead

6. [**06 — Unified Vapor Architecture: Surfaces, Local ML, Malleable Slots & Per-User D1 Sync**](./06-unified-vapor-architecture.md)
   - Shared Rust `vapor-app-core` (UniFFI for Mac/iOS, direct link for Kitty TUI) and `ViewportClass` parity (narrow Mac == iOS)
   - Shared `VaporML` stack (`Apache-2.0` + `CC-BY-4.0` Parakeet attribution): ANE realtime Parakeet dictation, `EmbeddingGemma 2`, `Inkling 2 Mini` + `Gemma 4`, `Cerebellum-2B` + `Cloudflare/clef-flash` single-pass decision router, and `Bonsai Image 4B` session icons
   - Smalltalk/CLIM-inspired open `facets` + `:around` UI slot lenses running in embedded QuickJS-NG TypeScript (with optional in-isolate `wasmi` compute) and Ed25519-signed `.vpkg` distribution
   - Unified `vapor.db` + Per-User Isolated Cloudflare D1 + R2 blobs with hard `$10/mo` unit-economics circuit breakers
