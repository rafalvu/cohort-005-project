import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, it, expect } from "vitest";
import { Textarea } from "./textarea";

function render(props: ComponentProps<"textarea">) {
  return renderToStaticMarkup(createElement(Textarea, props));
}

describe("Textarea height", () => {
  it("hands the rows asked for to the minimum height", () => {
    const html = render({ rows: 6 });

    expect(html).toContain("--textarea-rows:6");
    expect(html).toContain("var(--textarea-rows,0)");
  });

  it("lets the caller's min-height class win", () => {
    const html = render({ rows: 6, className: "min-h-40" });

    expect(html).toContain("min-h-40");
    expect(html).not.toContain("var(--textarea-rows");
  });
});
