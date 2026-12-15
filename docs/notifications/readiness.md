# Activation and production readiness (#23)

Accepted feature revision: the commit that merges this document (see `git log -- docs/notifications/readiness.md`); built on verification revision `3f80de204f9369f869a3de7035a925676724b5f4` ([verification.md](./verification.md)).

## Activation (development/demo)
All five event groups (question, reply, refund request, refund decision, seat claim) and the Notifications experience are gated by one switch, `isNotificationsEnabled()` (`app/lib/notification-gate.server.ts`): on by default when `NODE_ENV=development`, off otherwise, and `CADENCE_NOTIFICATIONS_ENABLED=true|false` always overrides. Production must opt in explicitly.

Demo check (2026-12-15, `npm run dev` with no env var, seeded SQLite `data.db`): signed in as Alex Rivera, `/notifications` rendered with the sidebar entry and the stored refund Notification created earlier through the real route. `npm run typecheck` and `npm run test` pass (25+ files). Dev user switching (`/api/switch-user`, DevUI panel) is a **test facility, not authentication**: anyone can become any user.

## Production readiness: NOT READY

| Prerequisite | Evidence | Status |
| --- | --- | --- |
| Trusted authentication and secure sessions | Only dev identity switching; cookie secret is hard-coded `cadence-dev-secret` (`app/lib/session.ts`) | Unmet |
| Persistent SQLite disk, one database owner | Not provisioned; app opens `data.db` in cwd | Unmet |
| Tested backup/restore | Rehearsed on seeded dev DB only ([verification.md](./verification.md)); not on production storage | Partial |
| Safe migration/rollback | Rehearsed (additive migrations 0012/0013, compatible rollback procedure) | Met for rehearsal; unproven in production |
| Operator-owned Postmark configuration | Code fails closed without `POSTMARK_SERVER_TOKEN` in production; no token or sender domain provisioned | Unmet |
| Authenticated email destinations | `/settings` and `/team` enforce ownership, but sign-in redirect retention needs real authentication | Unmet |
| Configuration/error observability | Safe category logs only; no alerting or log sink | Unmet |

Responsible deployment operator: **unresolved** (no owner assigned). Replacement authentication, hosting provisioning, production deployment, account creation and paid purchases are outside this feature; the unmet rows are external blockers, and production readiness is not claimed.
