import { ArrowPathIcon } from "@heroicons/react/20/solid";
import { cn } from "cn";

/**
 * A spinning icon, decorative: whatever shows it supplies the status and its
 * text (`role="status"` and "Loading…", say).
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
