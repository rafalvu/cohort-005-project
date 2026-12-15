import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb, seedDiscussionData } from "./setup";
import {
  comments,
  enrollments,
  notifications,
  users,
  UserRole,
} from "~/db/schema";
import { createNotifications } from "~/lib/notifications.server";
import {
  cleanupNotifications,
  pruneInaccessibleNotifications,
} from "~/lib/notification-lifecycle.server";
import { setCurrentUserId } from "~/lib/session";

const holder = vi.hoisted(() => ({
  db: undefined as ReturnType<typeof createTestDb> | undefined,
}));
vi.mock("~/db", () => ({
  get db() {
    return holder.db;
  },
}));
import { loader } from "~/routes/api.notifications";

function database() {
  if (!holder.db) throw new Error("Missing database");
  return holder.db;
}
let fixture: ReturnType<typeof seedDiscussionData>;
beforeEach(() => {
  holder.db = createTestDb();
  fixture = seedDiscussionData(database());
  database()
    .insert(enrollments)
    .values({ userId: fixture.user.id, courseId: fixture.course.id })
    .run();
  vi.stubEnv("CADENCE_NOTIFICATIONS_ENABLED", "true");
});
afterEach(() => {
  database().$client.close();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

async function view(actor = fixture.user.id, path = "") {
  const url = `http://localhost/api/notifications${path}`;
  const cookie = await setCurrentUserId(new Request(url), actor);
  return loader({
    request: new Request(url, {
      headers: { Cookie: cookie, "CF-IPCountry": "PL" },
    }),
  } as Parameters<typeof loader>[0]);
}
function notifyQuestion(key: string, recipientId: number, now = new Date()) {
  return createNotifications(
    database(),
    {
      sourceEventKey: key,
      kind: "question_created",
      lessonId: fixture.lesson.id,
      questionId: fixture.question.id,
    },
    [recipientId],
    now
  )[0];
}
function allRows() {
  return database().select().from(notifications).all();
}
function removeEnrollment() {
  database()
    .delete(enrollments)
    .where(eq(enrollments.userId, fixture.user.id))
    .run();
}
function enroll() {
  database()
    .insert(enrollments)
    .values({ userId: fixture.user.id, courseId: fixture.course.id })
    .run();
}

test("lost access deletes history and restoring access never recreates it", async () => {
  notifyQuestion("q", fixture.user.id);
  removeEnrollment();
  pruneInaccessibleNotifications(database(), {
    recipientIds: [fixture.user.id],
  });
  enroll();
  expect(allRows()).toEqual([]);
  expect(await view()).toMatchObject({ items: [], unreadCount: 0 });
});

test("access retained through another capacity keeps the Notification", async () => {
  const row = notifyQuestion("q", fixture.user.id);
  database()
    .update(users)
    .set({ role: UserRole.Admin })
    .where(eq(users.id, fixture.user.id))
    .run();
  removeEnrollment();
  expect(
    pruneInaccessibleNotifications(database(), {
      recipientIds: [fixture.user.id],
    })
  ).toBe(0);
  expect(await view()).toMatchObject({ items: [{ id: row.id }] });
});

test("deleting a question removes its Notification but keeps surviving reply Notifications", async () => {
  const reply = database()
    .insert(comments)
    .values({
      lessonId: fixture.lesson.id,
      userId: fixture.instructor.id,
      parentId: fixture.question.id,
      body: "A reply",
    })
    .returning()
    .get();
  const created = notifyQuestion("q", fixture.instructor.id);
  const replied = createNotifications(
    database(),
    {
      sourceEventKey: "r",
      kind: "reply_created",
      lessonId: fixture.lesson.id,
      questionId: fixture.question.id,
      replyId: reply.id,
    },
    [fixture.user.id]
  )[0];
  database()
    .update(comments)
    .set({ deletedAt: new Date().toISOString() })
    .where(eq(comments.id, fixture.question.id))
    .run();
  pruneInaccessibleNotifications(database(), {
    questionId: fixture.question.id,
  });
  expect(allRows().map((row) => row.id)).toEqual([replied.id]);
  expect(created.id).not.toBe(replied.id);
  expect(await view()).toMatchObject({
    items: [{ id: replied.id, target: { status: "deleted" } }],
  });
});

test("90-day expiry is exact for read and unread rows, and bounded cleanup deletes later", async () => {
  vi.useFakeTimers();
  const created = new Date("2026-01-01T00:00:00.000Z");
  const unread = notifyQuestion("unread", fixture.user.id, created);
  const read = notifyQuestion("read", fixture.user.id, created);
  database()
    .update(notifications)
    .set({ readAt: created.toISOString() })
    .where(eq(notifications.id, read.id))
    .run();

  vi.setSystemTime(new Date(created.getTime() + 90 * 86400000 - 1));
  expect(await view()).toMatchObject({ unreadCount: 1 });
  expect((await view()).items).toHaveLength(2);

  vi.setSystemTime(new Date(created.getTime() + 90 * 86400000));
  expect(await view()).toMatchObject({ items: [], unreadCount: 0 });
  await expect(view(fixture.user.id, `?id=${unread.id}`)).rejects.toMatchObject(
    { init: { status: 404 } }
  );
  expect(allRows()).toHaveLength(2);

  expect(cleanupNotifications(database(), new Date(), 1)).toBe(1);
  expect(allRows()).toHaveLength(1);
  cleanupNotifications(database(), new Date(), 1);
  expect(allRows()).toEqual([]);
});

test("request cleanup removes stale rows in bounded rotating batches without touching domain data", () => {
  for (let i = 0; i < 3; i++) notifyQuestion(`q${i}`, fixture.user.id);
  removeEnrollment();
  cleanupNotifications(database(), new Date(), 2);
  expect(allRows()).toHaveLength(1);
  cleanupNotifications(database(), new Date(), 2);
  expect(allRows()).toEqual([]);
  expect(database().select().from(comments).all()).toHaveLength(1);
});
