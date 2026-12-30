import {
  ArrowDownIcon,
  ArrowUpIcon,
  TrashIcon,
} from "@heroicons/react/16/solid";
import { type ApproverKind, approverKinds } from "@poc/fga/approvers";
import { Button } from "@poc/ui/components/button";
import { Checkbox } from "@poc/ui/components/checkbox";
import { Input } from "@poc/ui/components/input";
import { type ReactNode, useId } from "react";

import type { StepWarning } from "../lib/approval-warnings";
import {
  type DraftStep,
  mostStepDays,
  type StepProblems,
} from "../lib/approval-workflow";
import { StepWarningText } from "./approval-step-card";

const kindNames: Record<ApproverKind, string> = {
  workforce_manager: "Workforce managers",
  hr_manager: "HR managers",
  account_owner: "The Account Owner",
  hr_team: "The HR team",
};

/** `chosen` with `one` in or out of it, in `all`'s order. */
const withOne = <T extends string>(
  all: readonly T[],
  chosen: readonly T[],
  one: T,
  within: boolean,
) => all.filter((each) => (each === one ? within : chosen.includes(each)));

function Tick({
  checked,
  onChange,
  children,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: ReactNode;
}) {
  return (
    <label className="flex items-center gap-2">
      <Checkbox
        checked={checked}
        onCheckedChange={(state) => onChange(state === true)}
      />
      {children}
    </label>
  );
}

function Problem({ children }: { children: string | undefined }) {
  return (
    children && (
      <p role="alert" className="text-sm text-destructive">
        {children}
      </p>
    )
  );
}

export function ApprovalStepEditor({
  step,
  number,
  count,
  types,
  warning,
  problems,
  onChange,
  onMove,
  onRemove,
}: {
  step: DraftStep;
  /** Its place, from 1, of `count`. */
  number: number;
  count: number;
  /** The Types it may name, in the order shown. */
  types: readonly { id: string; name: string }[];
  warning: StepWarning | undefined;
  problems: StepProblems;
  onChange: (step: DraftStep) => void;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
}) {
  const id = useId();
  const { kinds, atLeastDays, typeIds } = step;
  const move = (by: -1 | 1) => {
    const stays = by === -1 ? number === 1 : number === count;
    return {
      type: "button",
      size: "icon-sm",
      variant: "ghost",
      // Not `disabled`, which would drop the focus of whoever moved it there.
      "aria-disabled": stays,
      className: "aria-disabled:opacity-50",
      onClick: () => {
        if (!stays) onMove(by);
      },
    } as const;
  };
  return (
    <li className="flex flex-col gap-3 rounded-lg border p-4 text-sm">
      <div className="flex items-center justify-between">
        <h3 className="font-medium">Step {number}</h3>
        <span className="flex">
          <Button {...move(-1)} aria-label={`Move step ${number} up`}>
            <ArrowUpIcon />
          </Button>
          <Button {...move(1)} aria-label={`Move step ${number} down`}>
            <ArrowDownIcon />
          </Button>
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            aria-label={`Remove step ${number}`}
            disabled={count === 1}
            onClick={onRemove}
          >
            <TrashIcon />
          </Button>
        </span>
      </div>
      <fieldset className="grid gap-2 sm:grid-cols-2">
        <legend className="mb-2 text-xs text-muted-foreground">
          Any one of these approves
        </legend>
        {approverKinds.map((kind) => (
          <Tick
            key={kind}
            checked={kinds.includes(kind)}
            onChange={(within) =>
              onChange({
                ...step,
                kinds: withOne(approverKinds, kinds, kind, within),
              })
            }
          >
            {kindNames[kind]}
          </Tick>
        ))}
      </fieldset>
      <Problem>{problems.approvers}</Problem>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-xs text-muted-foreground">
          Only needed when
        </legend>
        <div className="flex items-center gap-2">
          <Checkbox
            id={`${id}-long`}
            checked={atLeastDays !== undefined}
            onCheckedChange={(state) =>
              onChange({
                ...step,
                atLeastDays: state === true ? "10" : undefined,
              })
            }
          />
          <label htmlFor={`${id}-long`}>It’s at least</label>
          <Input
            type="number"
            aria-label="Days"
            min={1}
            max={mostStepDays}
            className="h-7 w-16"
            disabled={atLeastDays === undefined}
            value={atLeastDays ?? ""}
            aria-invalid={problems.atLeastDays ? true : undefined}
            onChange={({ target }) =>
              onChange({ ...step, atLeastDays: target.value })
            }
          />
          days
        </div>
        <Problem>{problems.atLeastDays}</Problem>
        <Tick
          checked={typeIds !== undefined}
          onChange={(listed) =>
            onChange({ ...step, typeIds: listed ? [] : undefined })
          }
        >
          It’s one of these Types
        </Tick>
        {typeIds && (
          <div
            role="group"
            aria-label="Types"
            className="flex flex-wrap gap-x-4 gap-y-2 pl-6"
          >
            {types.map((type) => (
              <Tick
                key={type.id}
                checked={typeIds.includes(type.id)}
                onChange={(within) =>
                  onChange({
                    ...step,
                    typeIds: withOne(
                      types.map(({ id }) => id),
                      typeIds,
                      type.id,
                      within,
                    ),
                  })
                }
              >
                {type.name}
              </Tick>
            ))}
          </div>
        )}
        <Problem>{problems.typeIds}</Problem>
      </fieldset>
      {/* Nobody can pass a step that names nobody: that's said already. */}
      {warning && kinds.length > 0 && <StepWarningText warning={warning} />}
    </li>
  );
}
