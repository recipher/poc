import { Alert, AlertAction, AlertDescription } from "@poc/ui/components/alert";

import { TryAgain } from "./try-again";

/**
 * While FGA doesn't say `what`: that Home couldn't check it, and a retry, in
 * place of anything it would decide, which fails closed.
 */
export function Unavailable({ what }: { what: string }) {
  return (
    <Alert>
      <AlertDescription>
        Home couldn’t check {what}. Try again in a moment.
      </AlertDescription>
      <AlertAction>
        <TryAgain />
      </AlertAction>
    </Alert>
  );
}
