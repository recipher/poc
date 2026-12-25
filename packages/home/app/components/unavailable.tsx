import { Alert, AlertAction, AlertDescription } from "@poc/ui/components/alert";
import { Button } from "@poc/ui/components/button";
import { useRevalidator } from "react-router";

/**
 * While FGA doesn't say `what`: that Home couldn't check it, and a retry, in
 * place of anything it would decide, which fails closed.
 */
export function Unavailable({ what }: { what: string }) {
  const revalidator = useRevalidator();
  return (
    <Alert>
      <AlertDescription>
        Home couldn’t check {what}. Try again in a moment.
      </AlertDescription>
      <AlertAction>
        <Button
          size="sm"
          variant="outline"
          disabled={revalidator.state === "loading"}
          onClick={() => void revalidator.revalidate()}
        >
          Try again
        </Button>
      </AlertAction>
    </Alert>
  );
}
