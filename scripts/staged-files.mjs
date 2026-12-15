import { execFileSync } from "node:child_process";

// Includes deletions and renames, which can break types in untouched files.
export function listChangedPaths() {
  return execFileSync("git", ["diff", "--cached", "--name-only", "-z"], {
    encoding: "utf8",
  })
    .split("\0")
    .filter(Boolean);
}

// Reads the staged blobs with two git processes total, however many files.
export function readStagedFiles(isExempt = () => false) {
  const paths = execFileSync(
    "git",
    [
      "diff",
      "--cached",
      "--no-renames",
      "--name-only",
      "--diff-filter=ACMR",
      "-z",
    ],
    { encoding: "utf8" }
  )
    .split("\0")
    .filter((path) => path && !isExempt(path));
  if (!paths.length) return [];

  const out = execFileSync("git", ["cat-file", "--batch"], {
    input: paths.map((path) => `:${path}\n`).join(""),
    maxBuffer: 512 * 1024 * 1024,
  });
  const files = [];
  let offset = 0;
  for (const path of paths) {
    const eol = out.indexOf(0x0a, offset);
    const size = Number(out.toString("utf8", offset, eol).split(" ")[2]);
    const start = eol + 1;
    files.push({ path, content: out.subarray(start, start + size) });
    offset = start + size + 1;
  }
  return files;
}
