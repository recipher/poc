import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";
import { Slot } from "radix-ui";

import type { Tone } from "../lib/tone";

const badgeVariants = cva(
  "group/badge inline-flex h-5 w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-4xl border border-transparent px-2 py-0.5 text-xs font-medium whitespace-nowrap transition-all focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 aria-invalid:border-critical-mark aria-invalid:ring-critical-mark/20 dark:aria-invalid:ring-critical-mark/40 [&>svg]:pointer-events-none [&>svg]:size-3!",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground [a]:hover:bg-primary/80",
        secondary:
          "bg-secondary text-secondary-foreground [a]:hover:bg-secondary/80",
        outline:
          "border-border text-foreground [a]:hover:bg-muted [a]:hover:text-muted-foreground",
        ghost:
          "hover:bg-muted hover:text-muted-foreground dark:hover:bg-muted/50",
        link: "text-primary underline-offset-4 hover:underline",
      },
      tone: {
        neutral:
          "border-neutral-edge text-neutral-text [a]:hover:bg-muted [a]:hover:text-muted-foreground",
        progress: "bg-progress-fill text-progress-text",
        success: "bg-success-fill text-success-text",
        warning: "bg-warning-fill text-warning-text",
        critical: "bg-critical-fill text-critical-text",
      } satisfies Record<Tone, string>,
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

/**
 * A short label. Give a state its `tone`, chosen by what the `Tone`s mean.
 * `variant` is for anything that isn't a state, such as a kind or a marker,
 * and has no effect beside a `tone`. A state that more than one App shows has
 * a badge of its own in `patterns`, such as `WorkerStatusBadge`.
 */
function Badge({
  className,
  variant = "default",
  tone,
  asChild = false,
  ...props
}: React.ComponentProps<"span"> &
  VariantProps<typeof badgeVariants> & {
    asChild?: boolean;
  }) {
  const Comp = asChild ? Slot.Root : "span";

  return (
    <Comp
      data-slot="badge"
      data-variant={tone ? undefined : variant}
      data-tone={tone ?? undefined}
      className={cn(
        badgeVariants(tone ? { variant: null, tone } : { variant }),
        className,
      )}
      {...props}
    />
  );
}

export { Badge, badgeVariants };
