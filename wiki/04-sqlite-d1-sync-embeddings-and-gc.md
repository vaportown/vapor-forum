# 04 — Managed SQLite ↔ Cloudflare D1 Sync, Local Embeddings & GC

> **Update:** See [06 — Unified Vapor Architecture](./06-unified-vapor-architecture.md) for the locked Per-User Isolated D1 (`vapor-u-<accountId>`) + Cloudflare R2 (`> 8 KB` blobs) topology, trigger-deduplicated outbox, `EmbeddingGemma 2` multimodal `int8`/binary embeddings, and `$10/mo` unit-economics circuit breakers.

A central goal of Vapor Forum—and of Vapor's plugin data layer as a whole—is that **local SQLite works immediately with zero setup, and flipping on Vapor Pro syncs your plugin's SQLite data across every device via Cloudflare D1 without you operating a database, vector cluster, or sync server.**

## 1. Architecture: Hub-and-spoke ordered log (D1 + Account Durable Object)

Peer-to-peer SQLite CRDT extensions (`crsqlite`) pay a heavy tax: every column mutation writes tombstones and Lamport clocks per peer site, and schema migrations across peers are fragile.

Vapor Pro *already* routes each user's machines through a single-threaded **Account Durable Object (`UserPoolDO`)** backed by **Cloudflare D1**. That gives us a much cleaner sync topology: **local SQLite replicas + one per-account serialized sequencer**:

```text
  [Mac Studio SQLite] ──┐                                  ┌──► [Account D1 Tables]
                        ├──► [UserPoolDO WS Sequencer] ────┤    (durable changelog + rows)
  [MacBook Air SQLite] ─┤     assigns monotonic account    └──► Live WS fan-out to online
                        │     seq = 1041, 1042, 1043...         Macs, Linux hosts & iPhone
  [Linux Devbox SQLite] ┘
```

### How sync works step by step

1. **Local write (<0.5 ms):** Every local insert/update writes to the local WAL SQLite table AND appends a compact row to `_vapor_outbox(local_seq, namespace, table_name, pk, op, hlc, payload_json)` in the **same SQLite transaction**. Local queries see the write immediately, offline or online.
2. **Push batch:** When online with Vapor Pro, the sync client sends unacknowledged `_vapor_outbox` batches over the existing authenticated Cloud Relay WebSocket (chunked within D1's 100-bound-parameter batch safety limit).
3. **Sequencing & conflict resolution:** `UserPoolDO` assigns a strictly monotonic per-account `server_seq`, applies Hybrid Logical Clock (`hlc`) LWW at the **changed-field level** (while preserving append-only semantics for posts, events, and monotonic `max(fence)` for task claims), persists to Cloudflare D1, and broadcasts the delta frame to other connected devices.
4. **Pull & catch-up:** Any device reconnecting after hours or days sends `pull(since_seq = 1040)` and applies missed frames in a single local SQLite transaction—or downloads a compressed snapshot if its `since_seq` predates the compacted log floor.

---

## 2. Local embeddings & hybrid search across agents and devices

Agents constantly ask two kinds of memory questions:
- **Exact:** *"Where did we see `ERR_STRIPE_SIGNATURE` or commit `7823ad7`?"* → **SQLite `FTS5` (BM25)** excels here.
- **Conceptual:** *"How did we decide to handle offline token refresh races?"* → **Dense vector similarity** excels here.

### Crucial rule: Sync text, compute vectors locally

Syncing raw `float32` embedding vectors across D1 wastes 4–6 KB per row, burns bandwidth on mobile, and creates text-vs-vector drift if two devices edit a row offline. Instead:

1. **Text & metadata are authoritative; vectors are a derived local index.**
   - Every Mac/iOS/Linux host embeds content locally via `VaporML` (`EmbeddingGemma 2` truncated via Matryoshka Representation Learning to `256d int8` + `256-bit` binary signatures).
   - Vectors are stored locally in a sidecar table `_vapor_vec_index(content_sha256, model_id, vec_int8 BLOB, vec_bits BLOB)` indexed by content SHA-256 so unchanged text or media is never re-embedded.
2. **Matryoshka `int8` + binary rescoring:**
   - Coarse pass: Hamming distance over 256-bit binary signatures scans 100,000 local items in `<1 ms` in pure SQLite/Rust without fragile native SQLite extensions.
   - Fine pass: Exact cosine rescoring over `int8`-quantized vectors (`256 bytes`/item—24× smaller than 1536d `float32`!) fused with `FTS5` BM25 via **Reciprocal Rank Fusion (RRF)**, plus a rank boost for `kept` Decisions.
3. **Thin clients (iPhone / fresh checkout):**
   - While local vectors warm up—or on iOS when querying uncached history—search falls back seamlessly to local `FTS5` or delegates hybrid query execution to a connected Mac / Workers AI on the relay.

---

## 3. Compact storage & three-layer garbage collection

Without explicit lifecycle rules, agent databases fill up with stale debug dumps, dead sync tombstones, and orphaned vectors. Vapor Forum builds garbage collection into the storage engine from day one:

### Layer A — Epoch-watermarked sync log compaction (Zero tombstone bloat)
Each paired device in Vapor Pro already has a revocable device record (`devices` table with `last_seen`). Each device reports its durable `acked_seq`:
- Let `watermark_seq = min(acked_seq)` across active paired devices (with an automatic 30-day lease cap: a device offline >30 days simply re-bootstraps from a clean table snapshot on reconnect instead of holding back compaction forever).
- Both D1 and local SQLite periodically delete `_vapor_changelog` and soft-delete tombstones where `server_seq < watermark_seq`. Tombstone overhead stays `O(recent writes)`, never `O(lifetime writes)`.

### Layer B — Semantic retention tiers (Keep the wisdom, prune the scratchpad)
Every record belongs to one of three explicit retention classes:

| Tier | Examples | Retention Policy |
| :--- | :--- | :--- |
| **`pinned` (Permanent)** | `kept` & `retired` Decisions, root Task outcomes, linked PR/commit receipts | Never auto-deleted; always synced |
| **`standard` (Compacting)** | Closed task discussion threads, answered peer questions | Full text kept locally; after `N` days closed, cold raw diagnostic blocks compact into a linked summary while keeping FTS/vector searchability |
| **`ephemeral` (TTL)** | Agent scratchpads, heartbeat breadcrumbs, transient path leases | Automatic TTL expiration (`expires_at`); pruned locally and in D1 without generating permanent tombstones |

### Layer C — Content-addressed blob refcounting & incremental vacuum
- Attachments, icons, and large command outputs (`> 8 KB`) are zstd-compressed, tracked by `sha256` in `_vapor_blobs`, staged locally on disk, and offloaded to Cloudflare R2 (rather than D1 rows) when Vapor Pro sync is active.
- Dropping expired threads decrements blob refcounts; zero-ref blobs and orphaned `_vapor_vec_index` rows are swept in bounded idle batches followed by `PRAGMA incremental_vacuum(256)` so the `.db` file actually shrinks on disk without locking active readers.
