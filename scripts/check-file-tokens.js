// Fails when a file is too big for an agent to read and edit in one go.
// Tokens are estimated as bytes / 4, which is close enough for code.
// A file already over the limit at HEAD may be edited as long as it does not
// grow: the limit is a ratchet, so a small fix never forces a split.
// Usage: node scripts/check-file-tokens.js [file...]
// With no files, it checks everything that differs from HEAD.

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const MAX_TOKENS = 5000;
const BYTES_PER_TOKEN = 4;

// Generated files that nobody edits by hand, and workflow files, which
// GitHub reads as one file each and which cannot be split.
const IGNORED = [
  /(^|\/)package-lock\.json$/,
  /^drizzle\//,
  /^\.github\/workflows\/[^/]+\.yml$/,
];

const isBinary = (contents) => contents.subarray(0, 8000).includes(0);

const git = (...args) => {
  try {
    return execFileSync("git", args, {
      encoding: "buffer",
      maxBuffer: 64 * 1024 * 1024,
      stdio: ["ignore", "pipe", "ignore"],
    });
  } catch {
    return null;
  }
};

const changedFiles = () =>
  [
    git("diff", "--name-only", "--diff-filter=d", "HEAD"),
    git("ls-files", "--others", "--exclude-standard"),
  ]
    .flatMap((output) => (output ? output.toString().split("\n") : []))
    .filter(Boolean);

const tokensAtHead = (file) => {
  const contents = git("show", `HEAD:${file}`);
  return contents ? Math.ceil(contents.length / BYTES_PER_TOKEN) : 0;
};

const args = process.argv.slice(2);

const oversized = (args.length > 0 ? args : changedFiles())
  .map((file) => file.replaceAll("\\", "/").replace(`${process.cwd()}/`, ""))
  .filter((file) => !IGNORED.some((pattern) => pattern.test(file)))
  .map((file) => ({ file, contents: readFileSync(file) }))
  .filter(({ contents }) => !isBinary(contents))
  .map(({ file, contents }) => ({
    file,
    tokens: Math.ceil(contents.length / BYTES_PER_TOKEN),
  }))
  .filter(({ tokens }) => tokens > MAX_TOKENS)
  .map(({ file, tokens }) => ({ file, tokens, before: tokensAtHead(file) }))
  .filter(({ tokens, before }) => tokens > before);

if (oversized.length > 0) {
  console.error(
    `These files are over ${MAX_TOKENS} tokens (bytes / 4) and grew:\n`
  );
  for (const { file, tokens, before } of oversized) {
    console.error(`  ${file}: ~${tokens} tokens (was ~${before})`);
  }
  console.error(`
Split each file before you commit. Do not delete code or squash it onto fewer
lines to get under the limit.

How to split:
- Find the seams. Look for groups of functions, components, or tests that
  change together and share little with the rest of the file.
- Route modules (app/routes/*): keep the loader, action, and page component in
  the route file. Move the business logic into a module in app/modules/ and
  sub-components into their own files in app/components/.
- Logic that is already in a module (app/modules/<name>/): split it into more
  files under lib/. Keep the entry points (index.ts, index.server.ts) small. Do
  not add a barrel file. See app/modules/README.md.
- Tests: split by the behaviour under test, one file per area (for example
  <name>.refunds.test.ts, <name>.permissions.test.ts). Move shared fixtures
  into a fixtures file in the same tests/ folder.
- Scripts and seed data: move large data literals into their own files and
  import them.

When you are done, run \`npm run check\` and commit again.`);
  process.exit(1);
}
