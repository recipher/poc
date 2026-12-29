/**
 * PROTOTYPE A: today's five steps, down the side of a page. A step at a time,
 * its settings in one column; Change opens the setting's form in its own row,
 * and Back and Next stay at the foot of the window.
 */
import { CheckIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { cn } from "@poc/ui/lib/utils";
import { useEffect, useRef, useState } from "react";

import { inText } from "../../lib/place-names";
import { familyNames } from "../../lib/policies";
import { WaitingPeriodNotes } from "../policy-dialogs/waiting-period-notes";
import type { VariantProps } from "./prototype";
import type { Setting } from "./use-setup";

const steps = [
  { name: "Start", hint: "What it starts from" },
  { name: "Base Policy", hint: "Leave year, Holidays, Timesheet" },
  { name: familyNames.leave, hint: "Each Type of Leave" },
  { name: familyNames.absence, hint: "Each Type of Absence" },
  { name: "Review", hint: "What it changes, and for whom" },
];
const groups = [undefined, "base", "leave", "absence", undefined] as const;

export function VariantA({ setup, onReviewing, onAdd }: VariantProps) {
  const [step, setStep] = useState(0);
  const [editing, setEditing] = useState<string>();
  const last = steps.length - 1;
  const go = (to: number) => {
    setStep(to);
    setEditing(undefined);
    window.scrollTo({ top: 0 });
  };
  useEffect(() => onReviewing(step === last), [step, last, onReviewing]);
  const inStep = (index: number) =>
    setup.settings.filter(({ group }) => group === groups[index]);
  return (
    <div className="flex flex-1 flex-col">
      <div className="grid flex-1 content-start gap-8 pb-6 md:grid-cols-[14rem_minmax(0,48rem)]">
        <nav aria-label="Steps" className="md:sticky md:top-16 md:self-start">
          <ol className="flex flex-col gap-1">
            {steps.map(({ name, hint }, index) => {
              const changed = inStep(index).filter(
                (setting) => setting.changed !== undefined,
              ).length;
              return (
                <li key={name}>
                  <button
                    type="button"
                    aria-current={index === step ? "step" : undefined}
                    onClick={() => go(index)}
                    className={cn(
                      "flex w-full items-start gap-2.5 rounded-md p-2 text-left hover:bg-muted/60",
                      index === step && "bg-muted",
                    )}
                  >
                    <span
                      aria-hidden
                      className={cn(
                        "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border text-xs",
                        index === step &&
                          "border-primary bg-primary text-primary-foreground",
                      )}
                    >
                      {index < step ? (
                        <CheckIcon className="size-3.5" />
                      ) : (
                        index + 1
                      )}
                    </span>
                    <span className="flex min-w-0 flex-col">
                      <span className="text-sm font-medium">{name}</span>
                      <span className="text-xs text-muted-foreground">
                        {changed > 0 ? `${changed} changed` : hint}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>
        <section
          aria-label={steps[step]!.name}
          className="flex min-w-0 flex-col gap-4"
        >
          <h3 className="text-base font-semibold">{steps[step]!.name}</h3>
          {step === 0 && setup.start}
          {groups[step] && (
            <ul className="divide-y rounded-md border">
              {inStep(step).map((setting) => (
                <Row
                  key={setting.part}
                  setting={setting}
                  editing={editing}
                  onEdit={setEditing}
                  form={setup.form}
                />
              ))}
            </ul>
          )}
          {step === 1 && (
            <WaitingPeriodNotes notes={setup.waitingPeriodNotes} />
          )}
          {step === last && setup.review}
        </section>
      </div>
      {/* The form open has buttons of its own, in the same place. */}
      {editing === undefined && (
        <div className="sticky bottom-0 z-10 -mx-6 flex items-center justify-between gap-3 border-t bg-background px-6 py-3">
          <span className="text-xs text-muted-foreground">
            {setup.changes === 1 ? "1 change" : `${setup.changes} changes`}
          </span>
          <div className="flex gap-2">
            {step > 0 && (
              <Button variant="ghost" onClick={() => go(step - 1)}>
                Back
              </Button>
            )}
            {step < last ? (
              <Button onClick={() => go(step + 1)}>
                Next: {steps[step + 1]!.name}
              </Button>
            ) : (
              <Button disabled={setup.working} onClick={onAdd}>
                Add Policy
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** A setting's row, or its Steps', with its form in it while it's open. */
function Row({
  setting,
  editing,
  onEdit,
  form,
}: {
  setting: Setting;
  editing: string | undefined;
  onEdit: (part: string | undefined) => void;
  form: VariantProps["setup"]["form"];
}) {
  const { part, label, changed, same, steps } = setting;
  const open = editing === part || (steps && editing === steps.part);
  const ref = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (open) ref.current?.scrollIntoView({ block: "start" });
  }, [open]);
  const close = () => onEdit(undefined);
  return (
    <li
      ref={ref}
      aria-label={label}
      className={cn(
        "flex scroll-mt-16 flex-col gap-3 p-4",
        changed !== undefined && !same && "bg-primary/5",
        open && "bg-background ring-1 ring-primary",
        !open && editing !== undefined && "opacity-50",
      )}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="text-sm font-medium">
            {label}
            {open && editing !== part && "’s Steps"}
          </span>
          {!open && (
            <>
              {changed !== undefined && (
                <span className="text-sm">{changed}</span>
              )}
              <span
                className={cn(
                  "text-xs text-muted-foreground",
                  changed !== undefined && !same && "line-through",
                )}
              >
                {changed !== undefined && same
                  ? `The same as ${inText(setting.parentName)}`
                  : `${setting.parentName}: ${setting.inherited}`}
              </span>
              {setting.notes.map((note) => (
                <span key={note} className="text-xs text-amber-700">
                  {note}
                </span>
              ))}
              {steps && (
                <span className="text-xs text-muted-foreground">
                  Steps: {steps.text}{" "}
                  <button
                    type="button"
                    className="underline underline-offset-2"
                    aria-label={`Change ${label}’s Steps`}
                    disabled={editing !== undefined}
                    onClick={() => onEdit(steps.part)}
                  >
                    Change
                  </button>
                </span>
              )}
            </>
          )}
        </div>
        {!open && (
          <div className="flex shrink-0 gap-1">
            {changed !== undefined && (
              <Button size="sm" variant="ghost" onClick={setting.keep}>
                Use {inText(setting.parentName)}
              </Button>
            )}
            {setting.withdraw &&
              !setting.withdrawn &&
              !setting.withdrawRefusal && (
                <Button size="sm" variant="ghost" onClick={setting.withdraw}>
                  Withdraw
                </Button>
              )}
            <Button
              size="sm"
              variant="outline"
              disabled={editing !== undefined}
              onClick={() => onEdit(part)}
            >
              {changed === undefined || setting.withdrawn ? "Change" : "Edit"}
            </Button>
          </div>
        )}
      </div>
      {open && form(editing!, { onDone: close, onCancel: close })}
    </li>
  );
}
