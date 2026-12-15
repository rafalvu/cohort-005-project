import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createTestDb, seedDiscussionData } from "./setup";
import { enrollments } from "~/db/schema";
import { createNotifications } from "~/lib/notifications.server";
import { setCurrentUserId } from "~/lib/session";

const holder = vi.hoisted(() => ({
  db: undefined as ReturnType<typeof createTestDb> | undefined,
}));
vi.mock("~/db", () => ({
  get db() {
    return holder.db;
  },
}));
import { loader } from "~/routes/notifications";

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
});

async function page(path = "", actor: number | null = fixture.user.id) {
  const url = `http://localhost/notifications${path}`;
  const cookie =
    actor === null ? "" : await setCurrentUserId(new Request(url), actor);
  return loader({
    request: new Request(url, {
      headers: { Cookie: cookie, "CF-IPCountry": "PL" },
    }),
  } as Parameters<typeof loader>[0]);
}
function notify(key: string) {
  return createNotifications(
    database(),
    {
      sourceEventKey: key,
      kind: "question_created",
      lessonId: fixture.lesson.id,
      questionId: fixture.question.id,
    },
    [fixture.user.id]
  )[0];
}

test("page is gated, requires sign-in and opening it does not mark anything read", async () => {
  const row = notify("a");
  expect(await page()).toMatchObject({
    items: [{ id: row.id, readAt: null }],
    unreadCount: 1,
    unavailable: false,
    selectedId: null,
  });
  expect(await page(`?id=${row.id}`)).toMatchObject({
    item: { id: row.id, readAt: null },
    unreadCount: 1,
  });
  await expect(page("", null)).rejects.toMatchObject({
    init: { status: 401 },
  });
  vi.stubEnv("CADENCE_NOTIFICATIONS_ENABLED", "false");
  await expect(page()).rejects.toMatchObject({ init: { status: 404 } });
});

test("unknown selection is unavailable without hiding the list; bad query values fall back", async () => {
  notify("a");
  expect(await page("?id=9999&filter=bogus&cursor=nope")).toMatchObject({
    unavailable: true,
    item: null,
    filter: "all",
    items: [{}],
  });
});

test("unread filter and pagination follow the shared read interface", async () => {
  for (let i = 0; i < 21; i++) notify(`n${i}`);
  const first = await page("?filter=unread");
  expect(first.items).toHaveLength(20);
  const next = await page(
    `?filter=unread&cursor=${encodeURIComponent(first.nextCursor ?? "")}`
  );
  expect(next).toMatchObject({ unreadCount: 21, nextCursor: null });
  expect(next.items).toHaveLength(1);
});
