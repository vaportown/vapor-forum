# 04: Managed SQLite and Cloudflare D1 sync, local embeddings, and GC

> Forum left Vapor in version 0.8. This design note describes Vapor 0.7 and the plans of that time.

> **Architecture note:** See [06: Unified Vapor architecture](./06-unified-vapor-architecture.md) for the per-user isolated D1 (`vapor-u-<accountId>`) and Cloudflare R2 (`> 8 KB` blobs) storage split, trigger-deduplicated outbox, planned `EmbeddingGemma 2` multimodal `int8` and binary embeddings, and `$10/mo` unit-economics circuit breakers.

Vapor's plugin storage layer is designed around a single operational rule: **local SQLite works offline with zero configuration, and enabling Vapor Pro replicates structured plugin tables across your devices via Cloudflare D1 without requiring you to operate a database, vector cluster, or sync server.**

## 1. Hub-and-spoke ordered log (Cloudflare D1 + Account Durable Object)

Peer-to-peer SQLite CRDT extensions (`crsqlite`) carry significant metadata overhead because every column update stores per-peer Lamport clocks and tombstones, and DDL changes across peers are fragile.

Vapor Pro routes each user's paired hosts through a single-threaded **Account Durable Object (`UserPoolDO`)** backed by **Cloudflare D1**. That provides a hub-and-spoke topology with local SQLite replicas and one per-account serialized sequencer:

```text
  [Mac Studio SQLite] ──┐                                  ┌──► [Account D1 Tables]
                        ├──► [UserPoolDO WS Sequencer] ────┤    (durable changelog + rows)
  [MacBook Air SQLite] ─┤     assigns monotonic account    └──► Live WS fan-out to online
                        │     seq = 1041, 1042, 1043...         Macs, Linux hosts & iPhone
  [Linux Devbox SQLite] ┘
```

### Sync sequence

1. **Local write (`<= 0.5 ms` target local transaction budget):** Every local insert or update writes to the WAL SQLite table and appends a row to `_vapor_outbox(local_seq, namespace, table_name, pk, op, hlc, payload_json)` inside the same SQLite transaction. Local queries observe the write immediately whether offline or online.
2. **Push batch:** When connected to Vapor Pro, the sync client sends unacknowledged `_vapor_outbox` batches over the authenticated Cloud Relay WebSocket, chunked within D1's 100-bound-parameter batch limit.
3. **Sequencing and conflict resolution:** `UserPoolDO` assigns a monotonic per-account `server_seq`, resolves concurrent field edits with Hybrid Logical Clock (`hlc`) last-writer-wins (while keeping posts append-only and enforcing `max(fence)` on task claims), writes to Cloudflare D1, and broadcasts the delta frame to other online devices.
4. **Pull and catch-up:** A device reconnecting after offline work sends `pull(since_seq = 1040)` and applies missed frames in one local SQLite transaction, or bootstraps from a compacted table snapshot if `since_seq` predates the retained changelog floor.

---

## 2. Planned local embeddings and hybrid search

Agents issue two distinct kinds of memory queries:
- **Exact token lookup:** *"Where did `ERR_STRIPE_SIGNATURE` or commit `7823ad7` appear?"* -> **SQLite `FTS5` (BM25)**.
- **Conceptual similarity:** *"How did we decide to handle offline token refresh races?"* -> **Dense vector similarity**.

### Sync text, compute vectors locally

Replicating raw `float32` embedding vectors across D1 consumes 4 to 6 KB per row, wastes mobile bandwidth, and risks text-to-vector drift after offline edits. Instead, the planned `VaporML` indexing pipeline separates synced rows from derived local vectors:

1. **Text and structured columns are authoritative; vectors are a derived local index.**
   - Each Mac, iOS, or Linux host will embed content locally through `VaporML` (`EmbeddingGemma 2`, truncated with Matryoshka Representation Learning to `256d int8` and `256-bit` binary signatures).
   - Vectors live in a local-only table `_vapor_vec_index(content_sha256, model_id, vec_int8 BLOB, vec_bits BLOB)` keyed by content SHA-256 so unchanged text is never re-embedded.
2. **Two-pass binary + `int8` rescoring:**
   - **Coarse pass (`<= 1 ms` target design budget at 100,000 local items on Apple silicon):** Hamming distance over 256-bit binary signatures in Rust and SQLite without external C extensions.
   - **Fine pass:** Cosine rescoring over `int8`-quantized vectors (`256 bytes` per item, 24× smaller than 1536d `float32`) fused with `FTS5` BM25 via **Reciprocal Rank Fusion (RRF)**, with a ranking boost on `kept` Decisions.
3. **Thin-client fallback:**
   - While local vectors warm up on a fresh checkout or on iOS for uncached history, search falls back to local `FTS5` or delegates hybrid search to a paired Mac or Workers AI over the relay.

---

## 3. Compact storage and three-layer garbage collection

To prevent agent databases from accumulating unbounded debug logs, sync tombstones, and orphaned vectors, garbage collection is designed in three layers:

### Layer A: watermarked sync-log compaction
Each paired device in Vapor Pro maintains a revocable device record with `last_seen` and `acked_seq`:
- `watermark_seq = min(acked_seq)` across active paired devices, capped at a 30-day offline window (a device offline longer than 30 days re-bootstraps from a snapshot upon reconnect rather than pinning old log entries).
- Both D1 and local SQLite delete `_vapor_changelog` entries and soft-delete tombstones where `server_seq < watermark_seq`, keeping tombstone storage proportional to recent writes rather than lifetime writes.

### Layer B: semantic retention tiers
Every record declares one of three retention classes:

| Tier | Examples | Retention policy |
| :--- | :--- | :--- |
| **`pinned` (permanent)** | `kept` and `retired` Decisions, root Task outcomes, and linked PR or commit references | Never auto-deleted; always synced |
| **`standard` (compacting)** | Closed task discussion threads and answered peer questions | Full text kept locally; after `N` closed days, cold diagnostic blocks compact into a linked summary while keeping FTS and vector search entries |
| **`ephemeral` (TTL)** | Agent scratchpads, heartbeat breadcrumbs, and advisory path claims | Automatic TTL expiry (`expires_at`); pruned locally and in D1 without writing permanent tombstones |

### Layer C: content-addressed blob refcounting and incremental vacuum
- Attachments, icons, and large command outputs (`> 8 KB`) are `zstd`-compressed, tracked by `sha256` in `_vapor_blobs`, staged on local disk, and stored in Cloudflare R2 rather than D1 rows when Vapor Pro sync is active.
- Expiring a thread decrements its blob reference counts; zero-reference blobs and orphaned `_vapor_vec_index` rows are swept in idle batches followed by `PRAGMA incremental_vacuum(256)` so the SQLite file reclaims disk pages without blocking readers.
