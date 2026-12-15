import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { readStagedFiles } from "./staged-files.mjs";

export const MAX_TOKENS = 5000;
const BYTES_PER_TOKEN = 4;

// Generated or machine-written files are not split by hand.
const EXEMPT = [/(^|\/)package-lock\.json$/, /^drizzle\/meta\//];

export const isExempt = (path) => EXEMPT.some((pattern) => pattern.test(path));

export function estimateTokens(byteLength) {
  return Math.ceil(byteLength / BYTES_PER_TOKEN);
}

function isBinary(buffer) {
  return buffer.subarray(0, 8000).includes(0);
}

export function findOversizedFiles(files) {
  const oversized = [];
  for (const { path, content } of files) {
    if (isExempt(path) || isBinary(content)) continue;
    const tokens = estimateTokens(content.length);
    if (tokens > MAX_TOKENS) oversized.push({ path, tokens });
  }
  return oversized;
}

export function formatOversizedMessage(oversized) {
  const list = oversized
    .map(
      ({ path, tokens }) =>
        `  - ${path}: ~${tokens} tokens (limit ${MAX_TOKENS})`
    )
    .join("\n");
  return `Files over ${MAX_TOKENS} tokens (estimated as bytes / ${BYTES_PER_TOKEN}):
${list}

Large files are hard for agents to read and edit. Split each file before committing:
  1. Read the file and group the code by responsibility (one reason to change per group).
  2. Move each group into its own new file next to the original, named after what it does.
     - React route or component: extract sub-components, hooks and helpers into sibling files.
     - Loader/action logic: move data access and business rules into a module; keep the route thin.
     - Tests: split into one test file per behavior area; share fixtures in a helper file.
     - Seed/data/config: split into one file per domain area (e.g. users, courses, lessons).
     - Markdown: split by heading into separate docs linked from an index.
  3. Keep the original file as the small public entry point that imports and re-exports from the new files.
  4. Keep behavior identical: do not rewrite logic while moving it. Run typecheck and tests afterwards.
  5. Stage the new files together with the shrunken original and commit again.
Do not bypass this check with --no-verify.`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const files = args.length
    ? args.map((path) => ({ path, content: readFileSync(path) }))
    : readStagedFiles(isExempt);
  const oversized = findOversizedFiles(files);
  if (oversized.length) {
    console.error(formatOversizedMessage(oversized));
    process.exit(1);
  }
}
