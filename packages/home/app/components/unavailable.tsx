import { TryAgain } from "./try-again";

/**
 * While FGA doesn't say `what`: that Home couldn't check it, and a retry, in
 * place of anything it would decide, which fails closed.
 */
export function Unavailable({ what }: { what: string }) {
  return (
    <div role="alert" className="flex items-center gap-4">
      <p className="text-sm text-muted-foreground">
        Home couldn’t check {what}. Try again in a moment.
      </p>
      <TryAgain />
    </div>
  );
}
