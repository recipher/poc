import { cn } from "cn";

/**
 * What a list shows when it has nothing in it: a muted icon (a Heroicon
 * from `20/solid`, drawn at `size-5`) above a sentence, centred.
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
