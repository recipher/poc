import * as React from "react";
import { cn } from "cn";

import type { Tone } from "../lib/tone";

const marks: Record<Tone, string> = {
  neutral: "border-neutral-mark",
  progress:
    "border-progress-mark bg-linear-to-r from-progress-mark from-50% to-transparent to-50%",
  success: "border-success-mark bg-success-mark",
  warning: "border-warning-mark bg-warning-mark",
  critical: "border-critical-mark bg-critical-mark",
};

/**
 * A state's Tone as a dot, where a `Badge` would be too much. Hollow is
 * `neutral` and half-filled is `progress`, so they differ by shape as well as
 * colour. It's hidden from screen readers: always put the state's name beside
 * it.
 */
function StatusDot({
  tone,
  className,
  ...props
}: Omit<React.ComponentProps<"span">, "children"> & { tone: Tone }) {
  return (
    <span
      data-slot="status-dot"
      data-tone={tone}
      aria-hidden
      className={cn(
        "inline-block size-2 shrink-0 rounded-full border-[1.5px] bg-origin-border",
        marks[tone],
        className,
      )}
      {...props}
    />
  );
}

export { StatusDot };
