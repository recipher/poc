import { CheckIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { ConfirmDialog } from "@poc/ui/patterns/confirm-dialog";
import { useSubmission } from "@poc/ui/react-router";
import type { ReactNode } from "react";
import { Form } from "react-router";

export interface DraftToApprove {
  first: string;
  label: string;
  draft: { id: string; review: string; changes: string[] | undefined };
}

/** The hidden fields that approve or discard the `chosen` Drafts. */
export function ChosenDrafts({
  intent,
  payGroupName,
  chosen,
}: {
  intent: "approve" | "discard";
  payGroupName: string;
  chosen: readonly { draft: { id: string } }[];
}) {
  return (
    <>
      <input type="hidden" name="intent" value={intent} />
      <input type="hidden" name="payGroupName" value={payGroupName} />
      {chosen.map(({ draft }) => (
        <input key={draft.id} type="hidden" name="draft" value={draft.id} />
      ))}
    </>
  );
}

function outcome(added: number, replacing: number) {
  const words = [];
  if (added > 0) {
    words.push(
      added === 1
        ? "1 is new, and becomes Live as version 1."
        : `${added} are new, and become Live as version 1.`,
    );
  }
  if (replacing > 0) {
    words.push(
      replacing === 1
        ? "1 replaces its Live Schedule."
        : `${replacing} replace their Live Schedules.`,
    );
  }
  return words.join(" ");
}

export function ApproveSchedules({
  chosen,
  payGroupName,
  refusal,
  from,
}: {
  chosen: readonly DraftToApprove[];
  payGroupName: string;
  /** Why the last were refused, to show in the dialog. */
  refusal?: ReactNode;
  /**
   * On another tab than Schedules: the Schedules tab's action, which the page goes
   * to even if it fails, so a toast says so, and what the button says.
   */
  from?: { action: string; trigger: string };
}) {
  const approving = useSubmission({ intent: "approve" });
  const replacing = chosen.filter(({ draft }) => draft.changes);
  const added = chosen.length - replacing.length;
  return (
    <ConfirmDialog
      trigger={
        <Button size="sm" disabled={chosen.length === 0}>
          <CheckIcon aria-hidden className="size-4" />
          {from?.trigger ??
            `Approve ${chosen.length}: ${added} new, ${replacing.length} replace Live`}
        </Button>
      }
      verb="Approve"
      record={chosen.length === 1 ? "1 Schedule" : `${chosen.length} Schedules`}
      text={
        <p>
          {outcome(added, replacing.length)} You can’t undo this. To change one
          later, generate it again and approve what replaces it.
        </p>
      }
      running={approving.running}
      error={approving.error ?? refusal}
      renderForm={({ children, ...props }) => (
        <Form method="post" action={from?.action} {...props}>
          <ChosenDrafts
            intent="approve"
            payGroupName={payGroupName}
            chosen={chosen}
          />
          {from && <input type="hidden" name="leaves" value="yes" />}
          {children}
        </Form>
      )}
    >
      {replacing.length > 0 && (
        <ul
          aria-label="What changes"
          // It scrolls, so the keyboard has to reach it.
          tabIndex={0}
          className="flex max-h-80 flex-col gap-2 overflow-y-auto rounded-sm text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {replacing.map(({ label, draft }) => (
            <li key={draft.id}>
              <span className="font-medium">
                {label} {draft.review.toLowerCase()}
              </span>
              <ul className="text-muted-foreground">
                {draft.changes!.map((change) => (
                  <li key={change}>{change}</li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </ConfirmDialog>
  );
}
