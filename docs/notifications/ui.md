# Notifications experience (#19)

Route: `/notifications` (inside the app layout). Shown in the sidebar, with the eligible unread count, only while `CADENCE_NOTIFICATIONS_ENABLED=true`; the gate stays off until full verification.

- Data comes from the shared `listNotifications` read function (also used by `GET /api/notifications` and the sidebar count), so list, count, detail and retention agree.
- Wide screens (`lg`+) show the list beside detail. Narrower content shows list, then detail with **Back to Notifications**; focus moves to the detail heading on selection and back to the list item on return.
- Only clicking a list item (or **Mark as read** / **Mark all as read**) posts to `/api/notifications`. Loading the page or a `?id=` URL never marks anything read, and nothing is auto-selected.
- Pagination is cursor based (**Older** / **Newest**); filters are `All` / `Unread`. Unknown or inaccessible `?id=` shows an unavailable pane; the list still renders.
- Detail shows live domain status (discussion answered/unanswered/deleted, refund status, seat) and links to the exact authorized destinations. The buyer outcome has no link because its destination is a JSON resource.

## Browser checks

Run against a seeded dev server with 25 admin Notifications at 1400×900 and 390×800: sidebar single active item and badge, list/detail layout, direct `?id=` load leaves unread count unchanged, click marks only that item, focus lands on the heading and returns to the list item after Back, Unread filter, Mark all as read, unavailable state, long multi-line question text. The app sidebar is fixed-width, so at 390px the content column is very narrow; making the app shell responsive is outside this slice.

## Freshness (#20)

While the gate is on and a user is signed in, the app layout polls `GET /api/notifications` every 30 seconds (`app/lib/notification-poller.ts`) and revalidates loaders on success, so the sidebar count and list stay current. Polling pauses while the tab is hidden, refreshes immediately on focus, `online` and tab-visible, never overlaps requests, and discards results from a previous account (the refresher is keyed by user id). On failure the last successful view stays and a **Retry** banner appears; the next success clears it. Read actions revalidate through the existing fetcher. Freshness of about a minute assumes a working connection and server.
