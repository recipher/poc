/**
 * PROTOTYPE B: no steps. Every setting is listed down the left with what it
 * comes to, and the one chosen is on the right, as the Policy above has it,
 * set here in its form, or withdrawn. One bar at the foot of the window has
 * Review, Back and Next, always in the same place. Leaving a setting, by either or by
 * the list, keeps what's typed, or says what's wrong with it and stays.
 */
import { Button } from "@poc/ui/components/button";
import { cn } from "@poc/ui/lib/utils";
import { type ReactNode, useEffect, useRef, useState } from "react";

import { atStart, inText } from "../../lib/place-names";
import { familyNames } from "../../lib/policies";
import { listedName } from "../policy-setup/copied-policy";
import type { VariantProps } from "./prototype";
import type { Setting } from "./use-setup";

const groupNames = { base: "Base Policy", ...familyNames };
const errorsIn = "[aria-invalid=true], [role=alert], .text-destructive";
/** Every field as it stands, named or not, as a Step's aren't all. */
const sentBy = (form: HTMLFormElement) =>
  JSON.stringify(
    [...form.elements].map((field) =>
      field instanceof HTMLInputElement
        ? [field.value, field.checked]
        : field.getAttribute("role") === "combobox"
          ? field.textContent
          : "",
    ),
  );

export function VariantB({ setup, onReviewing, onAdd }: VariantProps) {
  const [chosen, setChosen] = useState("start");
  const pane = useRef<HTMLDivElement>(null);
  /** The form showing: a Type's is hidden while its Cases are listed. */
  const formShown = () =>
    [...(pane.current?.querySelectorAll("form") ?? [])].find(
      (form) => !form.closest("[hidden]"),
    );
  /** What the form showing would send, as it opened. */
  const opened = useRef<{ form: HTMLFormElement; sends: string }>(undefined);
  const target = useRef("review");
  const [form, setForm] = useState({ state: "", refused: false });
  useEffect(() => {
    const read = () => {
      const shown = formShown();
      if (shown && opened.current?.form !== shown)
        opened.current = { form: shown, sends: sentBy(shown) };
      const state =
        shown?.querySelector<HTMLElement>("[data-form-state]")?.dataset
          .formState ?? "";
      const refused = !!shown?.querySelector(errorsIn);
      setForm((was) =>
        was.state === state && was.refused === refused
          ? was
          : { state, refused },
      );
    };
    read();
    const observer = new MutationObserver(read);
    observer.observe(pane.current!, {
      subtree: true,
      childList: true,
      attributes: true,
    });
    return () => observer.disconnect();
  }, []);
  // What's wrong may be off the screen, under a long form's fold.
  useEffect(() => {
    if (form.refused)
      formShown()?.querySelector(errorsIn)?.scrollIntoView({ block: "center" });
  }, [form.refused]);
  useEffect(() => onReviewing(chosen === "review"), [chosen, onReviewing]);

  const setting = setup.settings.find(
    ({ part, steps }) => part === chosen || steps?.part === chosen,
  );
  const inSteps = setting?.steps?.part === chosen;
  // Next and Back pass over Steps, rarely changed, which stay in their Type's tab.
  const parts = [
    { part: "start", name: "Start from" },
    ...(["base", "leave", "absence"] as const).flatMap((group) =>
      setup.settings
        .filter((one) => one.group === group)
        .map(({ part, label }) => ({ part, name: label })),
    ),
    { part: "review", name: "Review" },
  ];
  const at = parts.findIndex(({ part }) => part === (setting?.part ?? chosen));
  const back = inSteps ? setting.part : parts[at - 1]?.part;
  const go = (part: string) => {
    setChosen(part);
    window.scrollTo({ top: 0 });
  };
  /** Goes to `part`, once what's typed here, if anything, has been taken. */
  const leaveFor = (part: string) => {
    if (part === chosen || form.state === "busy") return;
    const shown = formShown();
    const untouched =
      shown !== undefined &&
      opened.current?.form === shown &&
      opened.current.sends === sentBy(shown) &&
      shown.closest("[data-already]") !== null;
    if (!shown || (untouched && form.state !== "lists")) return go(part);
    target.current = part;
    shown.requestSubmit();
  };

  const changesText =
    setup.changes === 1 ? "1 change" : `${setup.changes} changes`;
  /** `own` marks one set here to something else, `withdrawn` one withdrawn, `same` one set to what it was. */
  const item = (
    part: string,
    label: string,
    says: ReactNode,
    { own = false, same = false, withdrawn = false } = {},
  ) => {
    const current = chosen === part || setting?.part === part;
    return (
      <li key={part}>
        <button
          type="button"
          aria-current={current}
          onClick={() => leaveFor(part)}
          className={cn(
            "flex w-full items-baseline gap-2 rounded-md border-l-3 border-transparent px-2.5 py-1 text-left hover:bg-muted/60",
            current && "bg-muted",
            own &&
              "rounded-l-none border-green-600 bg-green-50 text-green-900 hover:bg-green-100 dark:border-green-400 dark:bg-green-950/40 dark:text-green-100 dark:hover:bg-green-950",
            own && current && "bg-green-200/70 dark:bg-green-900",
            withdrawn &&
              "border-amber-500 bg-amber-50 text-amber-900 hover:bg-amber-100 dark:border-amber-400 dark:bg-amber-950/40 dark:text-amber-100 dark:hover:bg-amber-950",
            withdrawn && current && "bg-amber-200/70 dark:bg-amber-900",
          )}
        >
          <span className={cn("shrink-0 text-sm", own && "font-medium")}>
            {label}
            {own && <span className="sr-only">, changed</span>}
          </span>
          <span
            title={typeof says === "string" ? says : undefined}
            className={cn(
              "ml-auto min-w-0 truncate text-xs",
              withdrawn
                ? "text-amber-800 dark:text-amber-200"
                : own
                  ? "text-green-800 dark:text-green-200"
                  : "text-muted-foreground",
            )}
          >
            {same ? "Set here, the same" : says}
          </span>
        </button>
      </li>
    );
  };
  return (
    <div className="flex flex-1 flex-col">
      <div className="grid flex-1 gap-6 md:grid-cols-[19rem_minmax(0,1fr)] md:gap-0 md:border-t">
        <nav
          aria-label="Settings"
          className="flex flex-col gap-2 md:border-r md:py-3 md:pr-4"
        >
          <ul>{item("start", "Start from", startsFrom(setup))}</ul>
          {(["base", "leave", "absence"] as const).map((group) => (
            <div key={group}>
              <h3 className="px-2.5 pb-1 text-xs font-medium text-muted-foreground">
                {groupNames[group]}
              </h3>
              <ul>
                {setup.settings
                  .filter((one) => one.group === group)
                  .map((one) =>
                    item(one.part, one.label, one.changed ?? one.inherited, {
                      own: one.changed !== undefined && !one.same,
                      same: one.changed !== undefined && one.same,
                      withdrawn: one.withdrawn,
                    }),
                  )}
              </ul>
            </div>
          ))}
        </nav>
        <section
          aria-label="The setting chosen"
          className="flex min-w-0 flex-col md:pl-8"
        >
          <div
            ref={pane}
            className="flex w-full max-w-3xl flex-col gap-4 pt-4 pb-8"
          >
            {chosen === "start" ? (
              <>
                <h3 className="text-base font-semibold">Start from</h3>
                {setup.start}
              </>
            ) : chosen === "review" ? (
              <>
                <h3 className="text-base font-semibold">Review</h3>
                {setup.review}
              </>
            ) : (
              setting && (
                <Detail
                  key={chosen}
                  setting={setting}
                  part={chosen}
                  form={setup.form}
                  onPart={leaveFor}
                  onTaken={() => go(target.current)}
                />
              )
            )}
          </div>
        </section>
      </div>
      <div className="sticky bottom-0 z-10 -mx-6 flex items-center justify-between gap-3 border-t bg-background px-6 py-3">
        <div className="flex items-center gap-3">
          {chosen === "review" ? (
            <span className="text-xs text-muted-foreground">{changesText}</span>
          ) : (
            <Button
              variant="outline"
              disabled={form.state === "busy"}
              onClick={() => leaveFor("review")}
              className={cn(
                setup.changes > 0 &&
                  "border-green-600 text-green-800 hover:bg-green-50 hover:text-green-900 dark:border-green-400 dark:text-green-200 dark:hover:bg-green-950",
              )}
            >
              Review {changesText}
            </Button>
          )}
          {form.refused && (
            <span role="status" className="text-xs">
              Put right what’s marked, or{" "}
              <button
                type="button"
                className="underline underline-offset-2"
                onClick={() => go(target.current)}
              >
                leave it as it was
              </button>
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <span className="mr-2 hidden text-xs text-muted-foreground md:inline">
            {chosen === "review"
              ? ""
              : `Next: ${form.state === "lists" && setting && !inSteps ? `${setting.label}’s Cases` : parts[at + 1]?.name}`}
          </span>
          <Button
            variant="outline"
            className="w-20"
            disabled={back === undefined || form.state === "busy"}
            onClick={() => leaveFor(back!)}
          >
            Back
          </Button>
          {chosen === "review" ? (
            <Button className="w-28" disabled={setup.working} onClick={onAdd}>
              Add Policy
            </Button>
          ) : (
            <Button
              className="w-28"
              disabled={form.state === "busy"}
              onClick={() => leaveFor(parts[at + 1]!.part)}
            >
              Next
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

/** What it starts from, in a few words. */
const startsFrom = ({ state, title }: VariantProps["setup"]) =>
  state.template
    ? `${title} template`
    : state.source
      ? listedName(state.source)
      : "Nothing";

function Detail({
  setting,
  part,
  form,
  onPart,
  onTaken,
}: {
  setting: Setting;
  part: string;
  form: VariantProps["setup"]["form"];
  onPart: (part: string) => void;
  /** Once what's typed has been taken. */
  onTaken: () => void;
}) {
  const { label, parentName, inherited, changed, withdrawn, steps } = setting;
  const [changing, setChanging] = useState(changed !== undefined && !withdrawn);
  const inSteps = steps?.part === part;
  // Left alone, one already set, or its Steps, has nothing new to take.
  const already = inSteps || (changed !== undefined && !withdrawn);
  const its = (
    <div data-already={already || undefined}>
      {form(part, {
        onDone: onTaken,
        onCancel: () => undefined,
        buttons: "page",
      })}
    </div>
  );
  const choice = (
    name: string,
    current: boolean,
    onClick: () => void,
    refusal?: string,
  ) => (
    <button
      type="button"
      aria-pressed={current}
      disabled={refusal !== undefined}
      title={refusal}
      onClick={onClick}
      className={cn(
        "rounded-[5px] px-3 py-1 text-sm disabled:opacity-50",
        current
          ? "bg-background font-medium shadow-sm"
          : "text-muted-foreground",
      )}
    >
      {name}
    </button>
  );
  return (
    <>
      <h3 className="text-base font-semibold">{label}</h3>
      {steps && (
        <div className="flex gap-4 border-b text-sm">
          {[
            { to: setting.part, name: "Settings" },
            { to: steps.part, name: "Steps" },
          ].map(({ to, name }) => (
            <button
              key={to}
              type="button"
              aria-current={part === to}
              onClick={() => onPart(to)}
              className={cn(
                "-mb-px border-b-2 border-transparent pb-2 text-muted-foreground",
                part === to && "border-primary font-medium text-foreground",
              )}
            >
              {name}
            </button>
          ))}
        </div>
      )}
      {inSteps ? (
        its
      ) : (
        <>
          <div className="flex w-fit rounded-md bg-muted p-1">
            {choice(`As ${inText(parentName)}`, !changing && !withdrawn, () => {
              setting.keep();
              setChanging(false);
            })}
            {choice("Set here", changing, () => setChanging(true))}
            {setting.withdraw &&
              choice(
                "Withdrawn",
                withdrawn && !changing,
                () => {
                  setting.withdraw!();
                  setChanging(false);
                },
                setting.withdrawRefusal,
              )}
          </div>
          {setting.notes.map((note) => (
            <p key={note} className="text-xs text-amber-700">
              {note}
            </p>
          ))}
          {changing ? (
            its
          ) : (
            <p className="text-sm">
              {withdrawn
                ? `Workers here can’t have ${label}, though ${inText(parentName)} gives it: ${inherited}`
                : `${atStart(inText(parentName))}: ${inherited}`}
            </p>
          )}
        </>
      )}
    </>
  );
}
