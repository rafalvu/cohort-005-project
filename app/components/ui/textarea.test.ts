import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, it, expect } from "vitest";
import { Textarea } from "./textarea";

function render(props: ComponentProps<"textarea">) {
  return renderToStaticMarkup(createElement(Textarea, props));
}

describe("Textarea height", () => {
  it("is at least as tall as the rows asked for", () => {
    expect(render({ rows: 6 })).toContain(
      "min-height:max(4rem, calc(6lh + 1rem + 2px))"
    );
  });

  it("sets no minimum of its own without rows", () => {
    expect(render({})).not.toContain("min-height:");
  });

  it("lets the caller's style win", () => {
    const html = render({ rows: 6, style: { minHeight: "10px" } });

    expect(html).toContain('style="min-height:10px"');
  });
});
