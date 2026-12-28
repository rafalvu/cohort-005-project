import * as React from "react";

import { cn } from "~/lib/utils";

function Textarea({
  className,
  rows,
  style,
  ...props
}: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      rows={rows}
      style={{ "--textarea-rows": rows, ...style } as React.CSSProperties}
      className={cn(
        // `field-sizing-content` makes the browser ignore `rows`, so the minimum
        // height restates it (plus padding and border). A class, not an inline
        // style, so that a caller's `min-h-*` still wins.
        "border-input placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-ring/50 aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive dark:bg-input/30 flex field-sizing-content min-h-[max(4rem,calc(var(--textarea-rows,0)*1lh+1rem+2px))] w-full rounded-md border bg-transparent px-3 py-2 text-base shadow-xs transition-[color,box-shadow] outline-none focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50 md:text-sm",
        className
      )}
      {...props}
    />
  );
}

export { Textarea };
