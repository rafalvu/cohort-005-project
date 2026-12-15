import { isNotificationsEnabled } from "~/lib/notification-gate.server";
import { and, eq, lte, isNull, max } from "drizzle-orm";
import { data, type LoaderFunctionArgs } from "react-router";
import { z } from "zod";
import { db } from "~/db";
import { notifications, users } from "~/db/schema";
import { requireUserId } from "~/lib/access.server";
import { notRetentionExpired } from "~/lib/notification-lifecycle.server";
import {
  listNotifications,
  resolveNotification,
} from "~/lib/notification-reads.server";

const querySchema = z.object({
  id: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  filter: z.enum(["all", "unread"]).default("all"),
  cursor: z.string().optional(),
});
const cursorSchema = z.object({
  createdAt: z.string().datetime(),
  id: z.number().int().positive(),
});
function parseCursor(value: string | undefined) {
  if (!value) return null;
  try {
    return cursorSchema.parse(JSON.parse(value));
  } catch {
    throw data("Invalid cursor", { status: 400 });
  }
}

export async function loader({ request }: LoaderFunctionArgs) {
  if (!isNotificationsEnabled())
    throw data("Unavailable", { status: 404 });
  const recipientId = await requireUserId(request);
  if (!db.select().from(users).where(eq(users.id, recipientId)).get())
    throw data("Sign in required", { status: 401 });
  const parsed = querySchema.safeParse(
    Object.fromEntries(new URL(request.url).searchParams)
  );
  if (!parsed.success) {
    if (parsed.error.issues.some((issue) => issue.path[0] === "id"))
      throw data("Unavailable", { status: 404 });
    throw data("Invalid input", { status: 400 });
  }
  const { id, limit, filter } = parsed.data;
  const cursor = parseCursor(parsed.data.cursor);
  const result = await listNotifications(request, recipientId, {
    id,
    limit,
    filter,
    cursor,
  });
  if (id !== undefined && !result.item)
    throw data("Unavailable", { status: 404 });
  return result;
}

const actionSchema = z.discriminatedUnion("intent", [
  z.object({
    intent: z.literal("read"),
    id: z.coerce.number().int().positive(),
  }),
  z.object({ intent: z.literal("read-all") }),
]);
export async function action({ request }: LoaderFunctionArgs) {
  if (!isNotificationsEnabled())
    throw data("Unavailable", { status: 404 });
  // Capture synchronously at invocation, before session/body work can admit arrivals.
  const watermark =
    db
      .select({ id: max(notifications.id) })
      .from(notifications)
      .get()?.id ?? 0;
  if (request.method !== "POST")
    throw data("Method not allowed", { status: 405 });
  if (
    request.headers.get("Origin") !== new URL(request.url).origin ||
    request.headers.get("Sec-Fetch-Site") === "cross-site"
  )
    throw data("Forbidden", { status: 403 });
  const parsed = actionSchema.safeParse(
    Object.fromEntries(await request.formData())
  );
  if (!parsed.success) {
    if (parsed.error.issues.some((issue) => issue.path[0] === "id"))
      throw data("Unavailable", { status: 404 });
    throw data("Invalid input", { status: 400 });
  }
  const recipientId = await requireUserId(request);
  if (!db.select().from(users).where(eq(users.id, recipientId)).get())
    throw data("Sign in required", { status: 401 });
  if (parsed.data.intent === "read-all") {
    const rows = db
      .select()
      .from(notifications)
      .where(
        and(
          eq(notifications.recipientId, recipientId),
          lte(notifications.id, watermark),
          isNull(notifications.readAt),
          notRetentionExpired()
        )
      )
      .all();
    for (const row of rows) {
      if (await resolveNotification(request, row))
        db.update(notifications)
          .set({ readAt: new Date().toISOString() })
          .where(
            and(
              eq(notifications.id, row.id),
              eq(notifications.recipientId, recipientId),
              isNull(notifications.readAt)
            )
          )
          .run();
    }
    return { success: true };
  }
  const row = db
    .select()
    .from(notifications)
    .where(
      and(
        eq(notifications.id, parsed.data.id),
        eq(notifications.recipientId, recipientId),
        notRetentionExpired()
      )
    )
    .get();
  if (!row || !(await resolveNotification(request, row)))
    throw data("Unavailable", { status: 404 });
  db.update(notifications)
    .set({ readAt: row.readAt ?? new Date().toISOString() })
    .where(
      and(
        eq(notifications.id, row.id),
        eq(notifications.recipientId, recipientId),
        isNull(notifications.readAt)
      )
    )
    .run();
  return { success: true };
}
