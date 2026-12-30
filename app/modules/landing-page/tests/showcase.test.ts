import { describe, it, expect, beforeEach } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb, seedBaseData, type TestDb } from "~/test/setup";
import * as schema from "~/db/schema";
import { CourseStatus } from "~/db/schema";
import { markdown } from "~/lib/text";
import { createLandingPage } from "../index.server";

let db: TestDb;
let base: ReturnType<typeof seedBaseData>;

beforeEach(() => {
  db = createTestDb();
  base = seedBaseData(db);
  // Each test says which courses are published.
  db.update(schema.courses)
    .set({ status: CourseStatus.Draft })
    .where(eq(schema.courses.id, base.course.id))
    .run();
});

// ─── Fixtures ───

function addCourse(
  title: string,
  createdOn: string,
  status = CourseStatus.Published
) {
  return db
    .insert(schema.courses)
    .values({
      title,
      slug: title.toLowerCase(),
      description: title,
      salesCopy: markdown(title),
      instructorId: base.instructor.id,
      categoryId: base.category.id,
      status,
      createdAt: `${createdOn}T12:00:00.000Z`,
    })
    .returning()
    .get();
}

function addLessons(courseId: number, howMany: number) {
  const module = db
    .insert(schema.modules)
    .values({ courseId, title: "Module", position: 1 })
    .returning()
    .get();
  for (let position = 1; position <= howMany; position++) {
    db.insert(schema.lessons)
      .values({ moduleId: module.id, title: "Lesson", position })
      .run();
  }
}

function showcase() {
  return createLandingPage(db).getShowcase();
}

describe("landing page showcase", () => {
  it("spotlights the newest published course and features the next three", () => {
    addCourse("Second", "2026-04-01");
    addCourse("Oldest", "2026-01-01");
    addCourse("Newest", "2026-05-01");
    addCourse("Fourth", "2026-02-01");
    addCourse("Third", "2026-03-01");
    addCourse("Unpublished", "2026-06-01", CourseStatus.Draft);

    const { spotlight, featured, totalCourses, totalCategories } = showcase();

    expect(spotlight?.title).toBe("Newest");
    expect(featured.map((c) => c.title)).toEqual(["Second", "Third", "Fourth"]);
    expect(totalCourses).toBe(5);
    expect(totalCategories).toBe(1);
  });

  it("counts each course's lessons across its modules", () => {
    const newest = addCourse("Newest", "2026-05-01");
    const older = addCourse("Older", "2026-04-01");
    addCourse("Empty", "2026-03-01");
    addLessons(newest.id, 2);
    addLessons(newest.id, 3);
    addLessons(older.id, 1);

    const { spotlight, featured } = showcase();

    expect(spotlight?.lessonCount).toBe(5);
    expect(featured.map((c) => c.lessonCount)).toEqual([1, 0]);
  });

  it("has no spotlight when nothing is published", () => {
    expect(showcase()).toMatchObject({
      spotlight: null,
      featured: [],
      totalCourses: 0,
    });
  });
});
