import { cn } from "@poc/ui/lib/utils";
import { type ReactNode, useId, useState } from "react";

import { atStart, inText } from "../../lib/place-names";
import type { WaitingPeriodNote } from "../../lib/waiting-period-note";
import { TypeNotReachedNote } from "../policy-dialogs/dialog-parts";
import { WaitingPeriodNotes } from "../policy-dialogs/waiting-period-notes";
import type { Setting } from "./settings-of";

/** One of the ways a setting may be, pressed where it is; disabled where it can't be. */
function Way({
  current,
  refusal,
  refusalId,
  onChoose,
  children,
}: {
  current: boolean;
  refusal?: string | undefined;
  /** The id of where it says why it can't be. */
  refusalId?: string;
  onChoose: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={current}
      disabled={refusal !== undefined}
      aria-describedby={refusal && refusalId}
      onClick={onChoose}
      className={cn(
        "rounded-[5px] px-3 py-1 text-sm disabled:opacity-50",
        current
          ? "bg-background font-medium shadow-sm"
          : "text-muted-foreground",
      )}
    >
      {children}
    </button>
  );
}

/** A Type's two tabs, its settings and its Steps. */
function TypeTabs({
  name,
  tabs,
  onChoose,
}: {
  name: string;
  tabs: readonly { part: string; label: string; current: boolean }[];
  onChoose: (part: string) => void;
}) {
  return (
    <nav aria-label={`Parts of ${name}`} className="border-b text-sm">
      <ul className="flex gap-4">
        {tabs.map(({ part, label, current }) => (
          <li key={part}>
            <button
              type="button"
              aria-current={current || undefined}
              onClick={() => onChoose(part)}
              className={cn(
                "-mb-px border-b-2 border-transparent pb-2 text-muted-foreground",
                current && "border-primary font-medium text-foreground",
              )}
            >
              {label}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/**
 * The setting chosen of a Policy being set up: as the Policy above has it,
 * set here in its `form`, or, for a Type, withdrawn, saying why where it
 * can't be. A Type counted per Leave year has its Steps in a tab beside.
 */
export function SettingPane({
  setting,
  inSteps,
  waitingPeriodNotes,
  form,
  onKeep,
  onWithdraw,
  onChoose,
}: {
  setting: Setting;
  /** Whether it's the Type's Steps that show. */
  inSteps: boolean;
  /** Said here where the setting's form, which says its own, doesn't show. */
  waitingPeriodNotes: readonly WaitingPeriodNote[];
  /** The form that sets it, or its Steps. */
  form: ReactNode;
  onKeep: () => void;
  onWithdraw: () => void;
  /** Leaves for a part: its settings or its Steps. */
  onChoose: (part: string) => void;
}) {
  const { part, name, aboveName, inherited, here, withdraw, steps } = setting;
  const id = useId();
  const withdrawn = here?.is === "withdrawn";
  const [isSetting, setIsSetting] = useState(here !== undefined && !withdrawn);
  const above = atStart(inText(aboveName));
  return (
    <>
      {steps && (
        <TypeTabs
          name={name}
          tabs={[
            { part, label: "Settings", current: !inSteps },
            { part: steps, label: "Steps", current: inSteps },
          ]}
          onChoose={onChoose}
        />
      )}
      {!inSteps && (
        <div className="flex flex-col gap-1.5">
          <div
            role="group"
            aria-label={`What ${name} is here`}
            className="flex w-fit flex-wrap rounded-md bg-muted p-1"
          >
            <Way
              current={!isSetting && !withdrawn}
              onChoose={() => {
                onKeep();
                setIsSetting(false);
              }}
            >
              As {inText(aboveName)}
            </Way>
            <Way current={isSetting} onChoose={() => setIsSetting(true)}>
              Set here
            </Way>
            {withdraw && (
              <Way
                current={withdrawn && !isSetting}
                refusal={withdraw.refusal}
                refusalId={`${id}-refusal`}
                onChoose={() => {
                  onWithdraw();
                  setIsSetting(false);
                }}
              >
                Withdrawn
              </Way>
            )}
          </div>
          {withdraw?.refusal && (
            <p id={`${id}-refusal`} className="text-xs text-muted-foreground">
              {withdraw.refusal}
            </p>
          )}
        </div>
      )}
      {setting.unitNote && (
        <p className="text-xs text-muted-foreground">{setting.unitNote}</p>
      )}
      <TypeNotReachedNote accounts={setting.notReached} />
      {inSteps || isSetting ? (
        form
      ) : (
        <>
          <p className="text-sm">
            {withdrawn
              ? withdraw?.refusal
                ? `Workers here can’t have ${name}.`
                : `Workers here can’t have ${name}, though ${inText(aboveName)} gives it: ${inherited}`
              : `${above}: ${inherited}`}
          </p>
          <WaitingPeriodNotes notes={waitingPeriodNotes} />
        </>
      )}
    </>
  );
}
