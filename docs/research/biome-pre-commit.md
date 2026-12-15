# Biome as a replacement for Prettier

Investigated 2026-11-24. **Biome is a viable formatter replacement for this repository**, subject to reviewing its formatting changes and preserving the existing hook's staged-content guarantees. This is a formatter assessment; replacing the project's ESLint rules is a separate project. No production application, hook, configuration, or dependency changes were made for this research; experiments used disposable copies.

## Version and language coverage

The npm registry's `latest` tag resolves to **`@biomejs/biome@2.6.9`**, with the `biome` executable and Node `>=14.21.3`. Pin the version during adoption so local hooks, editors, and CI use the same formatter. [Registry metadata](https://registry.npmjs.org/@biomejs/biome/latest)

The current official language-support table marks JavaScript, TypeScript, JSX/TSX, JSON/JSONC, CSS, Markdown, and YAML formatting as supported. **Markdown and YAML are no longer reasons to retain Prettier**: both arrived in the 2.6 release series. HTML and SVG formatting remain experimental; HTML requires explicit opt-in. Vue/Svelte/Astro support is also experimental. [Language-support matrix](https://biomejs.dev/introduction/language-support/), [2.6 announcement](https://biomejs.dev/blog/biome-v2-6/)

| Repository input                                         | Assessment                                                                                                                                      |
| -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| TypeScript/TSX application and tests; JS/MJS/CJS scripts | Supported. Review the one-time output changes.                                                                                                  |
| JSON and JSONC configuration                             | Supported, but `.prettierrc` is not recognized as JSON and protected lockfile names are skipped. See the hook caveats below.                    |
| `app/app.css`                                            | Supported with `css.parser.tailwindDirectives: true` for Tailwind 4 directives.                                                                 |
| Markdown, including agent skills                         | Supported; preserve YAML frontmatter by enabling `markdown.parser.frontmatter`.                                                                 |
| `.github/workflows/check.yml` and skill metadata YAML    | Supported.                                                                                                                                      |
| SVG assets; future HTML files                            | Experimental formatting. The current hook does not format SVG, so this is not a migration blocker. No tracked standalone HTML files were found. |

These paths come from the tracked-file inventory, [package.json](../../package.json), and [app/app.css](../../app/app.css). The current CI formatter scope includes application Markdown and workflow YAML; the pre-commit hook is broader because it asks Prettier to infer a parser for every staged regular file. [Existing staged checker](../../scripts/check-staged-files.mjs)

The installed Prettier's `getFileInfo` returned no inferred parser for all three tracked SVG files. Consequently, the existing hook only checks their size. Biome also skipped them in the default candidate configuration; enabling experimental SVG formatting would expand the current policy rather than preserve it.

Markdown currently supports CommonMark plus GitHub Flavored Markdown. Recognized fenced-code languages are formatted; quoted fenced blocks are intentionally left alone. Embedded CSS/GraphQL in JavaScript template strings is a separate experimental feature, disabled by default. A successful top-level format does not imply every embedded language was formatted. [Language-support details](https://biomejs.dev/introduction/language-support/)

## Configuration and output compatibility

Use `biome migrate prettier --write` on a disposable copy first. It imports Prettier options and ignore patterns, including implicit defaults, but does not guarantee identical output. Biome documents intentional differences such as object-key quoting and TypeScript punctuation. Review a dedicated formatting diff and change CI/editor formatting together to avoid tools rewriting each other's output. [Migration guide](https://biomejs.dev/installation/migrate-from-other-tools/), [Known output differences](https://biomejs.dev/formatter/differences-with-prettier/)

The repository's explicit [.prettierrc](../../.prettierrc) options map as follows:

| Prettier                | Biome                                             |
| ----------------------- | ------------------------------------------------- |
| `useTabs: false`        | `formatter.indentStyle: "space"`                  |
| `tabWidth: 2`           | `formatter.indentWidth: 2`                        |
| `printWidth: 80`        | `formatter.lineWidth: 80`                         |
| `singleQuote: false`    | `javascript.formatter.quoteStyle: "double"`       |
| `trailingComma: "es5"`  | `javascript.formatter.trailingCommas: "es5"`      |
| `semi: true`            | `javascript.formatter.semicolons: "always"`       |
| `arrowParens: "always"` | `javascript.formatter.arrowParentheses: "always"` |

Biome defaults to tabs and all trailing commas, so those overrides matter. Additionally set `css.parser.tailwindDirectives: true` and `markdown.parser.frontmatter: true`; both default to false. The Tailwind flag parses directives including `@theme` and `@apply`; it does not enable class sorting. Markdown's `proseWrap` defaults to `"preserve"`. Disable `linter.enabled` and `assist.enabled` for this formatter-only migration. [Formatter defaults](https://biomejs.dev/formatter/), [Configuration reference](https://biomejs.dev/reference/configuration/)

Use **`biome format`**, which checks formatting without writing, or **`biome format --write`** to apply it. `biome check` and `biome ci` also run lint/assist features. In particular, a generated/migrated configuration can enable recommended lint rules and import organization; those should not silently replace the current ESLint import policy. [CLI reference](https://biomejs.dev/reference/cli/), [Migration example](https://biomejs.dev/installation/migrate-from-other-tools/)

## Hook integration and safety

The existing [worker](../../scripts/check-staged-files.mjs) reads staged blobs and staged `.prettierrc`, formats in memory, checks the formatted size, and returns proposed updates. Its [parent](../../scripts/run-pre-commit.mjs) enforces a 2.5-second worker deadline. The [writer](../../scripts/write-staged-formatting.mjs) updates the index only after success and preserves distinct working-tree edits. A replacement must retain these properties and the 20,000-byte policy.

**Do not substitute `biome format --write --staged` plus `git add`.** `--staged` selects staged paths, but unstaged changes within those paths are not excluded. Biome's own shell-hook example rejects partially staged files before rewriting/reindexing them. [Official explanation of `--staged`](https://biomejs.dev/blog/biome-v1-7/#check-git-staged-files), [Current hook recipe](https://biomejs.dev/recipes/git-hooks/#shell-script)

There are two additional filename traps. Biome always ignores `composer.lock`, `npm-shrinkwrap.json`, `package-lock.json`, `pnpm-lock.yaml`, and `yarn.lock`, without emitting diagnostics. These are built-in basename exclusions, not ordinary configurable ignore patterns. Separately, `.prettierrc` is not in Biome's recognized JSON filenames; its ability to migrate that file does not make it a formatter input. [Protected and well-known files](https://biomejs.dev/configuration/configure-biome/#specifying-files-to-process), [Protection implementation](https://github.com/biomejs/biome/blob/main/crates/biome_service/src/workspace.rs#L490-L510), [JSON filename detection](https://github.com/biomejs/biome/blob/main/crates/biome_languages/src/json.rs#L317-L420)

Local Biome 2.6.9 runs reproduced both problems: batches containing only `.prettierrc` failed with no files processed, while a batch with other recognized files could succeed and silently leave `package-lock.json` untouched. This violates the current hook's contract: generated lockfiles are exempt from the size limit but still formatted and parsed.

The disposable hook candidate addressed these cases by writing each staged blob under a neutral temporary name such as `source/0/input.json`, retaining a mapping back to the real path. The JSON `.prettierrc` also receives a `.json` suffix. **All 17 adapted existing hook integration tests passed after this change**, including partial staging, staged configuration, size exemptions, syntax failures, and timeout behavior. This tests a mitigation, not a production migration. The experiment uses global configuration without per-path overrides. A production implementation must preserve effective settings for the original paths and special basenames such as `package.json`; indiscriminate renaming can change configuration matching and formatting semantics.

Recommended integration design, inferred from the existing hook and CLI capabilities:

1. Materialize staged contents and staged formatter configuration in a temporary directory. Preserve relative paths where possible, with explicit handling for protected or extensionless filenames and their effective settings. Include the effective configuration inputs, not unstaged settings.
2. Invoke the native CLI **once for the batch**, with an explicit `--config-path`, rather than launching it once per file. The CLI accepts multiple files/directories; stdin handles one virtual file at a time. Preserve unusual filenames with argument arrays, not shell expansion. [Formatter CLI](https://biomejs.dev/formatter/#cli), [CLI reference](https://biomejs.dev/reference/cli/)
3. Read the formatted results, enforce size checks, and prepare the same update records. Reuse the deferred index-write approach after every required check succeeds. Kill formatter descendants on timeout; never time out during the final Git update.
4. Account for unsupported and deliberately disabled types explicitly. Broad ignore-unknown/unmatched flags can otherwise make omitted coverage look like success. Benchmark snapshot creation, startup, formatting, index/worktree application, and cleanup together.

The in-memory alternative is **`@biomejs/js-api`**, whose current version is `6.1.0` and whose peers are Biome `^2.6.0` WebAssembly packages. It offers `formatContent`, but it is a separate WASM integration, not the native `@biomejs/biome` executable. Native CLI benchmarks therefore do not establish JS-API performance. Prefer a native batch experiment before choosing the integration. [JS-API package metadata](https://registry.npmjs.org/@biomejs/js-api/latest), [Official JS-API README](https://github.com/biomejs/biome/tree/main/packages/%40biomejs/js-api)

## Scope of any adoption

Keep ESLint, TypeScript checks, module boundaries, and repository checks. This repository's [ESLint configuration](../../eslint.config.mjs) includes typed exception validation, custom SQL/HTML restrictions, accessibility component mappings, React hooks, import ordering, and test policies. Formatter compatibility provides no evidence that another linter preserves those policies. A later ESLint migration needs a rule-by-rule comparison and behavior checks.

Adoption should update the dependency/lockfile, formatter configuration, CI formatter command, staged worker integration, and editor setup in one coherent change, with a separately reviewable formatting diff. Existing hook integration tests should cover partial staging, staged configuration, syntax failures, oversized formatted files, and timeout behavior. The language findings above establish feasibility; the measurements below determine how much time the replacement saves here.

## Measured performance

Measured on this macOS ARM64 machine with Node 24.22.3, installed Prettier 3.9.6, and isolated Biome 2.6.9. Each table entry is the median of five fresh-process runs. Every input received a leading newline before every run so formatting and index/worktree updates actually occurred. The candidate batches the native formatter in one invocation and retains the existing parent, timeout, size checks, and index writer. Times include Git reads, process startup, temporary-file materialization, formatting, applying updates, and cleanup. These are feasibility measurements, not a supported production implementation.

| Staged batch    | Current Prettier hook | Biome candidate | Time saved |
| --------------- | --------------------: | --------------: | ---------: |
| 1 TS/TSX file   |               0.218 s |         0.120 s |    0.098 s |
| 10 TS/TSX files |               0.289 s |         0.128 s |    0.161 s |
| 50 TS/TSX files |               0.492 s |         0.163 s |    0.329 s |
| 10 mixed files  |               0.425 s |         0.159 s |    0.266 s |

The mixed case includes five TS/TSX files, Tailwind CSS, Markdown, workflow YAML, `package.json`, and `package-lock.json`; `.prettierrc` is also staged in every fixture. The final measurements include the protected-lockfile and extensionless-JSON workaround. An earlier candidate silently skipped those inputs and was corrected before the measurements above.

Observed ranges were 0.217–0.255 / 0.118–0.121 seconds for one file, 0.285–0.293 / 0.127–0.139 for ten, 0.489–0.511 / 0.161–0.164 for fifty, and 0.421–0.431 / 0.154–0.162 for mixed input, respectively for Prettier / Biome. The native platform executable was invoked directly; a portable npm launcher may add startup overhead. No daemon was used.

### Effect on the parallel budget

Repeating the earlier fifty-file experiment with fresh staged snapshots, route type generation followed by TypeScript 7, module boundaries, syntax-only ESLint, repository checks, and formatting gave:

| Formatter branch | Whole experiment median | Observed range |
| ---------------- | ----------------------: | -------------: |
| Prettier         |                 1.880 s |  1.857–2.432 s |
| Biome            |                 1.832 s |  1.797–1.880 s |

There were three runs per formatter, alternating Prettier then Biome. The first Prettier run paid more startup/cache costs, so the maximum difference is not a reliable speedup estimate. In later runs, ESLint took roughly 1.7–1.8 seconds and determined completion time. **Saving about 0.33 seconds in the formatter does not save 0.33 seconds overall when another parallel branch finishes last.** The earlier [TypeScript investigation](typescript-7-pre-commit.md) explains the separate-fixture limitation of this experiment; this is not a single production hook validating one fully unified snapshot.

Biome therefore improves the current lightweight hook and reduces formatter CPU work, while the main limitation of the expanded parallel hook remains the slower validation branches.

## Local compatibility checks

The corrected corpus experiment formatted **all 268 tracked files for which the installed Prettier inferred a parser**, including `.prettierrc` and protected JSON through temporary aliases. The CLI reported exactly 268 processed files and exited successfully. This covers all currently inferred file types; it does not promise compatibility with future additions.

With the migrated settings, 54 files changed compared with the checked-in contents; some already differed from canonical Prettier output. Comparing both formatters' output directly identified **14 differing files**: ten TS/TSX files, the workflow YAML, two Markdown documents, and `package-lock.json`. Examples include multiline union layout, spacing inside YAML flow sequences, and code embedded in Markdown. One Markdown example contains a top-level `return` in a TSX fragment, which Biome leaves unchanged while Prettier formats it; embedded HTML/CSS formatting also differs. These differences require review, and both formatters should not enforce the same files in CI.

The default temporary JSON alias collapses short arrays in `package-lock.json`. A separate check with `--json-formatter-expand=always` reproduced the existing lockfile byte-for-byte. Preserve that effective override for protected npm lockfiles to avoid repeatedly changing package-manager formatting; this extra override was not part of the timing table's candidate.

All **17 existing hook behavior tests passed** against the corrected disposable candidate, with only fixture paths and formatter-specific diagnostic expectations adapted. This covers partial staging, unstaged deletions/configuration, byte limits after formatting, unusual paths, executable modes, symlinks, syntax failures, real Git commits, and timeout behavior. An additional malformed-`package-lock.json` check failed as intended and confirmed both the index and working file remained unchanged.

The scripts and results are retained locally in ignored [reports/biome-benchmark](../../reports/biome-benchmark/). Harnesses use machine-specific temporary installation paths. The saved test source has a `.txt` suffix so normal Vitest discovery will not pick it up. Only research notes and ignored reports were added; project dependencies, hooks, CI, and application files are unchanged. Full application CI was not rerun for this documentation-only investigation.

**Recommendation:** Biome is worth adopting for this hook: the measured saving is about 0.16 seconds for ten code files and 0.33 seconds for fifty. Use a native batch adapter that preserves staged contents and handles protected filenames explicitly. Review the formatting diff, align CI/editor formatting, and retain ESLint. Keep the three-second budget decision based on the entire parallel flow, not formatter microbenchmarks.
