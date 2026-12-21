// @ts-nocheck
import { describe, it } from "vitest";
import { RuleTester } from "oxlint/plugins-dev";
import plugin from "./oxlint-plugin";

RuleTester.describe = describe;
RuleTester.it = it;

new RuleTester().run("no-dynamic-sql-raw", plugin.rules["no-dynamic-sql-raw"], {
  valid: [
    `sql.raw("DESC")`,
    "sql.raw(`DESC`)",
    "sql`title LIKE ${search}`",
    "other.raw(`${search}`)",
    `import { sql as s } from "other-lib"; s.raw(search)`,
  ],
  invalid: [
    "sql.raw(`title LIKE '%${search}%'`)",
    `sql.raw("title LIKE '" + search + "'")`,
    "sql.raw(search)",
    "sql.raw(buildClause())",
    "sql.raw()",
    `import { sql as s } from "drizzle-orm"; s.raw(search)`,
    `import * as d from "drizzle-orm"; d.sql.raw(search)`,
    `sql["raw"](search)`,
  ].map((code) => ({ code, errors: [{ messageId: "dynamic" }] })),
});
