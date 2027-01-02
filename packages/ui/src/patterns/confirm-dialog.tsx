import { ArchiveBoxIcon } from "@heroicons/react/16/solid";
import * as React from "react";

import { Alert, AlertDescription } from "../components/alert";
import { Button } from "../components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "../components/dialog";
import { aroundControl, focusIsNowhere, focusNearest } from "../lib/focus";
import type { AppFormProps } from "../lib/app-form";
import type { Noun } from "../lib/noun";

type Opening =
  | {
      /** The button that opens it. */
      trigger: React.ReactElement;
      open?: never;
      onOpenChange?: never;
      opener?: never;
    }
  | OpenedElsewhere;

/** For one that a menu's item opens, as the item goes with its menu. */
interface OpenedElsewhere {
  trigger?: never;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** What gets focus back: the menu's button. */
  opener: React.RefObject<HTMLElement | null>;
}

interface Confirming {
  /** From when it's sent until the page shows it, or why not. */
  running: boolean;
  /** Why it failed, as a sentence: the dialog stays open for another try. */
  error?: React.ReactNode;
  renderForm: (props: AppFormProps) => React.ReactElement;
}

type Question =
  | {
      /** The rest of the title, before its question mark: "ana@example.com". */
      record: string;
      title?: never;
    }
  | {
      record?: never;
      /**
       * The whole title, only where the action is the answer to another question:
       * "Was this meant for Acme?"
       */
      title: string;
    };

type ConfirmDialogProps = Opening &
  Question &
  Confirming & {
    /** What the action button says, and how the title starts: "Remove". */
    verb: string;
    /** What will happen, then whether it can be undone. */
    text: React.ReactNode;
    /** The action can't be undone, which makes its button red. */
    irreversible?: boolean;
    /**
     * What the button that does nothing says, only where the action is itself a
     * cancelling, so that one button says "Cancel": "Keep it open".
     */
    dismiss?: string;
    /** Anything more to show or fill in, such as a reason: it's in the form. */
    children?: React.ReactNode;
  };

/**
 * Asks "are you sure?" about one action on one record. `docs/design-system.md` says
 * when to ask, and how to write its text. To archive, use `ArchiveDialog`, which has
 * its wording; restoring doesn't ask (`RestoreButton`).
 *
 * `renderForm` draws the App's own form, passing on every prop it's given, with any
 * hidden fields beside its `children`. The dialog stays open, its buttons disabled,
 * while `running`, then closes, or shows `error`. In a React Router App that's a
 * `<Form method="post">`, `useSubmission` has `running` and `error` (for a fetcher's
 * form, `submissionOf`), and the route's `SubmissionMessages` say `failedIn:
 * "dialog"`. The App says it worked in a toast.
 *
 * A `trigger` opens it, or a menu's item through `open`, drawn outside the menu. As
 * it closes, focus goes back to what opened it. Where the action took that away, it
 * goes to the nearest thing around it with `tabIndex={-1}`, as a `ListAndDetail` and
 * a `ProfileSplit` have, or else the page's `<main>`.
 */
function ConfirmDialog({
  trigger,
  open: openElsewhere,
  onOpenChange,
  opener,
  verb,
  record,
  title = `${verb} ${record}?`,
  text,
  irreversible = false,
  dismiss = "Cancel",
  running,
  error,
  renderForm,
  children,
}: ConfirmDialogProps) {
  const [openHere, setOpenHere] = React.useState(false);
  const open = openElsewhere ?? openHere;
  const setOpen = onOpenChange ?? setOpenHere;
  // An error from before it was last opened, or sent, is out of date.
  const [failed, setFailed] = React.useState(false);
  const [ran, setRan] = React.useState(running);
  if (ran !== running) {
    setRan(running);
    setFailed(open && !running && Boolean(error));
  }

  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const around = React.useRef<HTMLElement[]>([]);
  React.useLayoutEffect(() => {
    if (!open) return;
    around.current = aroundControl((opener ?? triggerRef).current);
    return () => setFailed(false);
  }, [open, opener]);

  const content = React.useRef<HTMLDivElement>(null);
  const action = React.useRef<HTMLButtonElement>(null);
  const wasRunning = React.useRef(running);
  React.useEffect(() => {
    if (wasRunning.current === running) return;
    wasRunning.current = running;
    if (!open) return;
    if (running) {
      // Its button is disabled now, which in a browser would leave focus nowhere.
      if (focusIsNowhere()) content.current?.focus();
    } else if (error) {
      if (document.activeElement === content.current) action.current?.focus();
    } else {
      setOpen(false);
    }
  }, [running, error, open, setOpen]);

  return (
    <Dialog open={open} onOpenChange={(next) => !running && setOpen(next)}>
      {trigger && (
        <DialogTrigger ref={triggerRef} asChild>
          {trigger}
        </DialogTrigger>
      )}
      <DialogContent
        ref={content}
        showCloseButton={false}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          focusNearest(around.current);
        }}
      >
        <DialogHeader>
          <DialogTitle className="leading-snug wrap-anywhere">
            {title}
          </DialogTitle>
          <DialogDescription asChild>
            <div className="flex flex-col gap-2">{text}</div>
          </DialogDescription>
        </DialogHeader>
        {renderForm({
          className: "flex flex-col gap-6",
          children: (
            <>
              {children}
              {failed && error && (
                <Alert tone="critical">
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              )}
              <DialogFooter>
                <DialogClose asChild>
                  <Button type="button" variant="outline" disabled={running}>
                    {dismiss}
                  </Button>
                </DialogClose>
                <Button
                  ref={action}
                  type="submit"
                  variant={irreversible ? "destructive" : "default"}
                  disabled={running}
                >
                  {verb}
                </Button>
              </DialogFooter>
            </>
          ),
        })}
      </DialogContent>
    </Dialog>
  );
}

type ArchiveDialogProps = Confirming &
  (OpenedElsewhere | { [Prop in keyof OpenedElsewhere]?: never }) & {
    noun: Noun;
    name: string;
    /**
     * The first sentence, for a record with no page that still opens by its link:
     * "It leaves the Pay groups tab."
     */
    leaves?: string;
    /** Show Archived is a switch on the page, as on a record's tab, not under Filter. */
    switchOnPage?: boolean;
    /** What else it does, in sentences: "It discards its 2 Draft Schedules." */
    effects?: React.ReactNode;
  };

/**
 * A `ConfirmDialog` that asks before archiving a record, in the standard words. It
 * draws its own Archive button, unless a menu's item opens it through `open`. For a
 * record that can't be archived now, draw a disabled button that says why instead.
 */
function ArchiveDialog({
  noun,
  name,
  leaves,
  switchOnPage = false,
  effects,
  open,
  onOpenChange,
  opener,
  ...confirming
}: ArchiveDialogProps) {
  const [It, leave, its, them] =
    noun.it === "they"
      ? ["They", "leave", "their", "them"]
      : ["It", "leaves", "its", "it"];
  const opening: Opening =
    open === undefined
      ? {
          trigger: (
            <Button variant="outline" size="sm">
              <ArchiveBoxIcon aria-hidden className="size-4" />
              Archive
            </Button>
          ),
        }
      : { open, onOpenChange, opener };
  return (
    <ConfirmDialog
      {...opening}
      {...confirming}
      verb="Archive"
      record={name}
      text={
        <p>
          {leaves ??
            `${It} ${leave} the list of ${noun.many}, but ${its} link still works.`}{" "}
          {effects && <>{effects} </>}
          To restore {them}, turn on Show Archived
          {switchOnPage ? "" : " under Filter"}.
        </p>
      }
    />
  );
}

export { ArchiveDialog, ConfirmDialog };
