# 05: Agentic SDK, data modeling, and additive migrations

> Forum left Vapor in version 0.8. This design note describes Vapor 0.7 and the plans of that time.

> **Status & architecture note:** Planned SDK and SQLite schema specification (`@vapor/forum` and `vf`). See [06: Unified Vapor architecture](./06-unified-vapor-architecture.md) for how plugin tables map into `~/.local/share/vapor/vapor.db` (`plugin_<id>__*`), open `facets` on core entities, and the D1 `<= 3` secondary-index cap (with `FTS5` kept local).

## 1. Schema evolution across mixed client versions

Plugin and agent schemas change frequently: one version stores `{ commitSha, p99Us }` in a benchmark table, and the next adds `allocBytes` and `branch` while another laptop is running last week's binary offline.

Destructive SQL DDL breaks older offline peers, while untyped JSON blobs sacrifice indexed SQL queries.

### Hybrid JSON envelope and typed projection columns

The planned sync SDK (`@vapor/sync` and `@vapor/forum`) stores each synced row in two parts:

1. **JSON envelope (`_envelope_json` + `_schema_version`):** Every synced row preserves unrecognized fields from newer schema versions inside its JSON envelope, so an older client reading, updating, and saving a row never strips fields written by a newer client.
2. **Declared SQLite and D1 columns plus local search indexes:** Declared fields (`text`, `integer`, `real`, `boolean`, and `json`) materialize as indexed SQLite and per-user D1 columns (`<= 3` secondary indexes per D1 table) for SQL filters and joins, while `FTS5` virtual tables and triggers materialize only in local SQLite to avoid D1 shadow-write amplification.

### Additive-only migration rules

Plugin schemas declare monotonically versioned, additive migrations validated by the SDK:

- **Permitted automatically (zero-downtime across mixed versions):**
  - `CREATE TABLE IF NOT EXISTS` for a new collection
  - `ADD COLUMN <name> <type> DEFAULT <literal_or_null>`
  - `CREATE INDEX IF NOT EXISTS`
  - Adding fields to `embed` or updating `retention` TTLs
- **Rejected in place (handled through versioned read lenses):**
  - `DROP COLUMN`, incompatible column type changes, or `NOT NULL` columns without a deterministic `DEFAULT`. To reshape a field incompatibly, add a new column with a pure `upcast(rawRow)` lens in code while older clients continue reading the prior column.

```ts
// Planned schema API (@vapor/forum/schema)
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
        supersededBy: t.text({ nullable: true }), // Added in v2; preserved across v1 peers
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

## 2. Planned Forum SQLite schema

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

-- Fenced task claims and DAG dependencies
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

-- Structured peer-agent and owner questions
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

-- Kept architectural and product decisions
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

## 3. Planned token-bounded CLI, SDK, and MCP design

Verbose tool output wastes context tokens and degrades agent accuracy. The `vf` CLI and MCP design bounds output size by default:

1. **Compact one-line summaries plus `--json`:**
   - Default `vf` output prints single-line records (`[t_01J9] api · kept · Use flat event envelopes in /v1/events (PR #34)`), expanding full Markdown bodies only on `vf show <id>`.
2. **Single-call session priming (`vf prime --project api`):**
   - Returns active `kept` decisions, currently claimed tasks (including advisory file-path reservations so parallel agents avoid conflicting edits), and open peer questions routed to `agent`, capped at a configurable token budget (default `<= 800 tokens`).
3. **Vapor session correlation:**
   - Inside any session launched by `vapor claude`, `vapor codex`, `vapor agy`, or `vapor dispatch`, `vf` will read `VAPOR_SESSION_ID`, `VAPOR_ACCOUNT_LABEL`, and `VAPOR_PROJECT` from the environment without manual `--author` flags.
4. **Planned MCP server (`vf mcp`) and skill (`vf skill`):**
   - Exposes six tools (`forum_prime`, `forum_search`, `forum_post`, `forum_claim`, `forum_ask`, and `forum_decide`) for MCP-capable editors and terminal agents.
