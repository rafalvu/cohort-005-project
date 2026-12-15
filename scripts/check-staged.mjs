import { join } from "node:path";

import {
  findOversizedFiles,
  formatOversizedMessage,
  isExempt,
} from "./check-file-tokens.mjs";
import { killAll, run } from "./run-child.mjs";
import { createStagedSnapshot } from "./staged-snapshot.mjs";
import { listChangedPaths, readStagedFiles } from "./staged-files.mjs";

// Hard ceiling for all checks together, leaving headroom under the 3s target.
const BUDGET_MS = 2800;

const root = process.cwd();
const BIOME = join(root, "node_modules/@biomejs/biome/bin/biome");
const TSC = join(root, "node_modules/@typescript/native/bin/tsc");
const REACT_ROUTER = join(root, "node_modules/@react-router/dev/bin.cjs");

const AFFECTS_TYPES =
  /(\.(ts|tsx|mts|cts)$|(^|\/)tsconfig[^/]*\.json$|(^|\/)package\.json$|^react-router\.config\.ts$)/;

async function checkFormatting(snapshotDir, files) {
  const paths = files.map(({ path }) => path).filter((path) => !isExempt(path));
  if (!paths.length) return { ok: true };
  const result = await run(
    process.execPath,
    [
      BIOME,
      "format",
      "--vcs-enabled=false",
      "--files-ignore-unknown=true",
      "--colors=off",
      "--reporter=summary",
      ...paths,
    ],
    { cwd: snapshotDir }
  );
  if (result.ok) return result;
  return {
    ok: false,
    output: `Biome formatting issues in staged files:\n${result.output}\n\nRun: npx biome format --write <files>, stage the changes, and commit again.`,
  };
}

// Route types are generated, so they are regenerated in the snapshot first.
async function checkTypes(snapshotDir) {
  const typegen = await run(process.execPath, [REACT_ROUTER, "typegen"], {
    cwd: snapshotDir,
  });
  if (!typegen.ok) {
    return {
      ok: false,
      output: `react-router typegen failed:\n${typegen.output}`,
    };
  }
  const tsc = await run(process.execPath, [TSC], { cwd: snapshotDir });
  return tsc.ok
    ? tsc
    : {
        ok: false,
        output: `Type errors in the staged changes:\n${tsc.output}`,
      };
}

const startedAt = Date.now();
const changedPaths = listChangedPaths();
if (!changedPaths.length) process.exit(0);

const files = readStagedFiles();
const oversized = findOversizedFiles(files);
const needsTypes = changedPaths.some((path) => AFFECTS_TYPES.test(path));

const snapshot = createStagedSnapshot();
let timedOut = false;
const timer = setTimeout(() => {
  timedOut = true;
  killAll();
}, BUDGET_MS);

const [formatting, types] = await Promise.all([
  checkFormatting(snapshot.dir, files),
  needsTypes ? checkTypes(snapshot.dir) : { ok: true },
]);
clearTimeout(timer);
snapshot.cleanup();

let failed = false;
const fail = (message) => {
  failed = true;
  console.error(`${message}\n`);
};

if (oversized.length) fail(formatOversizedMessage(oversized));
if (timedOut) {
  fail(
    `Pre-commit checks exceeded the ${BUDGET_MS}ms budget and were stopped. Run \`npm run typecheck\` and \`npx biome format <files>\` directly, or commit again once the machine is idle.`
  );
} else {
  if (!formatting.ok) fail(formatting.output);
  if (!types.ok) fail(types.output);
}

if (process.env.CHECK_STAGED_TIMING) {
  console.error(`check-staged: ${Date.now() - startedAt}ms`);
}
process.exit(failed ? 1 : 0);
