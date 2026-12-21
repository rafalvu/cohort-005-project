// @ts-nocheck
import { definePlugin, defineRule } from "@oxlint/plugins";
import type { ESTree } from "@oxlint/plugins";

// `sql.raw` skips Drizzle's parameterisation, so any value built at runtime
// is a SQL injection. Only a string literal, or a template literal with no
// `${}` expressions, is allowed. Dynamic values belong in the `sql` tagged
// template, which binds them as parameters.
function isStaticString(node: ESTree.Node | undefined): boolean {
  if (!node) return false;
  if (node.type === "Literal") return typeof node.value === "string";
  if (node.type === "TemplateLiteral") return node.expressions.length === 0;
  return false;
}

function propertyName(node: ESTree.MemberExpression): string | null {
  if (!node.computed && node.property.type === "Identifier") {
    return node.property.name;
  }
  if (
    node.property.type === "Literal" &&
    typeof node.property.value === "string"
  ) {
    return node.property.value;
  }
  return null;
}

// Local names bound to Drizzle's `sql` (`import { sql as s }`) and to the
// module itself (`import * as d`). A bare `sql` always counts, so a re-export
// from another module is still covered.
type DrizzleBindings = { sqlNames: Set<string>; namespaces: Set<string> };

function collectDrizzleBindings(
  node: ESTree.ImportDeclaration,
  bindings: DrizzleBindings
) {
  const source = node.source.value;
  if (source !== "drizzle-orm" && !source.startsWith("drizzle-orm/")) return;
  for (const specifier of node.specifiers) {
    if (specifier.type === "ImportNamespaceSpecifier") {
      bindings.namespaces.add(specifier.local.name);
    } else if (
      specifier.type === "ImportSpecifier" &&
      specifier.imported.type === "Identifier" &&
      specifier.imported.name === "sql"
    ) {
      bindings.sqlNames.add(specifier.local.name);
    }
  }
}

function isSqlObject(node: ESTree.Node, bindings: DrizzleBindings): boolean {
  if (node.type === "Identifier") return bindings.sqlNames.has(node.name);
  return (
    node.type === "MemberExpression" &&
    node.object.type === "Identifier" &&
    bindings.namespaces.has(node.object.name) &&
    propertyName(node) === "sql"
  );
}

function isSqlRaw(callee: ESTree.Node, bindings: DrizzleBindings): boolean {
  return (
    callee.type === "MemberExpression" &&
    propertyName(callee) === "raw" &&
    isSqlObject(callee.object, bindings)
  );
}

const noDynamicSqlRaw = defineRule({
  meta: {
    type: "problem",
    messages: {
      dynamic:
        "sql.raw only accepts a static string. Interpolate runtime values with the sql`` tagged template so Drizzle binds them as parameters.",
    },
  },
  create(context) {
    const bindings: DrizzleBindings = {
      sqlNames: new Set(["sql"]),
      namespaces: new Set(),
    };
    return {
      ImportDeclaration(node) {
        collectDrizzleBindings(node, bindings);
      },
      CallExpression(node) {
        if (!isSqlRaw(node.callee, bindings)) return;
        if (isStaticString(node.arguments[0])) return;
        context.report({ node, messageId: "dynamic" });
      },
    };
  },
});

export default definePlugin({
  meta: { name: "cadence" },
  rules: { "no-dynamic-sql-raw": noDynamicSqlRaw },
});
