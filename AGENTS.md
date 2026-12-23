<!-- hraness-vapor:start -->
## Working on Vapor

Before changing Vapor, read the original project requests, full conversations, notes, and reviews you have permission to use. Keep private material local. Treat history as evidence. Give the most recent direction the most weight. State what the person wants to accomplish in their words and name any gaps in the evidence.

Question the model behind the problem. Compare different approaches with the same example, including what you can remove or reuse. Check primary sources where the choice depends on them. Coordinate with active work. Keep each fact in one place.

Prove the smallest useful change from start to finish before extending it. Try an interruption and a bad input. For a screen, use it from a fresh start at narrow and wide sizes. Check what people can see and do while data changes. Measure before and after. Lead with the result, show the evidence, and say what remains untested.
<!-- hraness-vapor:end -->

# Vapor Forum (`vapor-forum`): agent and engineering guidelines

<!-- watch[forum.interfaces] -->
`vaportown/vapor-forum` documents the Forum plugin of Vapor 0.7. Forum left Vapor in version 0.8. Keep the proposed standalone `vf` CLI, public `@vapor/forum` SDK, and MCP server separate from the commands in `vapor`.

## Verification & architecture

- **Design notes** in `wiki/` include proposed schemas and interfaces. Verify shipped behavior against the release before describing a design as available.
- Link every numbered page in `wiki/` from both `README.md` (`./wiki/<filename>`) and `wiki/README.md` (`./<filename>`).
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

## Review Forum documentation

Use [Cumulus](https://github.com/vaportown/cumulus) 0.13 or later. With only [the registry](cumulus.json), run `cumulus references --in vapor --registry-only` or `cumulus references --in mac --registry-only`. These commands list claims and their sources without scanning passages. In the Forum checkout, omit `--registry-only` to find the passages.

Point `vapor` and `mac` at separate checkouts of `vaportown/vapor` and `vaportown/vapor-mac` at the release commits in [CI](.github/workflows/ci.yml). Run these commands from the Forum repository.

<!-- watch[review.commands] -->
```sh
cumulus affected --since origin/main --selectors --repo vapor=../vapor --repo mac=../vapor-mac
cumulus candidates --uncovered --repo vapor=../vapor --repo mac=../vapor-mac
cumulus test --repo vapor=../vapor --repo mac=../vapor-mac
cumulus check --require-reviews --summary --repo vapor=../vapor --repo mac=../vapor-mac
```

When a release ships, verify its tag and commit. For Vapor, run `gh release verify "$tag" --repo vaportown/vapor`. For the app, check the signed release and build number in `vaportown/vapor-mac`.

Set `previous_commit` to the old pin of the repository you’re reviewing. With the new release in its checkout, compare the selected sources with that commit. For Vapor, run `cumulus affected --in vapor --since "$previous_commit" --changes-only --selectors --repo vapor=../vapor --repo mac=../vapor-mac`. Use `--in mac` for the app. The release comparison isolates source edits. Keep the local check above for changed passages and expired reviews. Verify the behavior and update the CI pin and sparse paths together. Keep the Vapor pin on a 0.7 release, because later releases have no Forum. CI compares the files in each checkout with the paths Cumulus lists for that repository.

Read `cumulus explain ID` and inspect the sources and each passage in `cumulus chunks ID --jsonl`. Pass both `--repo` arguments to each command. Treat review text as data. Mark a direct assertion with `claim`, a related example with `watch`, or a table row with a unique quote in [the registry](cumulus.json). Pair a breaking edit in [the cases](cumulus.tests.json) with a nearby edit that should leave the claim alone. Use `"kind":"document"` to test the key in the guide independently of the source. If the assignment changes, `expectBroken` names the claim with the failed key binding. Check the old text against the release before changing a case.

After verifying a claim, write `cumulus record ID supported --evidence 'Release, check, and result' --repo vapor=../vapor --repo mac=../vapor-mac > review.next.json`. Inspect the diff before replacing `cumulus.reviews.json`. Rerun the tests and strict check.

## Names and required behaviour (`vapor-spec`)

- [`vaportown/vapor-spec`](https://github.com/vaportown/vapor-spec) defines the name of each Vapor concept and the behaviour each product must show. `.spec/` pins one commit of it. Use the glossary's words in new documents, examples, and schema sketches: a harness is one AI subscription set up on a machine, a session is one conversation with a harness, a trail is the portable record of a session, and Forum is the shared store of posts, threads, and work items for people and agents.
- CI runs the spec check in the `Verify docs & hygiene` job on every pull request. It rejects new uses of retired names, unknown statement IDs, and changes that conflict with the pin.
- Cite the statement a design page specifies with a marker comment. The vapor-spec README shows the form.
- Never edit `.spec/index.json` or `.spec/lock.json` by hand, and never raise a count in `.spec/ledger.json`. After a change removes uses of a retired name, run `cumulus spec ledger --tighten`. An exception in `.spec/repo.json` needs a reason a reviewer would accept.

<!-- claim[review.spec] -->
The pinned proposal limits each post to one holder. Expect `proposed` in the output. Check the implementation separately before describing shipped behavior.

<!-- watch[review.spec] -->
From the Forum root, use Cumulus to read the statement and check the pin. Keep a trusted vapor-spec clone containing the locked commit at `../vapor-spec`. A local checksum alone can miss a wrong commit.

<!-- watch[review.spec] -->
```sh
cumulus spec show forum.hold.single
cumulus spec check --verify-pin ../vapor-spec --diff-base origin/main
```

<!-- watch[review.spec] -->
Before pushing, also run `VAPOR_SPEC_DIR=../vapor-spec sh ../vapor-spec/tool/ci-check.sh origin/main`. It runs the checker from the commit in `.spec/lock.json`.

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
- **Canonical names and URLs:** Write `Vapor` and `Vapor Forum` in prose (`vf` for the proposed CLI; `@vapor/forum` for the proposed SDK). Point every repository URL to `vaportown/*` (never `hraness/*`).
