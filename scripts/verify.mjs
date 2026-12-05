#!/usr/bin/env node
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

const root = process.cwd();
const license = readFileSync(resolve(root, "LICENSE"), "utf8");
assert.match(license, /FSL-1\.1-MIT/, "LICENSE must declare FSL-1.1-MIT");

const markdownFiles = [
  resolve(root, "README.md"),
  ...readdirSync(resolve(root, "wiki"))
    .filter((f) => f.endsWith(".md"))
    .map((f) => resolve(root, "wiki", f)),
];

const relativeLinkRe = /\[[^\]]+\]\((\.[^)#?]+)(?:#[^)]+)?\)/g;
for (const file of markdownFiles) {
  const body = readFileSync(file, "utf8");
  assert.ok(body.trim().length > 80, `${file} must not be empty`);
  for (const match of body.matchAll(relativeLinkRe)) {
    const target = resolve(dirname(file), match[1]);
    assert.ok(existsSync(target), `Broken relative link in ${file}: ${match[1]}`);
  }
}

console.log(`verify OK (${markdownFiles.length} Markdown documents and FSL-1.1-MIT license checked).`);
