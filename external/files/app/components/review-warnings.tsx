import { ExclamationTriangleIcon } from "@heroicons/react/16/solid";
import { Alert, AlertDescription, AlertTitle } from "@poc/ui/components/alert";
import { Button } from "@poc/ui/components/button";

import type { Counterparty } from "../data/files.server";
import { sendRefusals } from "../lib/sending";
import type { ReviewAnswer } from "../lib/use-review";
import { RecordBasisLink } from "./record-basis-link";

/** Why it can't be sent, or what suggests a mistake, if anything. */
export function ReviewWarnings({
  answer,
  counterparty,
  legalEntity,
  administrator,
  onTryAgain,
}: {
  answer: ReviewAnswer;
  counterparty: Counterparty;
  legalEntity?: string;
  /** Whether the User may record an Overseas basis. */
  administrator: boolean;
  onTryAgain: () => void;
}) {
  if (!answer.ok && answer.failure === "unanswered") {
    return (
      <Alert variant="destructive">
        <AlertTitle>Files couldn’t check this</AlertTitle>
        <AlertDescription>
          Nothing has been sent.
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-2 w-fit"
            onClick={onTryAgain}
          >
            Try again
          </Button>
        </AlertDescription>
      </Alert>
    );
  }
  const warnings = answer.ok
    ? [
        ...(answer.value.firstSend
          ? [
              `We’ve never sent ${counterparty.name} anything before. Check it’s who you mean.`,
            ]
          : []),
        ...answer.value.named.map(
          ({ file, worker }) =>
            `“${file}” names ${worker}, another worker at ${legalEntity}.`,
        ),
      ]
    : [sendRefusals[answer.failure as keyof typeof sendRefusals]];
  if (warnings.length === 0) return null;
  return (
    <Alert className="border-amber-500/40 bg-amber-500/5">
      <ExclamationTriangleIcon aria-hidden className="size-4" />
      <AlertTitle>
        {answer.ok ? "Check before you send" : "You can’t send to them"}
      </AlertTitle>
      <AlertDescription>
        {warnings.map((warning) => (
          <p key={warning}>{warning}</p>
        ))}
        {administrator &&
          !answer.ok &&
          answer.failure === "noOverseasBasis" && (
            <RecordBasisLink payrollProviderId={counterparty.id} />
          )}
      </AlertDescription>
    </Alert>
  );
}
