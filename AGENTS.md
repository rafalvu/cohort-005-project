## Verification checks

Do these checks in this order before you report a change to `app/` as complete:

1. `npm run typecheck`
2. `npm run test`

## Pre-commit checks

Before every commit, run `npm run check` against the staged changes. It checks the staged contents (not the working tree) in parallel: Biome formatting, `react-router typegen` plus a TypeScript 7 typecheck (when TS/config files changed), and a 5000-token limit per file (estimated as bytes / 4). Everything must finish within a 2.8-second budget; on timeout the checks are stopped and the commit is rejected, so just rerun. If it fails, fix the issue (format with `npx biome format --write <files>`, fix the type errors, or split the oversized file as the error message describes), stage the corrections, and rerun. The `.githooks/pre-commit` hook runs the same check; never bypass it with `--no-verify`.

## When something breaks

| Symptom                                         | Cause                                                                                                  |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| 401 "Select a user from the DevUI panel"        | No user in the session — switch users and country in the floating panel (`app/components/dev-ui.tsx`). |
| `tsc` reports every `./+types/*` import missing | Typegen has not run. Use `npm run typecheck`, which runs `react-router typegen` first.                 |

## Agent skills

### Issue tracker

Issues and PRDs live as GitHub issues on your own copy of this repo (the `origin` remote), never on `ai-hero-dev/cohort-005-project`, managed with the `gh` CLI. See `docs/agents/issue-tracker.md`.
