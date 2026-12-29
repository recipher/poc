import { TryAgain } from "./try-again";

export function RetryNote({
  children,
  waiting,
}: {
  children: React.ReactNode;
  waiting: boolean;
}) {
  return (
    <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
      {children}
      <TryAgain size="xs" waiting={waiting} />
    </p>
  );
}
