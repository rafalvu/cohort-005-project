# TypeScript 7 and the three-second pre-commit budget

Investigated and benchmarked 2026-11-24. There is room for native TypeScript checking and module boundaries alongside the current staged formatting checks. Syntax-only ESLint also fits the measured batches, but reduces the margin near the existing 2.5-second worker deadline. Production hooks and project dependencies were left unchanged.

## Measurements

Measured on this macOS ARM64 machine with Node 24.22.3, installed TypeScript 5.9.3, and an isolated installation of TypeScript 7.0.2. Commands invoke tool entry points directly, avoiding npm startup. Each isolated check has three samples; combined snapshot runs have five samples for ten files and three for fifty. These are local observations, including first invocations, not cold-boot measurements or a guarantee for slower machines. No incremental compiler cache was enabled.

| Check                                          | Median | Observed range |
| ---------------------------------------------- | -----: | -------------: |
| Existing hook, 1 staged TS/TSX file            | 0.20 s |    0.20–0.21 s |
| Existing hook, 10 files                        | 0.28 s |    0.27–0.31 s |
| Existing hook, 50 files                        | 0.46 s |    0.45–0.46 s |
| Current TypeScript 5.9 compiler alone          | 5.97 s |    5.66–6.00 s |
| TypeScript 7 compiler alone, `baseUrl` removed | 0.90 s |    0.89–0.96 s |
| React Router type generation alone             | 0.57 s |    0.54–1.28 s |
| Full module boundaries                         | 1.17 s |    1.16–1.69 s |
| Existing repository checks                     | 0.06 s |    0.06–0.11 s |
| Current typed ESLint, one component            | 2.72 s |    2.28–4.01 s |
| Current typed ESLint, full configured scope    | 5.89 s |    5.68–6.63 s |
| Syntax-only ESLint, ten components             | 1.05 s |    1.04–1.05 s |

Native typechecking is approximately **6.6 times faster** here, comparing compiler medians. The complete compiler check still needs route type generation first.

The syntax-only experiment uses the existing ESLint configuration with `projectService: false` and `@typescript-eslint/only-throw-error: off`. That rule requires type information; the existing typed configuration remains necessary for full checks. The experiment retains the other configured rules, including import ordering, React hooks, accessibility, SQL restrictions, and focused/disabled-test checks.

### Parallel combinations

| Combination                                                                                                             | Median | Observed range |
| ----------------------------------------------------------------------------------------------------------------------- | -----: | -------------: |
| Hook + boundaries + repository checks; existing working tree                                                            | 1.19 s |    1.17–1.19 s |
| Hook + native compiler + boundaries + syntax-only lint; repository check also included; generated types already present | 1.35 s |    1.35–1.43 s |
| Fresh staged snapshot + typegen → native compiler, concurrent with boundaries, hook, repository check                   | 1.47 s |    1.47–1.85 s |
| Same, plus syntax-only lint for ten components                                                                          | 1.56 s |    1.54–2.16 s |
| Same, fifty TS/TSX files, each requiring formatting and staging                                                         | 1.80 s |    1.78–2.48 s |

Snapshot runs materialize tracked index contents with `git checkout-index --all --prefix=...`, symlink the existing `node_modules`, remove `baseUrl` from the temporary configuration, and generate fresh route types. Snapshot creation took 0.04–0.17 seconds; the table includes snapshot cleanup. Typegen and the compiler run sequentially in one branch; the independent branches use separate concurrent processes.

These are feasibility experiments, not an integrated replacement hook. The formatter runs against equivalent source files in a separate disposable staged fixture; `check-repository.mjs` runs in the original repository because it expects Git metadata. The compiler, boundary checker, and syntax-only linter run against the fresh snapshot. The fifty-file fixture adds a leading newline to every file before each sample, exercising actual formatting and index/worktree writes. A production implementation must unify the inputs, defer formatting writes until **all** checks succeed, and account for that final write phase.

The full test-suite attempt under Node 24 failed because the installed `better-sqlite3` binary targets Node 25's ABI, and a WebSocket test could not bind a port in the sandbox. Its 8.34-second failed run is **not a valid passing-suite benchmark**. The existing hook integration suite also includes a deliberate 2.5-second timeout, so running the entire suite inside the hook is unsuitable. No application or dependency changes were made to repair the unrelated local test environment.

Raw measurements and exploratory harnesses are retained locally in ignored [reports/pre-commit-benchmark](../../reports/pre-commit-benchmark/). Run harnesses from the repository root; their Node/native-compiler paths reference the temporary installations on this machine. Only successful runs appear in the timing tables. An initial boundary executable-path typo was corrected and those failed-start samples were discarded.

## TypeScript 7 compatibility

The npm registry reports stable `typescript@7.0.2`, exporting `tsc`. The isolated installation confirmed both the version and its macOS ARM64 native package. The older `@typescript/native-preview` / `tsgo` instructions apply to preview releases. [Package metadata](https://registry.npmjs.org/typescript/latest), [Microsoft's archived native-port README](https://github.com/microsoft/typescript-go/blob/main/README.md)

The unmodified project configuration fails immediately with TS5102: `baseUrl` has been removed. Removing only that property allows the complete project to typecheck successfully. Existing `"~/*": ["./app/*"]` paths already work. No `allowImportingTsExtensions` change was required by the measured compiler; adding it experimentally also passed but is unnecessary. [TypeScript migration explanation](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-6-0.html#deprecated---baseurl)

Keep `react-router typegen` before the compiler and retain `.react-router/types` and `rootDirs`. Native checking does not create route types. [React Router type-safety guide](https://reactrouter.com/how-to/route-module-type-safety)

TypeScript 7 does not provide the classic compiler API. The installed `typescript-eslint@8.74.0` declares the classic peer range `>=4.8.4 <6.1.0`, and this repository enables `projectService: true`. Its experimental native backend requires a 7.1 nightly, making that a separate migration from stable 7.0 CLI checking. [Parser documentation](https://typescript-eslint.io/packages/parser/#experimental-tsgo-backend)

Microsoft documents side-by-side aliases for native TypeScript and its classic compatibility package:

```json
{
  "@typescript/native": "npm:typescript@7.0.2",
  "typescript": "npm:@typescript/typescript6@6.0.2"
}
```

That arrangement exposes `tsc` and `tsc6`, preserving classic API consumers. [Official side-by-side guidance](https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/#running-side-by-side-with-typescript-6-0)

For the smallest initial repository change, retaining current TypeScript 5.9 for API consumers while adding the native alias is also a candidate. Both packages expose a `tsc` bin, so use an explicit native entry point such as `node node_modules/@typescript/native/bin/tsc` and explicitly select the classic compiler when comparing. This is a proposed packaging choice, not a tested dual installation in this repository. Validate the lockfile and complete toolchain before adopting either layout.

## Recommended implementation

1. **Start with native typechecking and full module boundaries in parallel with staged formatting.** Their measured combined path, including a fresh snapshot and typegen, leaves substantially more margin than the old compiler. Keep the compiler's built-in parallelism; measure CPU contention rather than assuming more processes always help. [Native compiler release announcement](https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/)
2. **Add inexpensive staged repository policies.** Generated-output rejection, CSS color-token rules, and conflict-marker checks are plausible additions. Adapt relevant checks to staged contents; the current repository checker reads working files. Migration immutability requires an explicit baseline and staged journal comparison, because the current script only checks migrations when `MIGRATION_BASE` is supplied.
3. **Consider staged syntax-only ESLint as the next addition.** Ten-file runs fit comfortably, but the fifty-file first invocation reached 2.48 seconds, almost the current 2.5-second worker limit. Keep typed ESLint, the full test suite, and builds in `npm run check`/CI. Recheck larger batches and the slowest supported machine before making syntax-only lint mandatory.
4. **Use one shared validation deadline and cancel every child on failure or timeout.** Replacing sequential `spawnSync` calls with actual concurrent child processes is necessary; wrapping blocking calls in `Promise.all` does not make them parallel. Cover descendants too, so timed-out compiler/linter work cannot continue after the hook exits. Never treat timeout as success.
5. **Preserve staging correctness.** Build one consistent snapshot including deletions, additions, renames, configuration, and formatting results. Run validators against that view, detect index changes, and apply formatting only after every validator succeeds. Ordinary working-tree `tsc` can otherwise pass or fail on edits excluded from the commit.
6. **Retain headroom for startup and the final atomic index update.** The current runner enforces 2.5 seconds for its worker, not a strict three-second deadline on all Git/filesystem writes. The proposed design must preserve the failure-before-write behavior without killing Git during an update.

The recommendation is to proceed with a staged implementation of native checking and boundaries, then add syntax-only lint if integrated measurements preserve enough margin. This investigation establishes feasibility; it does not claim a hard three-second guarantee or full CI validation of an upgrade.

## Follow-up: Biome

The [Biome investigation](biome-pre-commit.md) measured a further formatter-branch improvement: fifty files requiring fixes took 0.492 seconds with Prettier and 0.163 seconds with a native Biome adapter. In the expanded parallel experiment, the whole-flow medians remained close (1.880 versus 1.832 seconds), because syntax-only ESLint finished last. Biome is a feasible additional improvement, with staged-content and protected-lockfile handling required; it does not remove the need to measure the combined validation deadline.
