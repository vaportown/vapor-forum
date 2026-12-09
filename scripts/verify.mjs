#!/usr/bin/env node
// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT

import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const license = readFileSync(resolve(root, "LICENSE"), "utf8");
assert.match(license, /FSL-1\.1-MIT/, "LICENSE must declare FSL-1.1-MIT");

function githubHeadingSlug(rawHeading) {
  return rawHeading
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/&amp;/gi, "")
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    .replace(/\s+/g, "-");
}

function collectAnchors(markdown) {
  const slugs = new Set();
  const counts = new Map();
  let inFence = false;
  for (const line of markdown.split(/\r?\n/)) {
    if (/^```/.test(line.trim())) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const h = line.match(/^#{1,6}\s+(.+?)\s*$/);
    if (h) {
      const base = githubHeadingSlug(h[1]);
      const seen = counts.get(base) ?? 0;
      counts.set(base, seen + 1);
      slugs.add(seen === 0 ? base : `${base}-${seen}`);
    }
    for (const idMatch of line.matchAll(/\bid=["']([^"']+)["']/g)) {
      slugs.add(idMatch[1]);
    }
  }
  return slugs;
}

const wikiDir = resolve(root, "wiki");
const wikiDocs = readdirSync(wikiDir)
  .filter((f) => f.endsWith(".md"))
  .sort();

const markdownFiles = [
  resolve(root, "README.md"),
  ...wikiDocs.map((f) => resolve(wikiDir, f)),
];

const anchorsByFile = new Map(
  markdownFiles.map((file) => [file, collectAnchors(readFileSync(file, "utf8"))]),
);

const mdLinkRe = /!?\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
const htmlHrefRe = /<(?:a|source|img)\b[^>]*?\b(?:href|src|srcset)=["']([^"']+)["']/gi;

for (const file of markdownFiles) {
  const body = readFileSync(file, "utf8");
  assert.ok(body.trim().length > 80, `${file} must not be empty`);

  const rawTargets = [
    ...[...body.matchAll(mdLinkRe)].map((m) => m[1]),
    ...[...body.matchAll(htmlHrefRe)].map((m) => m[1].split(/\s+/)[0]),
  ];

  for (const rawTarget of rawTargets) {
    if (
      rawTarget.startsWith("https://") ||
      rawTarget.startsWith("http://") ||
      rawTarget.startsWith("mailto:") ||
      rawTarget.startsWith("vapor://")
    ) {
      continue;
    }
    const [pathPart, fragment] = rawTarget.split("#", 2);
    const resolvedFile = pathPart ? resolve(dirname(file), pathPart) : file;
    assert.ok(
      existsSync(resolvedFile),
      `Broken relative link in ${relative(root, file)}: ${rawTarget}`,
    );
    if (fragment && anchorsByFile.has(resolvedFile)) {
      assert.ok(
        anchorsByFile.get(resolvedFile).has(fragment),
        `Broken #${fragment} anchor in ${relative(root, file)} -> ${relative(root, resolvedFile)}`,
      );
    }
  }
}

// Ensure every numbered wiki page is indexed in both README.md and wiki/README.md
const rootReadme = readFileSync(resolve(root, "README.md"), "utf8");
const wikiReadme = readFileSync(resolve(wikiDir, "README.md"), "utf8");
for (const doc of wikiDocs) {
  if (doc === "README.md") continue;
  assert.ok(
    rootReadme.includes(`./wiki/${doc}`),
    `README.md must link to ./wiki/${doc}`,
  );
  assert.ok(
    wikiReadme.includes(`./${doc}`),
    `wiki/README.md must link to ./${doc}`,
  );
}

// Verify GitHub Actions workflow pinning and explicit permissions
const workflowDir = resolve(root, ".github", "workflows");
for (const wfName of readdirSync(workflowDir).filter((f) => /\.ya?ml$/.test(f))) {
  const wfPath = resolve(workflowDir, wfName);
  const wfText = readFileSync(wfPath, "utf8");
  assert.match(wfText, /^permissions:/m, `${wfName} must declare top-level permissions:`);
  for (const line of wfText.split(/\r?\n/)) {
    const uses = line.match(/^\s*-?\s*uses:\s*([^\s#]+)/);
    if (!uses) continue;
    const ref = uses[1];
    if (ref.startsWith("./") || ref.startsWith("vaportown/.github/")) continue;
    assert.match(
      ref,
      /^[^@]+@[0-9a-f]{40}$/,
      `${wfName} uses unpinned action '${ref}' (must be 40-char commit SHA)`,
    );
  }
}

// Public repository hygiene scan across tracked text files (excluding verify.mjs itself and LICENSE)
const forbiddenPatterns = [
  { re: /\/Users\/[A-Za-z0-9._-]+/, label: "local macOS /Users/ path" },
  { re: /\/home\/(?!runner\b)[A-Za-z0-9._-]+/, label: "local Linux /home/ path" },
  { re: /\b(?:HRANESS1|HRA2|hra3)\b/i, label: "private workstation/relay hostname" },
  { re: /\b(?:System[\s-]One|systemone|Algal|GhostGet|Soulscrape|PeopleBlade)\b/i, label: "retired internal project name" },
  { re: /github\.com\/hraness\/|\bhraness\/vapor/i, label: "stale hraness org reference" },
];

for (const file of markdownFiles) {
  const text = readFileSync(file, "utf8");
  for (const { re, label } of forbiddenPatterns) {
    assert.doesNotMatch(
      text,
      re,
      `Forbidden ${label} found in ${relative(root, file)}`,
    );
  }
}

console.log(
  `verify OK (${markdownFiles.length} Markdown documents, anchors, workflows, hygiene, and FSL-1.1-MIT license checked).`,
);
