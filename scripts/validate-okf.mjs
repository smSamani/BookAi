#!/usr/bin/env node
// Lightweight OKF (Open Knowledge Format) bundle validator for AtaProject.
// No external dependencies — parses just enough of the frontmatter to check
// the rules in AGENTS.md / okf/index.md. Not a general YAML parser.

import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { dirname, join, relative, resolve, extname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, "..");
const okfRoot = join(repoRoot, "okf");

const RESERVED_BASENAMES = new Set(["index.md", "log.md"]);

let errors = [];
let warnings = [];

function walk(dir) {
  const entries = readdirSync(dir);
  let files = [];
  for (const entry of entries) {
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) files = files.concat(walk(full));
    else if (extname(entry) === ".md") files.push(full);
  }
  return files;
}

function extractFrontmatter(content, filePath) {
  if (!content.startsWith("---")) return null;
  const end = content.indexOf("\n---", 3);
  if (end === -1) return null;
  return content.slice(3, end).replace(/^\r?\n/, "");
}

// Minimal top-level "key: value" extractor (ignores nested/indented keys
// unless explicitly asked for via `indented`).
function topLevelField(yamlBlock, key) {
  const re = new RegExp(`^${key}:\\s*(.*)$`, "m");
  const match = yamlBlock.match(re);
  if (!match) return undefined;
  return match[1].trim().replace(/^["']|["']$/g, "");
}

// Collect all `resource:` values anywhere in the frontmatter (top-level +
// nested under `sources:`), since that's all we need for path validation.
function allResourceValues(yamlBlock) {
  const re = /resource:\s*(.+)$/gm;
  const values = [];
  let m;
  while ((m = re.exec(yamlBlock))) {
    values.push(m[1].trim().replace(/^["']|["']$/g, ""));
  }
  return values;
}

function checkFrontmatterFile(filePath) {
  const rel = relative(repoRoot, filePath);
  const content = readFileSync(filePath, "utf8");
  const basename = filePath.split("/").pop();
  const isReserved = RESERVED_BASENAMES.has(basename);

  const yaml = extractFrontmatter(content);

  if (isReserved) {
    if (basename === "index.md" && filePath === join(okfRoot, "index.md")) {
      if (!yaml) {
        errors.push(`${rel}: root okf/index.md must declare frontmatter with okf_version.`);
      } else {
        const version = topLevelField(yaml, "okf_version");
        if (!version) errors.push(`${rel}: root okf/index.md is missing okf_version.`);
      }
    }
    // Other index.md/log.md files: frontmatter optional, no `type` required.
    return;
  }

  if (!yaml) {
    errors.push(`${rel}: missing YAML frontmatter (must start with '---' ... '---').`);
    return;
  }

  const type = topLevelField(yaml, "type");
  if (!type) {
    errors.push(`${rel}: frontmatter is missing a non-empty 'type' field.`);
  }

  const status = topLevelField(yaml, "status");
  if (status && !["draft", "stable", "deprecated"].includes(status)) {
    warnings.push(`${rel}: unusual status '${status}' (expected draft|stable|deprecated).`);
  }

  for (const resourceValue of allResourceValues(yaml)) {
    checkResourcePath(resourceValue, filePath, rel);
  }
}

function checkResourcePath(resourceValue, filePath, rel) {
  if (/^https?:\/\//.test(resourceValue)) return; // external, not our concern
  const base = resourceValue.startsWith("/")
    ? join(repoRoot, resourceValue)
    : resolve(dirname(filePath), resourceValue);
  if (!existsSync(base)) {
    errors.push(`${rel}: referenced resource path does not exist: ${resourceValue}`);
  }
}

// ---- Markdown link checker (internal links only) ----
function checkMarkdownLinks(filePath) {
  const rel = relative(repoRoot, filePath);
  const content = readFileSync(filePath, "utf8");
  const linkRe = /\[[^\]]*\]\(([^)]+)\)/g;
  let m;
  while ((m = linkRe.exec(content))) {
    let target = m[1].trim();
    if (/^https?:\/\//.test(target) || target.startsWith("mailto:")) continue;
    // Strip line-number/anchor suffixes like path:line or path#anchor
    const anchorIdx = target.indexOf("#");
    const linePart = anchorIdx === -1 ? target : target.slice(0, anchorIdx);
    const withoutLineNo = linePart.replace(/:\d+$/, "");
    if (!withoutLineNo) continue; // pure anchor link within the same doc
    const resolved = withoutLineNo.startsWith("/")
      ? join(repoRoot, withoutLineNo)
      : resolve(dirname(filePath), withoutLineNo);
    if (!existsSync(resolved)) {
      errors.push(`${rel}: broken link target does not exist: ${target}`);
    }
  }
}

const files = walk(okfRoot);
for (const file of files) {
  checkFrontmatterFile(file);
  checkMarkdownLinks(file);
}

// Also check links from AGENTS.md at repo root.
const agentsPath = join(repoRoot, "AGENTS.md");
if (existsSync(agentsPath)) checkMarkdownLinks(agentsPath);

console.log(`Checked ${files.length} files under okf/ (+ AGENTS.md links).`);

if (warnings.length) {
  console.log(`\n${warnings.length} warning(s):`);
  for (const w of warnings) console.log(`  - ${w}`);
}

if (errors.length) {
  console.log(`\n${errors.length} error(s):`);
  for (const e of errors) console.log(`  - ${e}`);
  process.exit(1);
} else {
  console.log("\nOKF bundle looks valid.");
}
