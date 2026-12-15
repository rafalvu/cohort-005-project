import { isNotificationsEnabled } from "~/lib/notification-gate.server";
import { useEffect, useRef } from "react";
import {
  Link,
  isRouteErrorResponse,
  useFetcher,
  useLoaderData,
  useNavigation,
} from "react-router";
import { data, type LoaderFunctionArgs } from "react-router";
import { z } from "zod";
import { Bell, ChevronLeft } from "lucide-react";
import { requireUserId } from "~/lib/access.server";
import { listNotifications } from "~/lib/notification-reads.server";
import { NOTIFICATION_RETENTION_DAYS } from "~/lib/notification-lifecycle.server";
import { cn } from "~/lib/utils";
import { Button } from "~/components/ui/button";

const PAGE_SIZE = 20;
const querySchema = z.object({
  id: z.coerce.number().int().positive().optional().catch(undefined),
  filter: z.enum(["all", "unread"]).catch("all").default("all"),
  cursor: z.string().optional(),
});
const cursorSchema = z.object({
  createdAt: z.string().datetime(),
  id: z.number().int().positive(),
});

export function meta() {
  return [{ title: "Notifications — Cadence" }];
}

export async function loader({ request }: LoaderFunctionArgs) {
  if (!isNotificationsEnabled())
    throw data("Unavailable", { status: 404 });
  const recipientId = await requireUserId(request);
  const query = querySchema.parse(
    Object.fromEntries(new URL(request.url).searchParams)
  );
  let cursor: z.infer<typeof cursorSchema> | null = null;
  try {
    if (query.cursor) cursor = cursorSchema.parse(JSON.parse(query.cursor));
  } catch {
    cursor = null;
  }
  const result = await listNotifications(request, recipientId, {
    id: query.id,
    limit: PAGE_SIZE,
    filter: query.filter,
    cursor,
  });
  return {
    ...result,
    filter: query.filter,
    selectedId: query.id ?? null,
    unavailable: query.id !== undefined && !result.item,
    hasCursor: cursor !== null,
    retentionDays: NOTIFICATION_RETENTION_DAYS,
  };
}

type LoaderData = Awaited<ReturnType<typeof loader>>;
type Item = LoaderData["items"][number];

const kindTitles: Record<Item["kind"], string> = {
  question_created: "New question",
  reply_created: "New reply",
  refund_requested: "Refund requested",
  refund_approved: "Refund approved",
  refund_declined: "Refund declined",
  seat_claimed: "Seat claimed",
};

function summary(item: Item): string {
  const t = item.target;
  switch (t.type) {
    case "discussion":
      return t.reply?.body ?? t.body ?? "This question was deleted.";
    case "refund-request":
      return `Refund request is ${t.status}.`;
    case "purchase":
      return `Your refund request is ${t.status}.`;
    case "team":
      return "A Seat on your Team Licence was claimed.";
  }
}

function formatDate(value: string) {
  return new Date(value).toLocaleString("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  });
}

function filterHref(filter: "all" | "unread") {
  return filter === "all" ? "/notifications" : "/notifications?filter=unread";
}

function listHref(
  filter: "all" | "unread",
  extra: Record<string, string> = {}
) {
  const params = new URLSearchParams(extra);
  if (filter === "unread") params.set("filter", "unread");
  const qs = params.toString();
  return qs ? `/notifications?${qs}` : "/notifications";
}

export default function Notifications() {
  const {
    items,
    item,
    unreadCount,
    nextCursor,
    filter,
    selectedId,
    unavailable,
    hasCursor,
    retentionDays,
  } = useLoaderData<typeof loader>();
  const navigation = useNavigation();
  const fetcher = useFetcher();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const focusDetail = useRef(false);
  const returnFocusId = useRef<number | null>(null);
  const loading = navigation.state === "loading";
  const showDetail = selectedId !== null;

  useEffect(() => {
    if (selectedId !== null && focusDetail.current) {
      headingRef.current?.focus();
      focusDetail.current = false;
    } else if (selectedId === null && returnFocusId.current !== null) {
      document.getElementById(`notification-${returnFocusId.current}`)?.focus();
      returnFocusId.current = null;
    }
  }, [selectedId, item?.id]);

  function markRead(id: number) {
    fetcher.submit(
      { intent: "read", id: String(id) },
      { method: "post", action: "/api/notifications" }
    );
  }

  return (
    <div
      className="flex h-full min-h-[calc(100vh-0px)] flex-col"
      aria-busy={loading}
    >
      <header className="flex flex-wrap items-center gap-3 border-b px-4 py-3 sm:px-6">
        <h1 className="text-xl font-semibold">Notifications</h1>
        <span className="text-sm text-muted-foreground">
          {unreadCount} unread
        </span>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <nav aria-label="Filter notifications" className="flex gap-1">
            {(["all", "unread"] as const).map((value) => (
              <Link
                key={value}
                to={filterHref(value)}
                aria-current={filter === value ? "true" : undefined}
                className={cn(
                  "rounded-md px-3 py-1.5 text-sm font-medium capitalize",
                  filter === value
                    ? "bg-accent text-accent-foreground"
                    : "text-muted-foreground hover:bg-accent/50"
                )}
              >
                {value}
              </Link>
            ))}
          </nav>
          <fetcher.Form method="post" action="/api/notifications">
            <input type="hidden" name="intent" value="read-all" />
            <Button
              type="submit"
              variant="outline"
              size="sm"
              disabled={unreadCount === 0 || fetcher.state !== "idle"}
            >
              Mark all as read
            </Button>
          </fetcher.Form>
        </div>
      </header>
      <p className="border-b bg-muted/40 px-4 py-2 text-xs text-muted-foreground sm:px-6">
        Notifications are kept for {retentionDays} days after they are created.
        Reading one does not extend that, and items you can no longer access are
        removed.
      </p>

      <div className="flex min-h-0 flex-1">
        <section
          aria-label="Notification list"
          className={cn(
            "min-w-0 flex-col border-r lg:flex lg:w-96 lg:shrink-0",
            showDetail ? "hidden" : "flex w-full"
          )}
        >
          {items.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center text-muted-foreground">
              <Bell className="size-8" aria-hidden />
              <p className="font-medium">
                {filter === "unread"
                  ? "No unread notifications"
                  : "Nothing here yet"}
              </p>
              <p className="text-sm">
                {hasCursor
                  ? "You have reached the end of this list."
                  : "Activity you can access will appear here."}
              </p>
            </div>
          ) : (
            <ul className="flex-1 divide-y overflow-y-auto">
              {items.map((entry) => (
                <li key={entry.id}>
                  <Link
                    id={`notification-${entry.id}`}
                    to={listHref(filter, { id: String(entry.id) })}
                    aria-current={entry.id === selectedId ? "true" : undefined}
                    onClick={() => {
                      focusDetail.current = true;
                      returnFocusId.current = entry.id;
                      if (entry.readAt === null) markRead(entry.id);
                    }}
                    className={cn(
                      "block px-4 py-3 outline-none hover:bg-accent/50 focus-visible:bg-accent focus-visible:ring-2 focus-visible:ring-ring",
                      entry.id === selectedId && "bg-accent"
                    )}
                  >
                    <div className="flex items-center gap-2">
                      {entry.readAt === null && (
                        <span
                          className="size-2 shrink-0 rounded-full bg-primary"
                          aria-label="Unread"
                        />
                      )}
                      <span
                        className={cn(
                          "text-sm",
                          entry.readAt === null && "font-semibold"
                        )}
                      >
                        {kindTitles[entry.kind]}
                      </span>
                      <time
                        dateTime={entry.createdAt}
                        className="ml-auto shrink-0 text-xs text-muted-foreground"
                      >
                        {formatDate(entry.createdAt)}
                      </time>
                    </div>
                    <p className="mt-1 line-clamp-2 break-words text-sm text-muted-foreground">
                      {summary(entry)}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {(nextCursor || hasCursor) && (
            <div className="flex items-center justify-between border-t p-3 text-sm">
              {hasCursor ? (
                <Link className="underline" to={listHref(filter)}>
                  Newest
                </Link>
              ) : (
                <span />
              )}
              {nextCursor && (
                <Link
                  className="underline"
                  to={listHref(filter, { cursor: nextCursor })}
                >
                  Older
                </Link>
              )}
            </div>
          )}
        </section>

        <section
          aria-label="Notification detail"
          className={cn(
            "min-w-0 flex-1 flex-col overflow-y-auto p-4 sm:p-6 lg:flex",
            showDetail ? "flex" : "hidden"
          )}
        >
          {showDetail && (
            <Link
              to={listHref(filter)}
              onClick={() => {
                returnFocusId.current = selectedId;
              }}
              className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground lg:hidden"
            >
              <ChevronLeft className="size-4" aria-hidden />
              Back to Notifications
            </Link>
          )}
          {loading && showDetail ? (
            <p role="status" className="text-muted-foreground">
              Loading…
            </p>
          ) : item ? (
            <Detail
              item={item}
              headingRef={headingRef}
              onRead={() => markRead(item.id)}
            />
          ) : unavailable ? (
            <div role="alert" className="space-y-2">
              <h2
                ref={headingRef}
                tabIndex={-1}
                className="text-lg font-semibold outline-none"
              >
                Notification unavailable
              </h2>
              <p className="text-muted-foreground">
                This notification doesn&apos;t exist, has expired, or you no
                longer have access to it.
              </p>
            </div>
          ) : (
            <div className="flex flex-1 items-center justify-center text-muted-foreground">
              Select a notification to see its details.
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function Detail({
  item,
  headingRef,
  onRead,
}: {
  item: Item;
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  onRead: () => void;
}) {
  const t = item.target;
  return (
    <article className="max-w-2xl space-y-4">
      <div>
        <h2
          ref={headingRef}
          tabIndex={-1}
          className="text-lg font-semibold outline-none"
        >
          {kindTitles[item.kind]}
        </h2>
        <p className="text-sm text-muted-foreground">
          <time dateTime={item.createdAt}>
            {formatDate(item.createdAt)} UTC
          </time>
          {" · "}
          {item.readAt ? "Read" : "Unread"}
        </p>
      </div>

      {t.type === "discussion" && (
        <div className="space-y-3">
          <p className="text-sm">
            Status: <span className="font-medium capitalize">{t.status}</span>
          </p>
          {t.body !== null && (
            <blockquote className="whitespace-pre-wrap break-words border-l-2 pl-3">
              {t.body}
            </blockquote>
          )}
          {t.reply && (
            <p className="whitespace-pre-wrap break-words rounded-md bg-muted p-3 text-sm">
              {t.reply.body}
            </p>
          )}
          <Button asChild variant="outline" size="sm">
            <Link to={t.href}>Open thread</Link>
          </Button>
        </div>
      )}
      {t.type === "refund-request" && (
        <div className="space-y-3">
          <p className="text-sm">
            Status: <span className="font-medium capitalize">{t.status}</span>
            {!t.canDecide && " — no decision is needed from you."}
          </p>
          <Button asChild variant="outline" size="sm">
            <Link to={t.href}>Review refund request</Link>
          </Button>
        </div>
      )}
      {t.type === "purchase" && (
        <div className="space-y-3">
          <p className="text-sm">
            Refund status:{" "}
            <span className="font-medium capitalize">{t.status}</span>
          </p>
          {t.decisionNote && (
            <p className="whitespace-pre-wrap break-words rounded-md bg-muted p-3 text-sm">
              {t.decisionNote}
            </p>
          )}
        </div>
      )}
      {t.type === "team" && (
        <div className="space-y-3">
          <p className="text-sm">
            Seat status:{" "}
            <span className="font-medium capitalize">{t.status}</span>
          </p>
          <Button asChild variant="outline" size="sm">
            <Link to={t.href}>Open team</Link>
          </Button>
        </div>
      )}

      {item.readAt === null && (
        <Button type="button" size="sm" onClick={onRead}>
          Mark as read
        </Button>
      )}
    </article>
  );
}

export function ErrorBoundary({ error }: { error: unknown }) {
  let title = "Something went wrong";
  let message = "Notifications could not be loaded. Please try again.";
  if (isRouteErrorResponse(error)) {
    if (error.status === 401) {
      title = "Sign in required";
      message = "Select a user from the DevUI panel.";
    } else if (error.status === 404) {
      title = "Notifications unavailable";
      message = "Notifications are not available right now.";
    }
  }
  return (
    <div className="flex min-h-[50vh] items-center justify-center p-6">
      <div role="alert" className="text-center">
        <h1 className="text-xl font-semibold">{title}</h1>
        <p className="mt-2 text-muted-foreground">{message}</p>
      </div>
    </div>
  );
}
