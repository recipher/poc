import { cn } from "cn";

/**
 * A grey block in the place and size of what's loading, for when there's nothing
 * older to show. Use a `Spinner` where the shape isn't known, or within a control.
 * Say that it's loading in words too: screen readers get nothing from this.
 */
function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      className={cn("animate-pulse rounded-md bg-foreground/12", className)}
      {...props}
    />
  );
}

export { Skeleton };
