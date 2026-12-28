import { Alert, AlertDescription, AlertTitle } from "@poc/ui/components/alert";
import { Button } from "@poc/ui/components/button";
import { Combobox } from "@poc/ui/components/combobox";
import { FormField } from "@poc/ui/components/form-field";
import { useId, useState } from "react";
import { Link } from "react-router";

import type { OwnFileRequest, ToUsChoice } from "../data/files.server";
import { fileKinds } from "../lib/file-kinds";
import { wantedText } from "../lib/file-requests";
import { type AnswerTo, sendRefusals, type ToUs } from "../lib/sending";
import { counterpartyTypes, maxFiles } from "../lib/transfers";
import { useSend } from "../lib/use-send";
import { ourName, yourFilesPath } from "../lib/your-files";
import { FilesField } from "./files-field";
import { WordsFields } from "./words-fields";

const keyOf = ({ counterparty: { type, id } }: ToUsChoice) => `${type}:${id}`;

/**
 * Sends us files, as one of a Counterparty's people, in one step and with no
 * review, as they can only send to us (ADR 0115). It asks whom they send for,
 * and which Legal Entity it's about, only of someone with several, and
 * neither in answer to `request`, which says both and which File kinds.
 */
export function SendToUsForm({
  choices = [],
  request,
}: {
  choices?: readonly ToUsChoice[];
  request?: OwnFileRequest;
}) {
  const id = useId();
  const [forKey, setFor] = useState(
    choices.length === 1 ? keyOf(choices[0]!) : "",
  );
  const [picked, setLegalEntity] = useState("");
  const [title, setTitle] = useState(request?.title ?? "");
  const [message, setMessage] = useState("");
  const kinds = request?.kinds ?? fileKinds;
  const { files, add, remove, setKind, send, sending, problem } = useSend(
    kinds.length === 1 ? kinds[0] : undefined,
  );

  const choice = choices.find((each) => keyOf(each) === forKey);
  const legalEntities = choice?.legalEntities ?? [];
  const legalEntity =
    legalEntities.length === 1
      ? legalEntities[0]
      : legalEntities.find((each) => each.id === picked);
  const ends = endsOf({ request, choice, legalEntity });
  const about = request
    ? { team: request.operationsTeam, name: request.legalEntity }
    : {
        team: legalEntity?.operationsTeam ?? null,
        name: legalEntity?.name ?? null,
      };
  const ready =
    ends !== undefined &&
    title.trim() !== "" &&
    files.length > 0 &&
    files.length <= maxFiles &&
    files.every((each) => each.kind && !each.problem && !each.checking);
  const uploaded = files.filter(({ receipt }) => receipt).length;

  return (
    <form
      aria-label="Send files"
      className="flex max-w-2xl flex-col gap-6"
      onSubmit={(event) => {
        event.preventDefault();
        if (!ready || sending) return;
        void send({ ends, title, message });
      }}
    >
      <div>
        <h2 className="text-xl font-semibold break-words">
          {request ? request.title : "What are you sending?"}
        </h2>
        {ends && (
          <p className="mt-1 text-sm">
            To <span className="font-medium">{ourName(about.team)}</span>
            {about.name && `, about ${about.name}`}
          </p>
        )}
        {request && (
          <p className="text-sm text-muted-foreground">
            We need: {wantedText(request.kinds)}
          </p>
        )}
      </div>
      {choices.length > 1 && (
        <FormField
          name="from"
          id={`${id}-from`}
          label="Who are you sending for?"
        >
          {(control) => (
            <Combobox
              {...control}
              className="w-full"
              disabled={sending}
              options={choices.map((each) => ({
                value: keyOf(each),
                label: `${each.counterparty.name} (${counterpartyTypes[each.counterparty.type]})`,
              }))}
              placeholder="Choose who the files are from"
              onValueChange={(value) => {
                setFor(value);
                setLegalEntity("");
              }}
            />
          )}
        </FormField>
      )}
      {choice?.refusal && (
        <Alert>
          <AlertTitle>You can’t send files</AlertTitle>
          <AlertDescription>{sendRefusals[choice.refusal]}</AlertDescription>
        </Alert>
      )}
      {(request || choice?.refusal === null) && (
        <>
          {legalEntities.length > 1 && (
            <FormField
              // Another Counterparty's are other choices.
              key={forKey}
              name="legal-entity"
              id={`${id}-legal-entity`}
              label="Legal entity"
            >
              {(control) => (
                <Combobox
                  {...control}
                  className="w-full"
                  disabled={sending}
                  options={legalEntities.map(({ id, name }) => ({
                    value: id,
                    label: name,
                  }))}
                  placeholder="Choose which one the files are about"
                  searchPlaceholder="Search legal entities"
                  onValueChange={setLegalEntity}
                />
              )}
            </FormField>
          )}
          <FilesField
            files={files}
            kinds={kinds}
            onAdd={add}
            onRemove={remove}
            onKind={setKind}
            sending={sending}
          />
          <WordsFields
            title={title}
            onTitle={setTitle}
            message={message}
            onMessage={setMessage}
            disabled={sending}
          />
        </>
      )}
      {problem && (
        <Alert variant="destructive">
          <AlertTitle>Not sent</AlertTitle>
          <AlertDescription>{problem}</AlertDescription>
        </Alert>
      )}
      <div className="flex items-center justify-between gap-4 border-t pt-4">
        <Button variant="ghost" asChild>
          <Link to={yourFilesPath}>Cancel</Link>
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

/** What it's between, once everything that says so has been chosen. */
function endsOf({
  request,
  choice,
  legalEntity,
}: {
  request?: OwnFileRequest;
  choice?: ToUsChoice;
  legalEntity?: ToUsChoice["legalEntities"][number];
}): ToUs | AnswerTo | undefined {
  if (request) return { fileRequestId: request.id };
  if (!choice || choice.refusal !== null) return undefined;
  if (!legalEntity && choice.legalEntities.length > 0) return undefined;
  const { type, id } = choice.counterparty;
  return { from: { type, id }, legalEntityId: legalEntity?.id ?? null };
}
