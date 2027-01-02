import * as React from "react";
import {
  ExclamationCircleIcon,
  ExclamationTriangleIcon,
  InformationCircleIcon,
} from "@heroicons/react/16/solid";
import { cn } from "cn";

import type { Tone } from "../lib/tone";

type AlertTone = Extract<Tone, "neutral" | "warning" | "critical">;

const looks: Record<
  AlertTone,
  { edge: string; mark: string; Icon: typeof InformationCircleIcon }
> = {
  neutral: {
    edge: "border-l-neutral-mark",
    mark: "text-neutral-mark",
    Icon: InformationCircleIcon,
  },
  warning: {
    edge: "border-l-warning-mark",
    mark: "text-warning-mark",
    Icon: ExclamationTriangleIcon,
  },
  critical: {
    edge: "border-l-critical-mark",
    mark: "text-critical-mark",
    Icon: ExclamationCircleIcon,
  },
};

/**
 * The message box on a page, holding an `AlertTitle`, an `AlertDescription` or
 * both. It draws its tone's icon itself. `neutral` is plain information,
 * `warning` that the User can still go on, or it can wait, and `critical` that
 * something failed, was refused or has stopped. There's none for success: use
 * a toast. An error with one field goes on its `FormField`.
 *
 * Its `role` is `alert`, which interrupts a screen reader: pass `role="note"`
 * for one that's there when the page opens.
 */
function Alert({
  className,
  tone = "neutral",
  children,
  ...props
}: React.ComponentProps<"div"> & { tone?: AlertTone }) {
  const { edge, mark, Icon } = looks[tone];
  return (
    <div
      data-slot="alert"
      data-tone={tone}
      role="alert"
      className={cn(
        "relative grid w-full grid-cols-[auto_1fr] gap-x-2.5 gap-y-0.5 rounded-r-lg border border-l-4 bg-card px-4 py-3 text-left text-sm text-card-foreground has-data-[slot=alert-action]:pr-18",
        edge,
        className,
      )}
      {...props}
    >
      <Icon
        aria-hidden
        className={cn("row-span-2 size-4 translate-y-0.5", mark)}
      />
      {children}
    </div>
  );
}

function AlertTitle({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-title"
      className={cn(
        "col-start-2 font-medium [&_a]:underline [&_a]:underline-offset-3 [&_a]:hover:text-foreground",
        className,
      )}
      {...props}
    />
  );
}

function AlertDescription({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-description"
      className={cn(
        "col-start-2 text-sm text-balance text-muted-foreground md:text-pretty [&_a:not([data-slot=button])]:underline [&_a:not([data-slot=button])]:underline-offset-3 [&_a:not([data-slot=button])]:hover:text-foreground [&_p:not(:last-child)]:mb-4",
        className,
      )}
      {...props}
    />
  );
}

function AlertAction({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-action"
      className={cn("absolute top-2.5 right-3", className)}
      {...props}
    />
  );
}

export { Alert, AlertTitle, AlertDescription, AlertAction };
