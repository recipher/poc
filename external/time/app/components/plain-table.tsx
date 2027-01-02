import { TableCell, TableHead, TableRow } from "@poc/ui/components/table";
import { cn } from "@poc/ui/lib/utils";
import type { ComponentProps } from "react";

/*
  A `Table`'s rows and cells for one that's read, not picked from, whose text
  wraps: each cell draws its own lines, so that those of a pinned column stay
  with it, in a `Table` with `border-separate border-spacing-0`.
*/

export function PlainRow({ className, ...props }: ComponentProps<"tr">) {
  return (
    <TableRow
      className={cn(
        "hover:bg-transparent has-aria-expanded:bg-transparent",
        className,
      )}
      {...props}
    />
  );
}

export function PlainHead({ className, ...props }: ComponentProps<"th">) {
  return (
    <TableHead
      className={cn("h-auto p-0 align-top whitespace-normal", className)}
      {...props}
    />
  );
}

export function PlainCell({ className, ...props }: ComponentProps<"td">) {
  return (
    <TableCell
      className={cn("align-top whitespace-normal", className)}
      {...props}
    />
  );
}
