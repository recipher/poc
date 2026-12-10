import { ArchiveBoxIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@poc/ui/components/tooltip";
import { useId } from "react";

/**
 * An Archive button that can't be used, saying `why` in a tooltip and as
 * its description. A disabled button gets no pointer events, so a
 * focusable wrapper shows the tooltip, on hover and on focus.
 */
export function DisabledArchiveButton({ why }: { why: string }) {
  const description = useId();
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <span tabIndex={0} className="inline-flex rounded-md">
            <Button
              variant="outline"
              size="sm"
              disabled
              aria-describedby={description}
            >
              <ArchiveBoxIcon aria-hidden className="size-4" />
              Archive
            </Button>
          </span>
        </TooltipTrigger>
        <TooltipContent>{why}</TooltipContent>
      </Tooltip>
      <span id={description} className="sr-only">
        {why}
      </span>
    </TooltipProvider>
  );
}
