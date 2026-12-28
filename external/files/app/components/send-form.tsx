import { Alert, AlertDescription, AlertTitle } from "@poc/ui/components/alert";
import { Button } from "@poc/ui/components/button";
import { FormField } from "@poc/ui/components/form-field";
import { Input } from "@poc/ui/components/input";
import { Textarea } from "@poc/ui/components/textarea";
import { useId, useState } from "react";
import { Link } from "react-router";

import type { Counterparty, Named } from "../data/files.server";
import {
  type CounterpartyRef,
  maxFiles,
  maxMessageLength,
  maxTitleLength,
} from "../lib/transfers";
import { useSend } from "../lib/use-send";
import { FilesField } from "./files-field";
import { RecipientFields } from "./recipient-fields";

/**
 * Sends a Transfer: whom it's to, its files and its words, then Send, which
 * can be pressed once each part is there. While it uploads, the form is
 * locked, and its page has to stay open.
 */
export function SendForm({
  legalEntities,
  legalEntityId,
  onLegalEntity,
  counterparties,
}: {
  legalEntities: readonly Named[];
  /** The Legal Entity chosen, which the page's address holds. */
  legalEntityId?: string;
  onLegalEntity: (id: string) => void;
  counterparties?: readonly Counterparty[];
}) {
  const id = useId();
  const [counterparty, setCounterparty] = useState<CounterpartyRef>();
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const { files, add, remove, setKind, send, sending, problem } = useSend();

  const ready =
    legalEntityId !== undefined &&
    counterparty !== undefined &&
    title.trim() !== "" &&
    files.length > 0 &&
    files.length <= maxFiles &&
    files.every((each) => each.kind && !each.problem);
  const uploaded = files.filter(({ receipt }) => receipt).length;

  return (
    <form
      aria-label="Send files"
      className="flex max-w-2xl flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (!ready || sending) return;
        void send({
          recipient: { legalEntityId, counterparty },
          title,
          message,
        });
      }}
    >
      <RecipientFields
        legalEntities={legalEntities}
        legalEntityId={legalEntityId}
        onLegalEntity={(chosen) => {
          setCounterparty(undefined);
          onLegalEntity(chosen);
        }}
        counterparties={counterparties}
        counterparty={counterparty}
        onCounterparty={setCounterparty}
        disabled={sending}
      />
      <FilesField
        files={files}
        onAdd={add}
        onRemove={remove}
        onKind={setKind}
        sending={sending}
      />
      <FormField
        name="title"
        id={`${id}-title`}
        label="Title"
        hint="Leave out personal details, such as someone’s name."
      >
        {(control) => (
          <Input
            {...control}
            value={title}
            maxLength={maxTitleLength}
            disabled={sending}
            onChange={(event) => setTitle(event.target.value)}
          />
        )}
      </FormField>
      <FormField name="message" id={`${id}-message`} label="Message (optional)">
        {(control) => (
          <Textarea
            {...control}
            value={message}
            maxLength={maxMessageLength}
            disabled={sending}
            onChange={(event) => setMessage(event.target.value)}
          />
        )}
      </FormField>
      {problem && (
        <Alert variant="destructive">
          <AlertTitle>Not sent</AlertTitle>
          <AlertDescription>{problem}</AlertDescription>
        </Alert>
      )}
      <div className="flex items-center justify-between gap-4 border-t pt-4">
        <Button variant="ghost" asChild>
          <Link to="/">Cancel</Link>
        </Button>
        <p role="status" className="text-sm text-muted-foreground">
          {sending &&
            (uploaded < files.length
              ? `Uploading file ${uploaded + 1} of ${files.length}. Keep this page open.`
              : "Sending…")}
        </p>
        <Button type="submit" disabled={!ready || sending}>
          Send
        </Button>
      </div>
    </form>
  );
}
