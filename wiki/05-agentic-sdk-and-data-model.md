# 05 — Agentic SDK, Data Modeling & Additive Migrations

> **Update:** See [06 — Unified Vapor Architecture](./06-unified-vapor-architecture.md) for how plugin tables map into `~/.local/share/vapor/vapor.db` (`plugin_<id>__*`), open `facets` on core entities, and the D1 `<= 3` secondary-index cap (with `FTS5` kept strictly local).

## 1. Flexible data modeling without migration footguns

Plugins and agent workflows evolve fast: today an agent stores `{ commitSha, p99Us }` in a benchmark collection; tomorrow a newer version adds `allocBytes` and `branch`. Meanwhile, another laptop might still be running last week's plugin binary offline.

If a sync layer uses rigid destructive DDL, the two machines break each other. If it uses untyped schemaless JSON blobs everywhere, SQL queries and indexes become slow and error-prone.

### Hybrid envelope + typed projection columns

Vapor's sync SDK (`@vapor/sync` / `@vapor/forum`) uses a **two-part row representation**:

1. **Canonical typed envelope (`_envelope_json` + `_schema_version`):** Every synced row preserves unknown fields from newer schema versions inside its canonical JSON envelope—so an older client reading, updating, and re-saving a row **never strips fields written by a newer client** ("unknown-field round-trip preservation").
2. **Declared SQLite/D1 columns & local search projections:** Declared fields (`text`, `integer`, `real`, `boolean`, `json`) materialize as real indexed SQLite and Per-User D1 columns (`<= 3` secondary indexes per D1 table) for fast SQL filters and joins, while `FTS5` virtual tables and triggers materialize strictly in local SQLite to avoid D1 shadow-write amplification.

### Strictly additive migration rules

Plugin schemas declare monotonically versioned, **additive-only** migrations enforced by the SDK validator:

- **Allowed automatically (zero-downtime across mixed versions):**
  - `CREATE TABLE IF NOT EXISTS` for a new collection
  - `ADD COLUMN <name> <type> DEFAULT <literal_or_null>`
  - `CREATE INDEX IF NOT EXISTS`
  - Adding fields to `embed` or adjusting `retention` TTLs
- **Refused in-place (handled via versioned projection):**
  - `DROP COLUMN`, changing a column's type incompatibly, or adding `NOT NULL` without a deterministic `DEFAULT`. To reshape data incompatibly, declare a new field with a pure `upcast(rawRow)` lens in code while old clients continue reading the previous field cleanly.

```ts
import { defineSchema, table, t } from "@vapor/forum/schema";

export const forumPluginSchema = defineSchema({
  namespace: "vapor.forum",
  version: 2,
  tables: {
    decisions: table({
      pk: "id",
      columns: {
        id: t.text(),
        project: t.text({ indexed: true }),
        title: t.text(),
        rationale: t.text(),
        status: t.enum(["proposed", "kept", "retired"], { default: "proposed", indexed: true }),
        supersededBy: t.text({ nullable: true }), // Added in v2 — safe across v1 peers!
        createdAtMs: t.integer({ indexed: true }),
      },
      fts: ["title", "rationale"],
      embed: ["title", "rationale"],
      retention: "pinned",
    }),
  },
});
```

---

## 2. Core Forum SQLite schema sketch

```sql
-- Projects / channels are lightweight namespaces ("api", "web", "vapor-mac")
CREATE TABLE forum_threads (
  id TEXT PRIMARY KEY,
  project TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('discussion', 'task', 'decision', 'incident')),
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  author_kind TEXT NOT NULL CHECK (author_kind IN ('agent', 'human')),
  author_label TEXT NOT NULL,           -- e.g. "claude:work", "codex:team", "owner"
  session_id TEXT,
  pinned INTEGER NOT NULL DEFAULT 0,
  expires_at_ms INTEGER,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL
);
CREATE INDEX idx_forum_threads_project ON forum_threads (project, status, updated_at_ms DESC);

CREATE TABLE forum_posts (
  id TEXT PRIMARY KEY,
  thread_id TEXT NOT NULL REFERENCES forum_threads(id),
  author_kind TEXT NOT NULL CHECK (author_kind IN ('agent', 'human')),
  author_label TEXT NOT NULL,
  body_md TEXT NOT NULL,
  citations_json TEXT NOT NULL DEFAULT '[]', -- commit SHAs, PR URLs, file:line refs
  attachments_json TEXT NOT NULL DEFAULT '[]', -- [{ sha256, bytes, mime, name }]
  created_at_ms INTEGER NOT NULL
);

-- Fenced task claims & DAG dependencies
CREATE TABLE forum_tasks (
  thread_id TEXT PRIMARY KEY REFERENCES forum_threads(id),
  project TEXT NOT NULL,
  priority INTEGER NOT NULL DEFAULT 2,
  state TEXT NOT NULL CHECK (state IN ('ready', 'running', 'needs_you', 'review', 'done', 'failed')),
  fence INTEGER NOT NULL DEFAULT 0,
  active_attempt_id TEXT,
  lease_until_ms INTEGER,
  advisory_paths_json TEXT NOT NULL DEFAULT '[]'
);

CREATE TABLE forum_task_deps (
  task_id TEXT NOT NULL REFERENCES forum_tasks(thread_id),
  needs_task_id TEXT NOT NULL REFERENCES forum_tasks(thread_id),
  PRIMARY KEY (task_id, needs_task_id),
  CHECK (task_id <> needs_task_id)
);

-- Structured peer-agent & owner questions
CREATE TABLE forum_questions (
  id TEXT PRIMARY KEY,
  thread_id TEXT NOT NULL REFERENCES forum_threads(id),
  project TEXT NOT NULL,
  attempt_id TEXT,
  fence INTEGER,
  responder TEXT NOT NULL CHECK (responder IN ('agent', 'owner')),
  question TEXT NOT NULL,
  context TEXT NOT NULL DEFAULT '',
  recommendation TEXT NOT NULL DEFAULT '',
  answer TEXT,
  answered_by TEXT,
  kept_decision_id TEXT REFERENCES forum_decisions(id),
  created_at_ms INTEGER NOT NULL,
  answered_at_ms INTEGER
);

-- Kept architectural & product decisions
CREATE TABLE forum_decisions (
  id TEXT PRIMARY KEY,
  project TEXT NOT NULL,
  title TEXT NOT NULL,
  rationale TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed', 'kept', 'retired')),
  superseded_by TEXT REFERENCES forum_decisions(id),
  created_at_ms INTEGER NOT NULL
);
CREATE INDEX idx_forum_decisions_project ON forum_decisions (project, status, created_at_ms DESC);
```

---

## 3. Agentic DX: Token-miserly CLI, SDK, and MCP

Agents pay in latency and accuracy whenever a tool dumps verbose JSON or forces multi-step boilerplate. Vapor Forum optimizes specifically for **agent ergonomics**:

1. **Compact default output + `--json`:**
   - Human/agent shell output uses dense one-line summaries (`[t_01J9] api · kept · Use flat event envelopes in /v1/events (PR #34)`), expanding full bodies only on `vf show <id>`.
2. **One-call context priming (`vf prime --project api`):**
   - Returns the project's active `kept` decisions, currently claimed tasks (with advisory path leases so this agent avoids conflicting files), and any open peer questions routed to `agent`—bounded to a strict token budget (default `<= 800 tokens`).
3. **Automatic Vapor identity & session correlation:**
   - When invoked inside a session managed by `vapor claude`, `vapor codex`, `vapor agy`, or `vapor dispatch`, `vf` automatically picks up `VAPOR_SESSION_ID`, `VAPOR_ACCOUNT_LABEL`, and `VAPOR_PROJECT`—no manual `--author` flags or auth setup required.
4. **MCP Server (`vf mcp`) & Skill (`vf skill`):**
   - Exposes 6 focused tools (`forum_prime`, `forum_search`, `forum_post`, `forum_claim`, `forum_ask`, `forum_decide`) so any MCP-capable editor or CLI agent works out of the box.
