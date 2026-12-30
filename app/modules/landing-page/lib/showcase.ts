import { count, desc, eq, inArray } from "drizzle-orm";
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import * as schema from "~/db/schema";
import {
  categories,
  courses,
  CourseStatus,
  lessons,
  modules,
  users,
} from "~/db/schema";

export type Db = BetterSQLite3Database<typeof schema>;

export type ShowcaseCourse = {
  id: number;
  title: string;
  slug: string;
  description: string;
  coverImageUrl: string | null;
  instructorName: string;
  lessonCount: number;
};

export type Showcase = {
  /** The newest published course, shown beside the headline. */
  spotlight: ShowcaseCourse | null;
  /** The next newest, so that no course appears twice on the page. */
  featured: ShowcaseCourse[];
  totalCourses: number;
  totalCategories: number;
};

const FEATURED_LIMIT = 3;

export function getShowcase(db: Db): Showcase {
  const published = eq(courses.status, CourseStatus.Published);

  const newest = db
    .select({
      id: courses.id,
      title: courses.title,
      slug: courses.slug,
      description: courses.description,
      coverImageUrl: courses.coverImageUrl,
      instructorName: users.name,
    })
    .from(courses)
    .innerJoin(users, eq(courses.instructorId, users.id))
    .where(published)
    .orderBy(desc(courses.createdAt), desc(courses.id))
    .limit(1 + FEATURED_LIMIT)
    .all();

  const lessonCounts = new Map(
    db
      .select({ courseId: modules.courseId, total: count() })
      .from(lessons)
      .innerJoin(modules, eq(lessons.moduleId, modules.id))
      .where(
        inArray(
          modules.courseId,
          newest.map((course) => course.id)
        )
      )
      .groupBy(modules.courseId)
      .all()
      .map((row) => [row.courseId, row.total])
  );

  const [spotlight = null, ...featured] = newest.map((course) => ({
    ...course,
    lessonCount: lessonCounts.get(course.id) ?? 0,
  }));

  const publishedTotal = db
    .select({ total: count() })
    .from(courses)
    .where(published)
    .get();
  const categoryTotal = db.select({ total: count() }).from(categories).get();

  return {
    spotlight,
    featured,
    totalCourses: publishedTotal?.total ?? 0,
    totalCategories: categoryTotal?.total ?? 0,
  };
}
