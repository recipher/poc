/**
 * PROTOTYPE, variant B: a Type's Cases in a row of their own under
 * it, as its Protected days and Scheduling rules are, a line each, with a
 * dialog of their own. What an Account changes is marked line by line.
 */
import {
  ChevronDownIcon,
  ChevronUpIcon,
  PlusIcon,
} from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { Input } from "@poc/ui/components/input";
import { cn } from "@poc/ui/lib/utils";
import { useState } from "react";

import {
  Amount,
  Approval,
  AsToday,
  CaseFields,
  HandBack,
  hint,
  inUnit,
  LengthInput,
  perOptions,
  Pick,
  ProRate,
  Radios,
  rollingExample,
  Shell,
  unitOptions,
  withPer,
  type DialogProps,
} from "./fields";
import {
  approvalText,
  caseText,
  changesOf,
  deadlineText,
  blocksText,
  diffCases,
  headline,
  lowerFirst,
  newCase,
  plural,
  type Case,
  type Occasion,
  type Settings,
} from "./model";
import { move } from "./variant-a";

export function CellB({
  s,
  above,
}: {
  s: Settings;
  above: DialogProps["above"];
}) {
  const k = s.counting;
  const rolling =
    k.per === "rolling" && above ? changesOf(s, above.settings) : [];
  return (
    <>
      <span className="block">
        {k.per === "occasion" && k.listed
          ? "Per Occasion, by Case"
          : headline(s)}
      </span>
      {k.per === "occasion" &&
        !k.listed &&
        (deadlineText(k.cases[0]!.deadline) ?? k.cases[0]!.mostBlocks) && (
          <span className="block text-xs font-normal">
            {[
              deadlineText(k.cases[0]!.deadline),
              blocksText(k.cases[0]!.mostBlocks),
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
        )}
      <span className="block text-xs font-normal">{approvalText(s)}</span>
      {(k.per === "occasion" || k.per === "rolling") && (
        <span className="block text-xs font-normal">
          {k.proRate ? "Pro-rated by Working pattern" : "Not pro-rated"}
        </span>
      )}
      {rolling.map((change) => (
        <span key={change} className="block text-xs font-normal text-amber-700">
          {change}
        </span>
      ))}
    </>
  );
}

const Tag = ({ children }: { children: string }) => (
  <span className="rounded bg-amber-100 px-1 text-[11px] font-medium text-amber-800">
    {children}
  </span>
);

/** The Cases row's cell: a line each, marked where it isn't the layer above's. */
export function CasesCell({
  k,
  above,
  aboveName,
}: {
  k: Occasion;
  above: Occasion | undefined;
  aboveName: string | undefined;
}) {
  const lines = above
    ? diffCases(k, above)
    : k.cases.map((own) => ({
        own,
        above: own,
        changes: [] as string[],
        was: [] as string[],
        less: false,
      }));
  return (
    <span className="flex flex-col gap-1 text-xs font-normal">
      {lines.map((d) => (
        <span
          key={(d.own ?? d.above)!.id + (d.own ? "" : "gone")}
          className="block"
        >
          <span className={cn("block", !d.own && "line-through")}>
            {(d.own ?? d.above)!.name || "(no name)"}{" "}
            {above && !d.above && <Tag>added</Tag>}
          </span>
          {d.own && (
            <span className="block opacity-70">{caseText(d.own, k.unit)}</span>
          )}
          {d.was.length > 0 && (
            <span className="block text-amber-700">
              {aboveName}: {d.was.join(" · ")}
            </span>
          )}
        </span>
      ))}
    </span>
  );
}

export function DialogB(
  props: DialogProps & { onCases: (s: Settings) => void },
) {
  const { type, policy, initial, above, onSave, onClose, onCases } = props;
  const [s, setS] = useState(initial);
  const k = s.counting;
  const set = (counting: Settings["counting"]) => setS({ ...s, counting });
  const startsList =
    k.per === "occasion" &&
    k.listed &&
    !(initial.counting.per === "occasion" && initial.counting.listed);
  return (
    <Shell
      title={`${type.name} in ${policy.name}`}
      description={
        above
          ? `${above.from.name} gives: ${lowerFirst(headline(above.settings))}. Setting it here replaces all of its settings${k.per === "occasion" && k.listed ? ", its Cases too" : ""}.`
          : "Not offered by the layers above: setting it here adds it."
      }
      wide="sm:max-w-xl"
      onClose={onClose}
      saveLabel={startsList ? "Next: list the Cases" : "Save"}
      onSave={() => (startsList ? onCases(s) : onSave(s))}
      footer={<HandBack {...props} />}
    >
      <Radios
        legend="Counts"
        value={k.per}
        options={perOptions}
        onChange={(per) => setS(withPer(s, per, initial.counting))}
      />
      {(k.per === "occasion" || k.per === "rolling") && (
        <>
          <Radios
            legend="Counted in"
            value={k.unit}
            options={unitOptions(k.per)}
            onChange={(unit) => set(inUnit(k, unit))}
          />
          <Approval s={s} onChange={setS} />
        </>
      )}
      {k.per === "rolling" && (
        <div className="flex flex-col gap-3 rounded-md border p-3 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <Amount
              key={k.unit}
              unit={k.unit}
              value={k.allowance}
              onChange={(allowance) => set({ ...k, allowance })}
            />
            in
            <LengthInput r={k} onChange={set} />
            <Pick
              label="Rolling period runs"
              value={k.direction}
              options={[
                ["forward", "from the first day taken"],
                ["backward", "back from each day taken"],
              ]}
              onChange={(direction) => set({ ...k, direction })}
            />
          </div>
          <p className={hint}>
            {rollingExample(k)} Days beyond the Allowance are shown, never
            refused.
          </p>
          <ProRate k={k} onChange={set} />
        </div>
      )}
      {k.per === "occasion" && (
        <>
          <Radios
            legend="Allowance"
            value={k.listed ? "list" : "one"}
            options={[
              ["one", "One amount", "The same whatever the Occasion"],
              [
                "list",
                "A list of Cases",
                "Set in the Cases row, each with its own amount",
              ],
            ]}
            onChange={(next) =>
              set({
                ...k,
                listed: next === "list",
                cases: next === "list" ? k.cases : k.cases.slice(0, 1),
              })
            }
          />
          {!k.listed && (
            <CaseFields
              one={k.cases[0]!}
              unit={k.unit}
              onChange={(one) => set({ ...k, cases: [one] })}
            />
          )}
          <ProRate k={k} onChange={set} />
        </>
      )}
      {(k.per === "leaveYear" || k.per === "arrival") && <AsToday />}
    </Shell>
  );
}

/** The Cases' own dialog: a line each, one open at a time. */
export function CasesDialog(props: DialogProps) {
  const { type, policy, initial, own, above, onSave, onClose } = props;
  const k = initial.counting as Occasion;
  const [cases, setCases] = useState(k.cases);
  const [open, setOpen] = useState<string | undefined>(
    k.cases.length === 1 ? k.cases[0]!.id : undefined,
  );
  const list =
    above?.settings.counting.per === "occasion" &&
    above.settings.counting.listed
      ? above.settings.counting
      : undefined;
  const now: Occasion = { ...k, cases };
  const diffs = list ? diffCases(now, list) : [];
  const gone = diffs.filter((d) => !d.own);
  const change = (one: Case) =>
    setCases(cases.map((was) => (was.id === one.id ? one : was)));
  return (
    <Shell
      title={`${type.name}’s Cases in ${policy.name}`}
      description={
        above && !own
          ? `Copied from ${above.from.name}. Saving sets all of the Type’s settings here, so later changes to ${above.from.name}’s won’t reach it.`
          : "In the order the Worker picks from. An Occasion keeps the Case it was made with, whatever changes here."
      }
      wide="sm:max-w-2xl"
      onClose={onClose}
      onSave={() => onSave({ ...initial, counting: now })}
      footer={
        list && own ? (
          <Button
            type="button"
            variant="outline"
            onClick={() => setCases(list.cases)}
          >
            Start again from {above!.from.name}’s
          </Button>
        ) : null
      }
    >
      <ul className="flex flex-col divide-y rounded-md border text-sm">
        {cases.map((one, at) => {
          const isOpen = open === one.id;
          const diff = diffs.find((d) => d.own?.id === one.id);
          return (
            <li
              key={one.id}
              className={cn("flex flex-col", isOpen && "bg-muted/40")}
            >
              <div className="flex items-center gap-2 px-3 py-2">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  className="flex-1 text-left"
                  onClick={() => setOpen(isOpen ? undefined : one.id)}
                >
                  <span className="font-medium">{one.name || "New Case"}</span>{" "}
                  {diff && !diff.above && <Tag>added</Tag>}
                  <span className={cn(hint, "block")}>
                    {caseText(one, k.unit)}
                  </span>
                  {diff && diff.was.length > 0 && (
                    <span className="block text-xs text-amber-700">
                      {above!.from.name}: {diff.was.join(" · ")}
                    </span>
                  )}
                </button>
                <Button
                  type="button"
                  size="icon-xs"
                  variant="ghost"
                  aria-label="Move up"
                  disabled={at === 0}
                  onClick={() => setCases(move(cases, at, -1))}
                >
                  <ChevronUpIcon className="size-4" />
                </Button>
                <Button
                  type="button"
                  size="icon-xs"
                  variant="ghost"
                  aria-label="Move down"
                  disabled={at === cases.length - 1}
                  onClick={() => setCases(move(cases, at, 1))}
                >
                  <ChevronDownIcon className="size-4" />
                </Button>
              </div>
              {isOpen && (
                <div className="flex flex-col gap-3 px-3 pb-3">
                  <div className="flex items-center gap-3">
                    <span className="w-24 font-medium">Name</span>
                    <Input
                      aria-label="Case’s name"
                      autoFocus
                      maxLength={80}
                      value={one.name}
                      placeholder="Death of a parent, say"
                      className="flex-1"
                      onChange={(event) =>
                        change({ ...one, name: event.target.value })
                      }
                    />
                  </div>
                  <CaseFields one={one} unit={k.unit} onChange={change} />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="self-start"
                    disabled={cases.length === 1}
                    onClick={() =>
                      setCases(cases.filter(({ id }) => id !== one.id))
                    }
                  >
                    Remove this Case
                  </Button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="self-start"
        onClick={() => {
          const one = newCase();
          setCases([...cases, one]);
          setOpen(one.id);
        }}
      >
        <PlusIcon className="size-4" /> Add a Case
      </Button>
      {gone.length > 0 && (
        <div className="flex flex-col gap-1 text-xs">
          <span className="font-medium">
            {plural(gone.length, "Case")} of {above!.from.name}’s not here
          </span>
          {gone.map(({ above: was }) => (
            <span
              key={was!.id}
              className="flex items-center gap-2 text-muted-foreground"
            >
              {was!.name}, {caseText(was!, list!.unit)}
              <button
                type="button"
                className="underline"
                onClick={() => setCases([...cases, was!])}
              >
                Add it back
              </button>
            </span>
          ))}
        </div>
      )}
    </Shell>
  );
}
