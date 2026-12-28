// What either side does about a possible mistake, on its own page: says a
// Transfer isn't for them, answers that, or says what became of copies. An
// Administrator settles those of someone who won't.
import { Alert, AlertDescription, AlertTitle } from "@poc/ui/components/alert";
import { Button } from "@poc/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@poc/ui/components/dialog";
import { FormField } from "@poc/ui/components/form-field";
import { Textarea } from "@poc/ui/components/textarea";
import { type ReactNode, useId, useState } from "react";
import { useFetcher } from "react-router";

import type { CopiesAnswer } from "../data/files.server";
import {
  type MistakeAnswer,
  mistakePath,
  type MistakeReason,
  mistakeReasons,
  mistakeRefusals,
  type MistakeRequest,
} from "../lib/mistakes";
import { maxRecallNoteLength, recallNoteReaders } from "../lib/recalling";
import type { TransferSide } from "../lib/transfers";
import { Reasons } from "./reasons";

/** What says something about the Transfer `id`, and what came of it. */
function useMistake(id: string) {
  const fetcher = useFetcher<MistakeAnswer>();
  const saying = fetcher.state !== "idle";
  const failure = saying ? undefined : fetcher.data?.failure;
  return {
    saying,
    problem: failure && mistakeRefusals[failure],
    say: (request: MistakeRequest) => {
      if (saying) return;
      void fetcher.submit(JSON.stringify(request), {
        method: "post",
        action: mistakePath(id),
        encType: "application/json",
      });
    },
  };
}

type Saying = ReturnType<typeof useMistake>;

/** A button, and the question it opens. */
function Ask({
  button,
  label,
  variant,
  title,
  description,
  children,
}: {
  button: string;
  /** The button's name, where its words alone don't say of what. */
  label?: string;
  variant: "default" | "outline";
  title: string;
  description: ReactNode;
  children: ReactNode;
}) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button size="sm" variant={variant} aria-label={label}>
          {button}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}

/**
 * Who reads a note, and, on a Transfer that was `erased`, that nothing clears
 * it: an Erase takes away only what was written before it (ADR 0113).
 */
const noteHint = (readers: string, erased: boolean) =>
  erased
    ? `${readers} This transfer was erased, and what you write now can’t be. Leave out personal details, such as someone’s name.`
    : readers;

/** What someone writes, whatever it's asked beside, and how it's sent. */
function NoteForm({
  name,
  note: { label, hint, required = false },
  submit,
  ready = true,
  saying: { saying, problem },
  onSay,
  children,
}: {
  name: string;
  note: { label: string; hint?: string; required?: boolean };
  submit: { label: string; destructive?: boolean };
  /** Whether everything but the note has been answered. */
  ready?: boolean;
  saying: Saying;
  onSay: (note: string) => void;
  children?: ReactNode;
}) {
  const field = useId();
  const [note, setNote] = useState("");
  const complete = ready && (!required || note.trim() !== "");
  return (
    <form
      aria-label={name}
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (complete) onSay(note);
      }}
    >
      {children}
      <FormField name="note" id={`${field}-note`} label={label} hint={hint}>
        {(control) => (
          <Textarea
            {...control}
            value={note}
            maxLength={maxRecallNoteLength}
            disabled={saying}
            onChange={(event) => setNote(event.target.value)}
          />
        )}
      </FormField>
      <p role="status" className="text-destructive">
        {problem}
      </p>
      <DialogFooter>
        <DialogClose asChild>
          <Button variant="ghost">Cancel</Button>
        </DialogClose>
        <Button
          type="submit"
          variant={submit.destructive ? "destructive" : "default"}
          disabled={!complete || saying}
        >
          {submit.label}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** "This isn't for us", said by `side` of the Transfer `id` that `from` sent. */
export function ReportTransfer({
  id,
  side,
  from,
}: {
  id: string;
  side: TransferSide;
  from: string;
}) {
  const saying = useMistake(id);
  return (
    <Ask
      button="This isn’t for us"
      variant="outline"
      title="This isn’t for us"
      description={`Nobody on your side can download it until ${from} answers. Please don’t open or share anything you’ve already downloaded.`}
    >
      <NoteForm
        name="This isn’t for us"
        note={{
          label: "What’s wrong? (optional)",
          hint: `${from} will see it.`,
        }}
        submit={{ label: "Report it" }}
        saying={saying}
        onSay={(note) => saying.say({ act: "report", side, note })}
      />
    </Ask>
  );
}

const answers = {
  right: "Yes, it’s right",
  wrong_recipient: "No, it went to the wrong recipient",
  wrong_file: "No, it has the wrong file",
} as const satisfies Record<"right" | MistakeReason, string>;

/**
 * Answers `to`, who said that the Transfer `id` isn't for them, as `side`,
 * which sent it. `ended` when it can't be recalled any more.
 */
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
  const saying = useMistake(id);
  const [answer, setAnswer] = useState<keyof typeof answers>();
  const mistake = answer !== undefined && answer !== "right";
  return (
    <Ask
      button="Answer"
      variant="default"
      title={`Was this meant for ${to}?`}
      description={`If it was, ${ended ? "they’re told so" : "they can download it again until it expires"}. If it was a mistake, ${ended ? "" : "we delete its files and message at once, "}its title and file names are hidden from them, and anyone who downloaded it is asked to delete their copies. You can’t undo that.`}
    >
      <NoteForm
        name={`Was this meant for ${to}?`}
        note={{
          label: "Note (optional)",
          hint:
            answer === "right"
              ? `${to} will see it.`
              : mistake
                ? recallNoteReaders[side]
                : undefined,
        }}
        submit={
          mistake
            ? {
                label: ended ? "Mark as a misdelivery" : "Recall transfer",
                destructive: true,
              }
            : { label: ended ? "Say it’s right" : "Open it again" }
        }
        ready={answer !== undefined}
        saying={saying}
        onSay={(note) => {
          if (!answer) return;
          saying.say(
            answer === "right"
              ? { act: "right", side, note }
              : { act: "mistake", side, reason: answer, note },
          );
        }}
      >
        <Reasons
          legend="Was it right?"
          labels={answers}
          value={answer}
          onChange={setAnswer}
          disabled={saying.saying}
        />
      </NoteForm>
    </Ask>
  );
}

/** Says that the Transfer `id`, which `side` sent `to` and has ended, was a mistake. */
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
  const saying = useMistake(id);
  const [reason, setReason] = useState<MistakeReason>();
  return (
    <Ask
      button="It was a mistake"
      variant="outline"
      title="Mark as a misdelivery?"
      description={`Its title and file names are hidden from ${to}, and anyone who downloaded it is asked to delete their copies. You can’t undo it.`}
    >
      <NoteForm
        name="Mark as a misdelivery"
        note={{
          label: "Note (optional)",
          hint: noteHint(recallNoteReaders[side], erased),
        }}
        submit={{ label: "Mark as a misdelivery", destructive: true }}
        ready={reason !== undefined}
        saying={saying}
        onSay={(note) =>
          reason && saying.say({ act: "mistake", side, reason, note })
        }
      >
        <Reasons
          legend="What was wrong?"
          labels={mistakeReasons}
          value={reason}
          onChange={setReason}
          disabled={saying.saying}
        />
      </NoteForm>
    </Ask>
  );
}

/**
 * Asks the User to say they deleted their copies of the Misdelivery `id`, as
 * one of `side`, until they have. `children` says which it is, where that
 * isn't plain.
 */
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
  /** Whether the Transfer was Erased. */
  erased: boolean;
  children?: ReactNode;
}) {
  const deleted = useMistake(id);
  const unable = useMistake(id);
  if (answer?.confirmed) {
    return (
      <Alert>
        <AlertTitle>You’ve told us you deleted your copies</AlertTitle>
        <AlertDescription>
          These files weren’t meant for you. Thank you for deleting them.
        </AlertDescription>
      </Alert>
    );
  }
  return (
    <Alert variant="destructive">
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
            You downloaded them before they were taken back. Please delete every
            copy you have, and don’t pass any on.
          </p>
        )}
        <div className="mt-2 flex flex-wrap gap-2 text-foreground">
          <Button
            size="sm"
            className="h-auto min-h-8 shrink py-1.5 text-left whitespace-normal"
            disabled={deleted.saying}
            onClick={() => deleted.say({ act: "deleted", side })}
          >
            I’ve deleted my copies and not passed them on
          </Button>
          {!answer && (
            <Ask
              button="I can’t confirm this"
              variant="outline"
              title="Tell us what happened"
              description="For example, you passed a copy on, or can’t delete one. You can still confirm it later."
            >
              <NoteForm
                name="I can’t confirm this"
                note={{
                  label: "What happened to the copies?",
                  hint: noteHint("Only Administrators will read it.", erased),
                  required: true,
                }}
                submit={{ label: "Tell the Administrators" }}
                saying={unable}
                onSay={(note) =>
                  unable.say({ act: "cannotConfirm", side, note })
                }
              />
            </Ask>
          )}
        </div>
        <p role="status">{deleted.problem}</p>
      </AlertDescription>
    </Alert>
  );
}

/** Says that `person`'s copies of the Misdelivery `id` were dealt with. */
export function SettleCopies({
  id,
  person,
  erased,
}: {
  id: string;
  erased: boolean;
  person: { id: string; name: string };
}) {
  const saying = useMistake(id);
  return (
    <Ask
      button="Mark settled"
      label={`Mark ${person.name}’s copies settled`}
      variant="outline"
      title="Settled outside Files?"
      description={`Files stops waiting for ${person.name}. You can’t undo it.`}
    >
      <NoteForm
        name="Mark settled"
        note={{
          label: "What was agreed?",
          hint: noteHint(
            "It goes in the timeline. Only Administrators will read it.",
            erased,
          ),
          required: true,
        }}
        submit={{ label: "Mark settled" }}
        saying={saying}
        onSay={(note) => saying.say({ act: "settle", userId: person.id, note })}
      />
    </Ask>
  );
}
