import { cn } from "cn";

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
