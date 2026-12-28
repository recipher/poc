import { Alert, AlertDescription, AlertTitle } from "@poc/ui/components/alert";
import { Button } from "@poc/ui/components/button";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";

import type { Counterparty } from "../data/files.server";
import { detailOf } from "../lib/counterparties";
import { fileKinds } from "../lib/file-kinds";
import { type Recipient, sendRefusals } from "../lib/sending";
import { maxFiles, maySend } from "../lib/transfers";
import { useReview } from "../lib/use-review";
import { useSend } from "../lib/use-send";
import { FilesField } from "./files-field";
import { type RecipientChoices, RecipientFields } from "./recipient-fields";
import { RecordBasisLink } from "./record-basis-link";
import { ReviewWarnings } from "./review-warnings";
import { FilesToSend, Openers, SendingTo } from "./send-review";
import { WordsFields } from "./words-fields";

const steps = [
  { name: "who", heading: "Who are you sending to?" },
  { name: "files", heading: "What are you sending?" },
  { name: "review", heading: "Is this right?" },
] as const;

/**
 * Sends a Transfer as our staff, in three steps: whom it's to, its files and
 * words, then a review of all of it, whose button names the recipient (ADR
 * 0115). While it uploads the form is locked, and its page has to stay open.
 */
export function SendForm({
  administrator,
  onLegalEntity,
  ...choices
}: RecipientChoices & {
  /** Whether the User may record an Overseas basis. */
  administrator: boolean;
  /** Chooses another Legal Entity, `null` for none, or takes it back. */
  onLegalEntity: (id: string | null | undefined) => void;
}) {
  const { legalEntities, operationsTeams, legalEntityId } = choices;
  const [at, setAt] = useState(0);
  const [counterparty, setCounterparty] = useState<Counterparty>();
  const [operationsTeamId, setOperationsTeam] = useState<string>();
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const sender = useSend();
  const { send, sending, problem } = sender;
  const step = steps[at]!;

  const heading = useRef<HTMLHeadingElement>(null);
  const shown = useRef(at);
  useEffect(() => {
    // A reader hears the new step, but not on opening the page.
    if (shown.current !== at) heading.current?.focus();
    shown.current = at;
  }, [at]);

  const recipient = recipientOf({
    counterparty,
    legalEntityId,
    operationsTeamId,
  });
  const kinds = fileKinds.filter(
    (kind) => !counterparty || maySend(kind, counterparty.type),
  );
  // A File kind picked before a change of recipient may not go to this one.
  const files = sender.files.map((each) =>
    each.kind && !kinds.includes(each.kind)
      ? { ...each, kind: undefined }
      : each,
  );
  const filesReady =
    title.trim() !== "" &&
    files.length > 0 &&
    files.length <= maxFiles &&
    files.every((each) => each.kind && !each.problem && !each.checking);
  const { answer, tryAgain } = useReview(
    recipient && step.name !== "files"
      ? {
          ...recipient,
          fileNames:
            step.name === "review" ? files.map(({ file }) => file.name) : [],
        }
      : undefined,
  );
  const ready = step.name === "files" ? filesReady : answer?.ok === true;

  const legalEntity = legalEntities.find(({ id }) => id === legalEntityId);
  const team = operationsTeams.find(({ id }) => id === operationsTeamId);
  const uploaded = files.filter(({ receipt }) => receipt).length;
  const goTo = (next: number) => {
    sender.forget();
    setAt(next);
  };

  return (
    <form
      aria-label="Send files"
      className="flex max-w-2xl flex-col gap-6"
      onSubmit={(event) => {
        event.preventDefault();
        if (!ready || !recipient || sending) return;
        if (step.name === "review")
          void send({ ends: recipient, title, message });
        else goTo(at + 1);
      }}
    >
      <div>
        <p className="text-sm text-muted-foreground">
          Step {at + 1} of {steps.length}
        </p>
        <h2
          ref={heading}
          tabIndex={-1}
          className="text-xl font-semibold outline-none"
        >
          {step.heading}
        </h2>
        {step.name === "files" && counterparty && (
          <p className="mt-1 text-sm">
            To{" "}
            <span className="font-medium">
              {counterparty.name}, {detailOf(counterparty)}
            </span>
          </p>
        )}
      </div>
      {step.name === "who" && (
        <RecipientFields
          {...choices}
          onLegalEntity={(chosen) => {
            setCounterparty(undefined);
            setOperationsTeam(undefined);
            onLegalEntity(chosen);
          }}
          operationsTeamId={operationsTeamId}
          onOperationsTeam={setOperationsTeam}
          counterparty={counterparty}
          onCounterparty={setCounterparty}
        />
      )}
      {step.name === "files" && (
        <>
          <FilesField
            files={files}
            kinds={kinds}
            onAdd={sender.add}
            onRemove={sender.remove}
            onKind={sender.setKind}
            sending={sending}
          />
          <WordsFields
            title={title}
            onTitle={setTitle}
            message={message}
            onMessage={setMessage}
          />
        </>
      )}
      {step.name === "review" && counterparty && (
        <SendingTo
          counterparty={counterparty}
          about={
            legalEntity
              ? `About ${legalEntity.name}`
              : `About no legal entity, from ${team?.name}`
          }
        />
      )}
      {answer && counterparty && (
        <ReviewWarnings
          answer={answer}
          counterparty={counterparty}
          legalEntity={legalEntity?.name}
          administrator={administrator}
          onTryAgain={tryAgain}
        />
      )}
      {step.name === "review" && (
        <>
          {answer?.ok && <Openers openers={answer.value.openers} />}
          <FilesToSend files={files} sending={sending} />
          {problem && (
            <Alert variant="destructive">
              <AlertTitle>Not sent</AlertTitle>
              <AlertDescription>
                {problem}
                {administrator &&
                  counterparty &&
                  problem === sendRefusals.noOverseasBasis && (
                    <RecordBasisLink payrollProviderId={counterparty.id} />
                  )}
              </AlertDescription>
            </Alert>
          )}
        </>
      )}
      <div className="flex items-center justify-between gap-4 border-t pt-4">
        {at === 0 ? (
          <Button variant="ghost" asChild>
            <Link to="/">Cancel</Link>
          </Button>
        ) : (
          <Button
            type="button"
            variant="ghost"
            disabled={sending}
            onClick={() => goTo(at - 1)}
          >
            Back
          </Button>
        )}
        <p role="status" className="text-sm text-muted-foreground">
          {sending
            ? uploaded < files.length
              ? `Uploading file ${uploaded + 1} of ${files.length}. Keep this page open.`
              : "Sending…"
            : recipient && step.name !== "files" && !answer && "Checking…"}
        </p>
        <Button
          type="submit"
          className="h-auto min-h-9 max-w-xs whitespace-normal"
          disabled={!ready || sending}
          // The second click of a double one on Next would land on Send.
          onClick={(event) => event.detail > 1 && event.preventDefault()}
        >
          {step.name === "review" ? `Send to ${counterparty?.name}` : "Next"}
        </Button>
      </div>
    </form>
  );
}

/** Whom it's to, once everything that says so has been chosen. */
function recipientOf({
  counterparty,
  legalEntityId,
  operationsTeamId,
}: {
  counterparty?: Counterparty;
  legalEntityId?: string | null;
  operationsTeamId?: string;
}): Recipient | undefined {
  if (!counterparty) return undefined;
  const { type, id } = counterparty;
  if (legalEntityId) return { legalEntityId, counterparty: { type, id } };
  return legalEntityId === null && operationsTeamId
    ? { operationsTeamId, counterparty: { type, id } }
    : undefined;
}
