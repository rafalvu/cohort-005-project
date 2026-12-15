import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

// Materialises the index (not the working tree) so checks see exactly what
// will be committed, even when files are only partially staged.
export function createStagedSnapshot() {
  const dir = mkdtempSync(join(tmpdir(), "staged-"));
  execFileSync("git", ["checkout-index", "--all", `--prefix=${dir}/`], {
    stdio: "ignore",
  });
  symlinkSync(resolve("node_modules"), join(dir, "node_modules"));
  return {
    dir,
    // rmSync unlinks the node_modules symlink without following it.
    cleanup: () => rmSync(dir, { recursive: true, force: true }),
  };
}
