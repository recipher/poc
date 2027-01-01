import { cn } from "cn";

/**
 * How many there are, as a small grey badge after the label of a heading or tab, and
 * nothing at zero. A `TabBar` draws it from a tab's `count`, and a `ListAndDetail`
 * from a group's. A count that needs a look, such as "3 to decide", is a `Badge` with
 * its `tone`, in words.
 */
function Count({ of, className }: { of: number; className?: string }) {
  if (of <= 0) return null;
  return (
    <>
      {/* So that it's read as a word of its own. */}{" "}
      <span
        data-slot="count"
        className={cn(
          "ml-0.5 inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full bg-foreground/10 px-1 text-2xs font-medium text-foreground tabular-nums",
          className,
        )}
      >
        {of}
      </span>
    </>
  );
}

export { Count };
