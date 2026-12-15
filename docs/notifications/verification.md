# Verification gate (#22)

Revision verified: `3f80de204f9369f869a3de7035a925676724b5f4` (main after #21), 2026-12-15.

## Automated (real migrated SQLite, real route actions/loaders)
`npm run typecheck` then `npm run test`: 25 files / 496 tests pass. Coverage by area: discussion producers (both reply entry points, actor/role dedup, replay/concurrency, rollback) `app/test/discussion-actions.test.ts`; refunds and email `app/test/refund-actions.test.ts`, `app/lib/email-delivery.server.test.ts`; seats `app/test/seat-claim-actions.test.ts`; reads, access isolation, retention `notification-reads/lifecycle/notifications-page.test.ts`; polling `app/lib/notification-poller.test.ts`.

## Browser (headless Chromium via `docs/notifications/browser-verification.mjs`, seeded dev server, gate on)
All 16 checks passed: refund request through the real route; private outbox email; unread count; direct `?id=` load leaves unread; exact destination link; second session converges in ~30 s; no polling while hidden and immediate refresh on visible; failure banner keeps last view, Retry recovers; account switch with a delayed in-flight request shows no prior-account data; signed-out makes no Notification requests; 390 px detail focus and return focus; unavailable pane. Not exercised in a browser: keyboard-only traversal beyond focus management, long-content layout, and email-link sign-in navigation (the destinations are the ownership-enforcing `/settings` and `/team`). Dev user switching is a test facility, not authentication.

## Migration rehearsal
- Fresh database: `createTestDb` applies all migrations.
- Representative existing database: `app/test/notification-migration.test.ts` migrates a pre-0012 database, asserts every domain row is unchanged, no Notifications are backfilled, foreign keys and indexes are valid.
- Seeded demo DB backup/restore (sqlite3 `.backup`): users/purchases/refunds/comments/notifications counts identical (44/61/3/15/1); `integrity_check` ok; no FK violations.
- Never reseed (`npm run db:seed`) an existing database.

## Backup, restore and rollback
1. Before deploying: stop writers, `sqlite3 data.db ".backup backup.db"` (or copy db and `-wal` together after `wal_checkpoint(truncate)`).
2. Compatible rollback (preferred): redeploy the old application code against the migrated database. Migrations 0012 (new `notifications` table) and 0013 (nullable `comments` columns, unique index) are additive and ignored by old code. Keep the schema.
3. Incompatible rollback or corruption: stop all traffic first. Restoring a backup discards every write made since it was taken (restore rehearsal: a user added after backup disappeared). Never restore over newer writes without an explicit recovery procedure (export the newer rows first, restore, re-apply).

## Known gaps to document
- While old code runs, events create no Notifications (and omitted ones are not backfilled). Before reactivating, reconcile: set the gate off, deploy the new code, and accept that events from the old-code window have no Notifications; there is no historical backfill.
- Email may be lost after commit or during a provider outage (see `refund-emails.md`).
- Do not activate partial event categories; all five groups ship together behind `CADENCE_NOTIFICATIONS_ENABLED`.
