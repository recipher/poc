import { cn } from "cn";

/**
 * An icon and a line in the middle of a space with nothing in it: a list with no
 * records, or a page with nothing chosen. For one empty value or cell write
 * "None yet", and for something that went wrong use an `Alert`.
 */
function EmptyState({
  icon: Icon,
  className,
  children,
}: {
  icon: React.ComponentType<React.ComponentProps<"svg">>;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center gap-2 py-16 text-center text-muted-foreground",
        className,
      )}
    >
      <Icon aria-hidden className="size-5" />
      <p>{children}</p>
    </div>
  );
}

export { EmptyState };
