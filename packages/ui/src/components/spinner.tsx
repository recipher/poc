import { ArrowPathIcon } from "@heroicons/react/20/solid";
import { cn } from "cn";

/**
 * Something is under way, for a small space or a control. It's hidden from screen
 * readers, so put words beside it. Use `Skeleton` for content whose shape is known.
 */
function Spinner({ className, ...props }: React.ComponentProps<"svg">) {
  return (
    <ArrowPathIcon
      data-slot="spinner"
      aria-hidden
      className={cn("size-5 animate-spin", className)}
      {...props}
    />
  );
}

export { Spinner };
