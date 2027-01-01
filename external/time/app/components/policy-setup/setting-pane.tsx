import { cn } from "@poc/ui/lib/utils";
import { type ReactNode, useId, useState } from "react";

import { atStart, inText } from "../../lib/place-names";
import type { WaitingPeriodNote } from "../../lib/waiting-period-note";
import { TypeNotReachedNote } from "../policy-dialogs/dialog-parts";
import { WaitingPeriodNotes } from "../policy-dialogs/waiting-period-notes";
import type { Setting } from "./settings-of";

function Way({
  current,
  refusal,
  refusalId,
  onChoose,
  children,
}: {
  current: boolean;
  refusal?: string | undefined;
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
        "cursor-pointer rounded-sm px-3 py-1 text-sm focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50",
        current
          ? "bg-background font-medium"
          : "text-muted-foreground enabled:hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}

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
                "-mb-px cursor-pointer border-b-2 pb-2 font-medium focus-visible:outline-2 focus-visible:outline-ring",
                current
                  ? "border-primary text-foreground"
                  : "border-transparent text-muted-foreground hover:border-border hover:text-foreground",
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
  inSteps: boolean;
  /** Said here where the setting's form, which says its own, doesn't show. */
  waitingPeriodNotes: readonly WaitingPeriodNote[];
  form: ReactNode;
  onKeep: () => void;
  onWithdraw: () => void;
  onChoose: (part: string) => void;
}) {
  const { part, name, aboveName, inherited, here, withdraw, steps } = setting;
  const id = useId();
  const withdrawn = here?.is === "withdrawn";
  const [isSetting, setIsSetting] = useState(here !== undefined && !withdrawn);
  const above = atStart(inText(aboveName));
  return (
    <>
      <div className="flex flex-col gap-1.5">
        <div
          role="group"
          aria-label={`What ${name} is here`}
          className="flex w-fit flex-wrap gap-1 rounded-md bg-muted p-1"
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
