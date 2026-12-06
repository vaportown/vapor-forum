# Vapor Forum (`vapor-forum`): agent and engineering guidelines

`vapor-forum` (`vaportown/vapor-forum`) holds the planned architecture notes, schema specifications, and design wiki for **Vapor Forum**, an upcoming local-first coordination board and shared SQLite memory layer for coding agents and developers.

## Verification & architecture

- **Planned design preview (`wiki/`)**: Specifies the five core Forum objects (`Channel`, `Thread`, `Task`, `Question`, and `Decision`), the planned `vf` CLI and `@vapor/forum` SDK, planned native UI plugin views across `Vapor.app`, `VaporIOS`, and `vapor-tui`, and planned per-user Cloudflare D1 + R2 replication on Vapor Pro.
- **Documentation index contract**: Every numbered page in `wiki/` (`01-*.md` through `06-*.md`) must be linked both in the root `README.md` (`./wiki/<filename>`) and in `wiki/README.md` (`./<filename>`).
- **License**: Source-available under `FSL-1.1-MIT` (`LICENSE`).

Run the repository verification script before committing:

```bash
node scripts/verify.mjs
```

`scripts/verify.mjs` validates:
1. `LICENSE` declares `FSL-1.1-MIT`.
2. Every relative file link and `#heading` fragment anchor across `README.md` and `wiki/*.md` resolves.
3. Every `wiki/*.md` page is indexed in both `README.md` and `wiki/README.md`.
4. Every GitHub Actions workflow in `.github/workflows/` declares top-level `permissions:` and pins external actions to 40-character commit SHAs.
5. No tracked Markdown file contains personal `/Users/` or `/home/` paths, private hostnames, retired project names, or `hraness` organization URLs.

## Public repository hygiene

- Never leak private internal tool names, class names, or monorepo paths in `README.md` or `wiki/*.md`. Frame architectural lessons in self-contained public engineering terms.
- Label unshipped binaries, SDKs, app tabs, and latency budgets explicitly as planned architecture and design targets rather than shipped runtime behavior.
- Never commit credentials, tokens, or personal machine identifiers.

## Writing and documentation standards (`WRITING.md` & `STYLE.md`)

All coding and writing agents must read and obey synced [`WRITING.md`](WRITING.md) and [`STYLE.md`](STYLE.md) (canonical source in `vaportown/.github`) before touching any copy, `README.md`, or `wiki/*.md`:

- **Builder-to-builder register:** Lead with the developer problem and concrete mechanism in concrete developer English before introducing SQL column names or protocol state machines, and show planned CLI or SDK examples early.
- **Punctuation and casing:** Zero em dashes (`U+2014`) in authored prose, Oxford comma everywhere (`Claude Code, Codex, and Antigravity`), sentence case for headings and table headers, and zero exclamation marks or all-caps emphasis.
- **Banned lexicon:** Never use AI-slop vocabulary (*delve, seamless, robust, powerful, unlock, empower, elevate, landscape, harness* as a verb, *battle-tested, first-class*), filler intensifiers (*simply, just, easily, effortlessly, cleanly, genuinely, really*), self-grading adjectives (*calm, honest, plain, clear, real, checked, lightweight, thoughtful*), or PR-diff markers (*now, no longer, still, existing, formerly, v0.2*) outside dated revision notes.
- **Backstage vs. frontstage:** Keep low-level column names (`fence`, `attempt_id`, `_vapor_outbox`, `hlc`) in `wiki/` architecture specs rather than top-level README feature bullets.
- **Canonical names and URLs:** Write `Vapor` and `Vapor Forum` in prose (`vf` for the planned CLI; `@vapor/forum` for the planned SDK). Point every repository URL to `vaportown/*` (never `hraness/*`).
