import { db } from "~/db";
import { getShowcase, type Db } from "./lib/showcase";

export type { Showcase, ShowcaseCourse } from "./lib/showcase";

/**
 * The landing page bound to a database. The app uses `landingPage`, which
 * reads the app database; tests build their own against a test database.
 */
export function createLandingPage(database: Db) {
  return {
    getShowcase: () => getShowcase(database),
  };
}

export const landingPage = createLandingPage(db);
