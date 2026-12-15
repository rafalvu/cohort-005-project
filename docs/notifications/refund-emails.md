# Refund emails (#21)

- Same two buyer emails as before (request acknowledgement, approve/decline decision), sent via `MailTransport` (Postmark when `POSTMARK_SERVER_TOKEN` is set, otherwise `.outbox/` in development). Recipients are the buyer only, independent of Notification actor exclusions.
- Exactly one attempt, after the source/Notification transaction commits (`app/lib/email-delivery.server.ts`). Failures never fail the action: the route returns success plus a non-blocking warning (toast). A timeout says delivery "could not be confirmed"; it is not claimed as unsent.
- Logs contain only `source=<refund-request|refund-decision>:<id>` and an error category (`configuration`, `rejected`, `timeout`, `transport`). No credentials, recipients, bodies or refund details.
- Templates are private: no course title, reason, note, amount or email address. Approval says it is a decision, not that money has been returned. Each links to `/settings` or `/team` (prefixed with optional `APP_BASE_URL`), which enforce current authorization and never touch Notification read state. Development user switching is a test facility, not production authentication.
- In `NODE_ENV=production` without `POSTMARK_SERVER_TOKEN`, sending fails with a `configuration` error; it never falls back to the outbox. Postmark has a 10 s timeout.
- No retries, queue or new service. An email can be lost after commit or during a provider outage, and a replayed request never re-sends. Provider acceptance is not delivery or reading.
