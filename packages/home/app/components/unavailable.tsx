import { Alert, AlertAction, AlertDescription } from "@poc/ui/components/alert";
import { Button } from "@poc/ui/components/button";
import { useRevalidator } from "react-router";

/** While FGA doesn't answer: no cards, which fails closed, and a retry. */
export function Unavailable() {
  const revalidator = useRevalidator();
  return (
    <Alert>
      <AlertDescription>
        Home couldn’t check which Apps you can use. Try again in a moment.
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
