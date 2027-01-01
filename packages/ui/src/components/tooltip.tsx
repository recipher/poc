"use client";

import * as React from "react";
import { cn } from "cn";
import { Tooltip as TooltipPrimitive } from "radix-ui";

import type { Tone } from "../lib/tone";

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

/**
 * A few words on hover or focus, such as what an icon button does. A touch screen
 * never shows it, so nothing may depend on it: a field's hint goes in its
 * `FormField`, and anything to click in a `Popover`. It doesn't name its button,
 * which needs its own `aria-label`. It needs a `TooltipProvider` above it.
 */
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
 * Each Tone's body, then its arrow's background and fill, and the body's
 * border on the arrow's two outer sides: the arrow is a square turned 45°, its
 * right and bottom sides the point, so the outline runs unbroken round the
 * pointer. A bordered arrow sits a pixel further out than the default's, its
 * border meeting the body's edge.
 */
const looks: Record<Tone | "default", [string, string]> = {
  default: [
    "bg-foreground text-background",
    "translate-y-[calc(-50%_-_2px)] bg-foreground fill-foreground",
  ],
  neutral: [
    "border border-neutral-edge bg-neutral-fill text-neutral-text",
    "translate-y-[calc(-50%_-_1px)] border-r border-b border-neutral-edge bg-neutral-fill fill-neutral-fill",
  ],
  progress: [
    "border border-progress-edge bg-progress-fill text-progress-text",
    "translate-y-[calc(-50%_-_1px)] border-r border-b border-progress-edge bg-progress-fill fill-progress-fill",
  ],
  success: [
    "border border-success-edge bg-success-fill text-success-text",
    "translate-y-[calc(-50%_-_1px)] border-r border-b border-success-edge bg-success-fill fill-success-fill",
  ],
  warning: [
    "border border-warning-edge bg-warning-fill text-warning-text",
    "translate-y-[calc(-50%_-_1px)] border-r border-b border-warning-edge bg-warning-fill fill-warning-fill",
  ],
  critical: [
    "border border-critical-edge bg-critical-fill text-critical-text",
    "translate-y-[calc(-50%_-_1px)] border-r border-b border-critical-edge bg-critical-fill fill-critical-fill",
  ],
};

/** Pass a `tone` when the tooltip is about a state; leave it out otherwise. */
function TooltipContent({
  className,
  sideOffset = 0,
  tone,
  children,
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.Content> & {
  tone?: Tone | undefined;
}) {
  const [body, arrow] = looks[tone ?? "default"];
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Content
        data-slot="tooltip-content"
        data-tone={tone}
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
