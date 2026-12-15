import { check, getFileInfo, resolveConfig } from "prettier";

import {
  findOversizedFiles,
  formatOversizedMessage,
  isExempt,
} from "./check-file-tokens.mjs";
import { readStagedFiles } from "./staged-files.mjs";

const startedAt = Date.now();
const BUDGET_MS = 2500;

// Checks the staged blob, not the working tree, so partial staging is exact.
// Stops at the time budget so the hook never exceeds ~3 seconds.
async function checkFormatting(files) {
  const unformatted = [];
  let skipped = 0;
  for (const [index, { path, content }] of files.entries()) {
    if (Date.now() - startedAt > BUDGET_MS) {
      skipped = files.length - index;
      break;
    }
    const info = await getFileInfo(path, { ignorePath: ".prettierignore" });
    if (info.ignored || !info.inferredParser) continue;
    const config = await resolveConfig(path);
    if (
      !(await check(content.toString("utf8"), { ...config, filepath: path }))
    ) {
      unformatted.push(path);
    }
  }
  return { unformatted, skipped };
}

const files = readStagedFiles();
let failed = false;

const oversized = findOversizedFiles(files);
if (oversized.length) {
  failed = true;
  console.error(formatOversizedMessage(oversized));
}

const { unformatted, skipped } = await checkFormatting(
  files.filter(({ path }) => !isExempt(path))
);
if (unformatted.length) {
  failed = true;
  console.error(
    `Prettier formatting issues in staged files:
${unformatted.map((path) => `  - ${path}`).join("\n")}

Run: npx prettier --write <files>, stage the changes, and commit again.
`
  );
}
if (skipped) {
  console.error(
    `Prettier check skipped ${skipped} files to stay within the time budget. Run: npx prettier --check <files>`
  );
}

process.exit(failed ? 1 : 0);
