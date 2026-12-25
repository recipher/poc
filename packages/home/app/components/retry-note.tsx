import { Button } from "@poc/ui/components/button";
import { useRevalidator } from "react-router";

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
  const revalidator = useRevalidator();
  return (
    <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
      {children}
      <Button
        size="xs"
        variant="outline"
        disabled={waiting || revalidator.state === "loading"}
        onClick={() => void revalidator.revalidate()}
      >
        Try again
      </Button>
    </p>
  );
}
