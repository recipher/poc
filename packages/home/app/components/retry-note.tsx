import { TryAgain } from "./try-again";

/**
 * A muted line saying what Home couldn't show, with a retry that loads the
 * page's data again. `waiting` is whether another answer is already on its
 * way.
 */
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
