import { Alert, AlertTitle } from "@poc/ui/components/alert";
import { Button } from "@poc/ui/components/button";
import { useEffect, useState } from "react";
import { useFetcher } from "react-router";

import type { ApprovalStep } from "../lib/approval-steps";
import {
  type AccountApprovers,
  stepWarningOf,
  tooFewPeople,
} from "../lib/approval-warnings";
import {
  draftOf,
  type DraftStep,
  maySaveSteps,
  mostSteps,
  type SaveWorkflowFormResult,
  stepOf,
  stepProblems,
  workflowProblem,
} from "../lib/approval-workflow";
import { TooFewPeople } from "./approval-step-card";
import { ApprovalStepEditor } from "./approval-step-editor";

/**
 * An Account's Approval steps, edited together and saved once. It keeps the
 * version it was opened on: the page may read a newer one meanwhile, whose
 * change a save must not write over.
 */
export function ApprovalWorkflowEditor({
  accountName,
  steps: opened,
  version: openedVersion,
  approvers,
  types,
  onDone,
}: {
  accountName: string;
  steps: readonly ApprovalStep[];
  version: number;
  approvers: AccountApprovers | null;
  types: readonly { id: string; name: string }[];
  onDone: () => void;
}) {
  const fetcher = useFetcher<SaveWorkflowFormResult>();
  const result = fetcher.state === "idle" ? fetcher.data : undefined;
  const saved = result !== undefined && "ok" in result;
  useEffect(() => {
    if (saved) onDone();
  }, [saved, onDone]);

  const [start] = useState(() => ({
    drafts: opened.map(draftOf),
    version: openedVersion,
  }));
  const [{ drafts, nextKey }, setDraft] = useState({
    drafts: start.drafts,
    nextKey: start.drafts.length,
  });
  const [tried, setTried] = useState(false);

  const change = (next: DraftStep[]) => setDraft({ drafts: next, nextKey });
  const add = () =>
    setDraft({
      drafts: [
        ...drafts,
        { key: nextKey, kinds: [], atLeastDays: undefined, typeIds: undefined },
      ],
      nextKey: nextKey + 1,
    });
  const move = (index: number, by: -1 | 1) => {
    const next = [...drafts];
    const [moved] = next.splice(index, 1);
    next.splice(index + by, 0, moved!);
    change(next);
  };

  const steps = drafts.map(stepOf);
  const edited =
    JSON.stringify(steps) !== JSON.stringify(start.drafts.map(stepOf));
  const problem = tried ? workflowProblem(steps) : undefined;
  const save = () => {
    setTried(true);
    if (!maySaveSteps(steps)) return;
    void fetcher.submit(
      {
        intent: "save-steps",
        steps: JSON.stringify(steps),
        version: start.version,
      },
      { method: "post" },
    );
  };

  return (
    <>
      {approvers && tooFewPeople(steps, approvers) && <TooFewPeople />}
      <ol aria-label="Approval steps" className="flex flex-col gap-3">
        {drafts.map((draft, index) => (
          <ApprovalStepEditor
            key={draft.key}
            step={draft}
            number={index + 1}
            count={drafts.length}
            types={types}
            warning={
              approvers
                ? stepWarningOf(steps[index]!, approvers, accountName)
                : undefined
            }
            problems={tried ? stepProblems(steps[index]!) : {}}
            onChange={(next) =>
              change(drafts.map((one) => (one === draft ? next : one)))
            }
            onMove={(by) => move(index, by)}
            onRemove={() => change(drafts.filter((one) => one !== draft))}
          />
        ))}
      </ol>
      {drafts.length < mostSteps && (
        <Button type="button" variant="outline" className="w-fit" onClick={add}>
          Add an Approval step
        </Button>
      )}
      {problem && (
        <Alert tone="critical">
          <AlertTitle>{problem}</AlertTitle>
        </Alert>
      )}
      {result && "error" in result && (
        <Alert tone="critical">
          <AlertTitle>{result.error}</AlertTitle>
        </Alert>
      )}
      <p className="text-sm text-muted-foreground">
        Requests already made keep the Approval steps they started with.
      </p>
      <div className="flex gap-2">
        <Button
          type="button"
          disabled={!edited || fetcher.state !== "idle"}
          onClick={save}
        >
          Save
        </Button>
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </>
  );
}
