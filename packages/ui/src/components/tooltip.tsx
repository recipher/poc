"use client";

import * as React from "react";
import { cn } from "cn";
import { Tooltip as TooltipPrimitive } from "radix-ui";

function TooltipProvider({
  delayDuration = 0,
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.Provider>) {
  return (
    <TooltipPrimitive.Provider
      data-slot="tooltip-provider"
      delayDuration={delayDuration}
      {...props}
    />
  );
}

function Tooltip({
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.Root>) {
  return <TooltipPrimitive.Root data-slot="tooltip" {...props} />;
}

function TooltipTrigger({
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.Trigger>) {
  return <TooltipPrimitive.Trigger data-slot="tooltip-trigger" {...props} />;
}

/**
 * A tooltip's colour, its body and arrow drawn together: the foreground's
 * when none is given; `plain`, the page's background; or a tint, `green`,
 * `amber` or `red`, each with a border, for a tooltip that says a status.
 */
export type TooltipColour = "plain" | "green" | "amber" | "red";

/**
 * Each colour's body, then its arrow's background and fill, and for a
 * bordered body, the same border on the arrow's two outer sides: the arrow
 * is a square turned 45°, its right and bottom sides the point, so the
 * outline runs unbroken round the pointer; a bordered arrow sits a pixel
 * further out than the default's, its border meeting the body's edge.
 */
const colours: Record<TooltipColour | "default", [string, string]> = {
  default: [
    "bg-foreground text-background",
    "translate-y-[calc(-50%_-_2px)] bg-foreground fill-foreground",
  ],
  plain: [
    "border border-border bg-background text-muted-foreground",
    "translate-y-[calc(-50%_-_1px)] border-r border-b border-border bg-background fill-background",
  ],
  green: [
    "border border-emerald-400 bg-emerald-50 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950 dark:text-emerald-200",
    "translate-y-[calc(-50%_-_1px)] border-r border-b border-emerald-400 bg-emerald-50 fill-emerald-50 dark:border-emerald-700 dark:bg-emerald-950 dark:fill-emerald-950",
  ],
  amber: [
    "border border-amber-400 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200",
    "translate-y-[calc(-50%_-_1px)] border-r border-b border-amber-400 bg-amber-50 fill-amber-50 dark:border-amber-700 dark:bg-amber-950 dark:fill-amber-950",
  ],
  red: [
    "border border-red-300 bg-red-50 text-destructive dark:border-red-800 dark:bg-red-950",
    "translate-y-[calc(-50%_-_1px)] border-r border-b border-red-300 bg-red-50 fill-red-50 dark:border-red-800 dark:bg-red-950 dark:fill-red-950",
  ],
};

function TooltipContent({
  className,
  sideOffset = 0,
  colour,
  children,
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.Content> & {
  colour?: TooltipColour | undefined;
}) {
  const [body, arrow] = colours[colour ?? "default"];
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Content
        data-slot="tooltip-content"
        data-colour={colour}
        sideOffset={sideOffset}
        className={cn(
          "z-50 inline-flex w-fit max-w-xs origin-(--radix-tooltip-content-transform-origin) items-center gap-1.5 rounded-md px-3 py-1.5 text-xs has-data-[slot=kbd]:pr-1.5 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 **:data-[slot=kbd]:relative **:data-[slot=kbd]:isolate **:data-[slot=kbd]:z-50 **:data-[slot=kbd]:rounded-sm data-[state=delayed-open]:animate-in data-[state=delayed-open]:fade-in-0 data-[state=delayed-open]:zoom-in-95 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95",
          body,
          className,
        )}
        {...props}
      >
        {children}
        <TooltipPrimitive.Arrow
          className={cn("z-50 size-2.5 rotate-45 rounded-[2px]", arrow)}
        />
      </TooltipPrimitive.Content>
    </TooltipPrimitive.Portal>
  );
}

export { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger };
