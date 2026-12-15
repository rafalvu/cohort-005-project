## Verification checks

Do these checks in this order before you report a change to `app/` as complete:

1. `npm run typecheck`
2. `npm run test`

## Pre-commit checks

Before every commit, run `npm run check` against the staged changes. It runs Prettier on the staged files and rejects any file over 5000 tokens (estimated as bytes / 4). If it fails, fix the issue (format with `npx prettier --write`, or split the oversized file as the error message describes), stage the corrections, and rerun. The `.githooks/pre-commit` hook runs the same check; never bypass it with `--no-verify`.

## When something breaks

| Symptom                                         | Cause                                                                                                  |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| 401 "Select a user from the DevUI panel"        | No user in the session — switch users and country in the floating panel (`app/components/dev-ui.tsx`). |
| `tsc` reports every `./+types/*` import missing | Typegen has not run. Use `npm run typecheck`, which runs `react-router typegen` first.                 |

## Agent skills

### Issue tracker

Issues and PRDs live as GitHub issues on your own copy of this repo (the `origin` remote), never on `ai-hero-dev/cohort-005-project`, managed with the `gh` CLI. See `docs/agents/issue-tracker.md`.
