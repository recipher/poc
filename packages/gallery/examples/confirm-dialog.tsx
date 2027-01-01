import type { AppFormProps } from "@poc/ui/lib/app-form";
import { Button } from "@poc/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@poc/ui/components/dropdown-menu";
import { FormField } from "@poc/ui/components/form-field";
import { Textarea } from "@poc/ui/components/textarea";
import { ArchiveDialog, ConfirmDialog } from "@poc/ui/patterns/confirm-dialog";
import { useRef, useState } from "react";

import { Opened } from "../src/opened";

const worker = { one: "Worker", many: "Workers", a: "a", it: "they" } as const;
const payGroup = {
  one: "Pay group",
  many: "Pay groups",
  a: "a",
  it: "it",
} as const;

type Outcome = "works" | "fails" | "never";

/** An App's action, which takes a moment, or never ends. */
function useAction(outcome: Outcome) {
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string>();
  const [done, setDone] = useState(false);
  return {
    done,
    confirming: {
      running,
      error,
      renderForm: (props: AppFormProps) => (
        <form
          {...props}
          onSubmit={(event) => {
            event.preventDefault();
            setRunning(true);
            if (outcome === "never") return;
            setTimeout(() => {
              setRunning(false);
              if (outcome === "works") setDone(true);
              else
                setError("Couldn’t do that: something went wrong. Try again.");
            }, 200);
          }}
        />
      ),
    },
  };
}

function Archive({
  outcome = "works",
  name = "Ana Silva",
}: {
  outcome?: Outcome;
  name?: string;
}) {
  const { done, confirming } = useAction(outcome);
  return (
    <section aria-label={name} tabIndex={-1} className="outline-none">
      {done ? (
        <p>Archived</p>
      ) : (
        <ArchiveDialog noun={worker} name={name} {...confirming} />
      )}
    </section>
  );
}

export function ArchiveClosed() {
  return <Archive />;
}

export function ArchiveOpen() {
  return (
    <Opened>
      <Archive />
    </Opened>
  );
}

export function ArchiveOpenOnAPhone() {
  return <ArchiveOpen />;
}

export function ArchiveFromATab() {
  const { confirming } = useAction("works");
  return (
    <Opened>
      <ArchiveDialog
        noun={payGroup}
        name="Brightside Monthly"
        leaves="It leaves the Pay groups tab."
        switchOnPage
        {...confirming}
      />
    </Opened>
  );
}

export function LongName() {
  return (
    <Opened>
      <Archive name="Maria-Fernanda de la Concepción Villanueva Etxeberria-Goikoetxea, formerly maria.fernanda.villanueva.etxeberria@example.com" />
    </Opened>
  );
}

/** Opened, and its action button pressed. */
function Sent({ outcome }: { outcome: Outcome }) {
  return (
    <PressedInside>
      <Opened>
        <Archive outcome={outcome} />
      </Opened>
    </PressedInside>
  );
}

function PressedInside({ children }: { children: React.ReactNode }) {
  return (
    <div
      className="contents"
      ref={(box) => {
        if (!box) return;
        const timer = setTimeout(
          () =>
            document
              .querySelector<HTMLElement>("[role=dialog] [type=submit]")!
              .click(),
          100,
        );
        return () => clearTimeout(timer);
      }}
    >
      {children}
    </div>
  );
}

export function Running() {
  return <Sent outcome="never" />;
}

export function Failed() {
  return <Sent outcome="fails" />;
}

export function FailedOnAPhone() {
  return <Failed />;
}

function FromAMenu() {
  const [asking, setAsking] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const { confirming } = useAction("works");
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button ref={button} variant="outline">
            Actions
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem onSelect={() => setAsking(true)}>
            Archive
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <ArchiveDialog
        noun={payGroup}
        name="Brightside Monthly"
        leaves="It leaves the Pay groups tab."
        switchOnPage
        effects="It discards its 2 Draft Schedules, which restoring won’t bring back."
        open={asking}
        onOpenChange={setAsking}
        opener={button}
        {...confirming}
      />
    </>
  );
}

export function FromAMenuClosed() {
  return <FromAMenu />;
}

function Recall() {
  const { confirming } = useAction("works");
  return (
    <ConfirmDialog
      trigger={<Button variant="outline">Recall</Button>}
      verb="Recall"
      record="this Transfer"
      text="Its files and message are deleted at once. You can’t undo this."
      irreversible
      {...confirming}
    >
      <FormField name="reason" id="recall-reason" label="Reason">
        {(control) => <Textarea {...control} name="reason" />}
      </FormField>
    </ConfirmDialog>
  );
}

export function IrreversibleWithAReason() {
  return (
    <Opened>
      <Recall />
    </Opened>
  );
}

export function CancellingSomething() {
  const { confirming } = useAction("works");
  return (
    <Opened>
      <ConfirmDialog
        trigger={<Button variant="outline">Cancel request</Button>}
        verb="Cancel"
        record="this File request"
        text="They can’t answer it after this. You can’t undo it."
        irreversible
        dismiss="Keep it open"
        {...confirming}
      />
    </Opened>
  );
}

export function Reversible() {
  const { confirming } = useAction("works");
  return (
    <Opened>
      <ConfirmDialog
        trigger={<Button variant="outline">Remove</Button>}
        verb="Remove"
        record="ana@example.com"
        text="They lose their roles on Brightside Homes. You can add them again."
        {...confirming}
      />
    </Opened>
  );
}
