import { Alert, AlertDescription, AlertTitle } from "@poc/ui/components/alert";
import { Button } from "@poc/ui/components/button";
import { ConfirmDialog } from "@poc/ui/patterns/confirm-dialog";
import { type ReactNode, useState } from "react";

import type { CopiesAnswer } from "../data/files.server";
import {
  mistakePath,
  type MistakeReason,
  mistakeReasons,
  mistakeRefusals,
  type MistakeRequest,
} from "../lib/mistakes";
import { recallNoteReaders } from "../lib/recalling";
import type { TransferSide } from "../lib/transfers";
import { useSave } from "../lib/use-save";
import { AnswerDialog } from "./answer-dialog";
import { NoteField } from "./note-field";
import { Problem } from "./problem";
import { Reasons } from "./reasons";
import { SaveForm } from "./save-form";

function useMistake(id: string) {
  const save = useSave(mistakeRefusals, mistakePath(id));
  return { save, say: (request: MistakeRequest) => save.post(request) };
}

/**
 * Who reads a note, and, on a Transfer that was `erased`, that nothing clears
 * it: an Erase takes away only what was written before it (ADR 0113).
 */
const noteHint = (readers: string, erased: boolean) =>
  erased
    ? `${readers} This Transfer was Erased, and what you write now can’t be. Leave out personal details, such as someone’s name.`
    : readers;

export function ReportTransfer({
  id,
  side,
  from,
}: {
  id: string;
  side: TransferSide;
  from: string;
}) {
  const { save, say } = useMistake(id);
  return (
    <AnswerDialog
      button="This isn’t for us"
      title="This isn’t for us"
      description={`Nobody on your side can download it until ${from} answers. Please don’t open or share anything you’ve already downloaded.`}
      submit={{ label: "Report it" }}
      save={save}
      fields={["note"]}
      onSave={({ note = "" }) => say({ act: "report", side, note })}
    >
      {(field) => (
        <NoteField
          field={field("note")}
          label="What’s wrong? (optional)"
          hint={`${from} will see it.`}
        />
      )}
    </AnswerDialog>
  );
}

const answers = {
  right: "Yes, it’s right",
  wrong_recipient: "No, it went to the wrong recipient",
  wrong_file: "No, it has the wrong file",
} as const satisfies Record<"right" | MistakeReason, string>;

type Answer = keyof typeof answers;

export function AnswerReport({
  id,
  side,
  to,
  ended,
}: {
  id: string;
  side: TransferSide;
  to: string;
  ended: boolean;
}) {
  const { save, say } = useMistake(id);
  const [answer, setAnswer] = useState<Answer>();
  const mistake = answer !== undefined && answer !== "right";
  return (
    <AnswerDialog
      button="Answer"
      variant="default"
      title={`Was this meant for ${to}?`}
      description={`If it was, ${ended ? "they’re told so" : "they can download it again until it expires"}. If it was a mistake, ${ended ? "" : "we delete its files and message at once, "}its title and file names are hidden from them, and anyone who downloaded it is asked to delete their copies. You can’t undo that.`}
      submit={
        mistake
          ? {
              label: ended ? "Mark as a Misdelivery" : "Recall Transfer",
              destructive: true,
            }
          : { label: ended ? "Say it’s right" : "Open it again" }
      }
      save={save}
      onOpen={() => setAnswer(undefined)}
      fields={["reason", "note"]}
      check={({ reason }) => (reason ? {} : { reason: "Choose an answer" })}
      onSave={({ reason, note = "" }) => {
        const said = reason as Answer;
        say(
          said === "right"
            ? { act: "right", side, note }
            : { act: "mistake", side, reason: said, note },
        );
      }}
    >
      {(field) => (
        <>
          <Reasons<Answer>
            field={field("reason")}
            label="Was it right?"
            labels={answers}
            onChange={setAnswer}
          />
          <NoteField
            field={field("note")}
            hint={
              answer === "right"
                ? `${to} will see it.`
                : mistake
                  ? recallNoteReaders[side]
                  : undefined
            }
          />
        </>
      )}
    </AnswerDialog>
  );
}

export function MarkMisdelivery({
  id,
  side,
  to,
  erased,
}: {
  id: string;
  side: TransferSide;
  to: string;
  erased: boolean;
}) {
  const { save, say } = useMistake(id);
  return (
    <ConfirmDialog
      trigger={
        <Button size="sm" variant="outline">
          It was a mistake
        </Button>
      }
      verb="Mark"
      record="this Transfer as a Misdelivery"
      text={`Its title and file names are hidden from ${to}, and anyone who downloaded it is asked to delete their copies. You can’t undo this.`}
      irreversible
      running={save.running}
      error={save.error}
      renderForm={({ children, ...props }) => (
        <SaveForm
          {...props}
          save={save}
          label="Mark as a Misdelivery"
          fields={["reason", "note"]}
          check={({ reason }) => (reason ? {} : { reason: "Choose a reason" })}
          onSave={({ reason, note = "" }) =>
            say({ act: "mistake", side, reason: reason as MistakeReason, note })
          }
        >
          {({ field }) => (
            <>
              <Reasons
                field={field("reason")}
                label="What was wrong?"
                labels={mistakeReasons}
              />
              <NoteField
                field={field("note")}
                hint={noteHint(recallNoteReaders[side], erased)}
              />
              {children}
            </>
          )}
        </SaveForm>
      )}
    />
  );
}

export function DeleteCopies({
  id,
  side,
  answer,
  erased,
  children,
}: {
  id: string;
  side: TransferSide;
  answer: CopiesAnswer | null;
  erased: boolean;
  children?: ReactNode;
}) {
  const deleted = useMistake(id);
  const unable = useMistake(id);
  if (answer?.confirmed) {
    return (
      <Alert role="note">
        <AlertTitle>You’ve told us you deleted your copies</AlertTitle>
        <AlertDescription>
          These files weren’t meant for you. Thank you for deleting them.
        </AlertDescription>
      </Alert>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      <Alert tone="critical" role="note">
        <AlertTitle>
          {answer
            ? "You’ve told us you can’t confirm this"
            : "These files weren’t meant for you"}
        </AlertTitle>
        <AlertDescription>
          {children}
          {answer ? (
            <>
              <p className="break-words whitespace-pre-wrap">{answer.note}</p>
              <p>
                An Administrator can read this, and may contact you. Once you’ve
                deleted every copy, tell us here.
              </p>
            </>
          ) : (
            <p>
              You downloaded them before they were taken back. Please delete
              every copy you have, and don’t pass any on.
            </p>
          )}
          <div className="mt-2 flex flex-wrap gap-2 text-foreground">
            <Button
              size="sm"
              className="h-auto min-h-8 shrink py-1.5 text-left whitespace-normal"
              disabled={deleted.save.running}
              onClick={() => deleted.say({ act: "deleted", side })}
            >
              I’ve deleted my copies and not passed them on
            </Button>
            {!answer && (
              <AnswerDialog
                button="I can’t confirm this"
                title="Tell us what happened"
                description="For example, you passed a copy on, or can’t delete one. You can still confirm it later."
                submit={{ label: "Tell the Administrators" }}
                save={unable.save}
                fields={["note"]}
                check={({ note }) =>
                  note?.trim() ? {} : { note: "Say what happened" }
                }
                onSave={({ note = "" }) =>
                  unable.say({ act: "cannotConfirm", side, note })
                }
              >
                {(field) => (
                  <NoteField
                    field={field("note")}
                    label="What happened to the copies?"
                    hint={noteHint("Only Administrators will read it.", erased)}
                    required
                  />
                )}
              </AnswerDialog>
            )}
          </div>
        </AlertDescription>
      </Alert>
      <Problem title="Not confirmed">{deleted.save.error}</Problem>
    </div>
  );
}

export function SettleCopies({
  id,
  person,
  erased,
}: {
  id: string;
  erased: boolean;
  person: { id: string; name: string };
}) {
  const { save, say } = useMistake(id);
  return (
    <ConfirmDialog
      trigger={
        <Button
          size="sm"
          variant="outline"
          aria-label={`Mark settled: ${person.name}’s copies`}
        >
          Mark settled
        </Button>
      }
      verb="Mark"
      record={`${person.name}’s copies settled`}
      text={`For copies dealt with outside Files, which stops waiting for ${person.name}. You can’t undo this.`}
      irreversible
      running={save.running}
      error={save.error}
      renderForm={({ children, ...props }) => (
        <SaveForm
          {...props}
          save={save}
          label="Mark settled"
          fields={["note"]}
          check={({ note }) =>
            note?.trim() ? {} : { note: "Say what was agreed" }
          }
          onSave={({ note = "" }) =>
            say({ act: "settle", userId: person.id, note })
          }
        >
          {({ field }) => (
            <>
              <NoteField
                field={field("note")}
                label="What was agreed?"
                hint={noteHint(
                  "It goes in the timeline. Only Administrators will read it.",
                  erased,
                )}
                required
              />
              {children}
            </>
          )}
        </SaveForm>
      )}
    />
  );
}
