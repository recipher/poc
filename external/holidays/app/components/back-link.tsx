import { ArrowLeftIcon } from "@heroicons/react/20/solid";
import { cn } from "@poc/ui/lib/utils";
import { Link, type To } from "react-router";

/**
 * A column's ←, to the column above, labelled `label`. `className`, if
 * given, hides it while that column shows.
 */
export function BackLink({
  to,
  label,
  className,
}: {
  to: To;
  label: string;
  className?: string;
}) {
  return (
    <Link
      to={to}
      aria-label={label}
      className={cn(
        "-ml-2 inline-flex size-9 shrink-0 items-center justify-center self-start rounded-md hover:bg-muted",
        className,
      )}
    >
      <ArrowLeftIcon aria-hidden className="size-5" />
    </Link>
  );
}
