/* eslint-disable react-refresh/only-export-components -- a throwaway prototype */
/**
 * PROTOTYPE, variant A: one dialog, as today, the Cases a table
 * inside it. The cell gives a count and a range; what an Account changes is
 * a note in the dialog and a count in the cell.
 */
import {
  ChevronDownIcon,
  ChevronUpIcon,
  PlusIcon,
  XMarkIcon,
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
  DeadlineInput,
  HandBack,
  hint,
  inUnit,
  LengthInput,
  perOptions,
  ProRate,
  Radios,
  rollingExample,
  Shell,
  Tick,
  unitOptions,
  withPer,
  type DialogProps,
} from "./fields";
import {
  approvalText,
  changesOf,
  headline,
  lowerFirst,
  newCase,
  plural,
  type Case,
  type Occasion,
  type Settings,
} from "./model";

export function CellA({
  s,
  above,
}: {
  s: Settings;
  above: DialogProps["above"];
}) {
  const changes = above ? changesOf(s, above.settings).length : 0;
  const k = s.counting;
  return (
    <>
      <span className="block">{headline(s)}</span>
      <span className="block text-xs font-normal">
        {k.per === "occasion" &&
          k.listed &&
          `${plural(k.cases.length, "Case")} · `}
        {(k.per === "occasion" || k.per === "rolling") &&
          (k.proRate ? "Pro-rated by Working pattern" : "Not pro-rated")}
      </span>
      <span className="block text-xs font-normal">{approvalText(s)}</span>
      {changes > 0 && (
        <span className="block text-xs font-medium text-amber-700">
          {plural(changes, "change")} from {above!.from.name}
        </span>
      )}
    </>
  );
}

export const move = (cases: Case[], at: number, by: number) => {
  const next = [...cases];
  const [one] = next.splice(at, 1);
  next.splice(at + by, 0, one!);
  return next;
};

function CaseTable({
  k,
  onChange,
}: {
  k: Occasion;
  onChange: (k: Occasion) => void;
}) {
  const change = (at: number, one: Case) =>
    onChange({ ...k, cases: k.cases.map((was, i) => (i === at ? one : was)) });
  return (
    <div className="flex flex-col gap-2">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-muted-foreground">
            <th className="pb-1 font-medium">Case</th>
            <th className="pb-1 font-medium">Allowance</th>
            <th className="pb-1 font-medium">Deadline</th>
            <th className="pb-1 font-medium">Most Blocks</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {k.cases.map((one, at) => (
            <tr key={one.id} className="align-top">
              <td className="w-full py-1 pr-2">
                <Input
                  aria-label="Case’s name"
                  value={one.name}
                  title={one.name}
                  maxLength={80}
                  placeholder="Death of a parent, say"
                  className="min-w-56"
                  onChange={(event) =>
                    change(at, { ...one, name: event.target.value })
                  }
                />
              </td>
              <td className="py-1 pr-2">
                <span className="flex h-9 items-center gap-2 whitespace-nowrap">
                  {one.allowance !== null && (
                    <Amount
                      key={k.unit}
                      unit={k.unit}
                      value={one.allowance}
                      onChange={(allowance) =>
                        change(at, { ...one, allowance })
                      }
                    />
                  )}
                  <Tick
                    checked={one.allowance === null}
                    onChange={(none) =>
                      change(at, {
                        ...one,
                        allowance: none ? null : k.unit === "hours" ? 480 : 1,
                      })
                    }
                  >
                    <span className="text-xs">None fixed</span>
                  </Tick>
                </span>
              </td>
              <td className="py-1 pr-2">
                <DeadlineInput
                  value={one.deadline}
                  onChange={(deadline) => change(at, { ...one, deadline })}
                />
              </td>
              <td className="py-1 pr-2">
                <Input
                  type="number"
                  min={1}
                  aria-label="Most Blocks"
                  placeholder="Any"
                  className="w-16"
                  value={one.mostBlocks ?? ""}
                  onChange={(event) =>
                    change(at, {
                      ...one,
                      mostBlocks: event.target.value
                        ? Number(event.target.value)
                        : null,
                    })
                  }
                />
              </td>
              <td className="py-1">
                <span className="flex h-9 items-center">
                  <Button
                    type="button"
                    size="icon-xs"
                    variant="ghost"
                    aria-label="Move up"
                    disabled={at === 0}
                    onClick={() =>
                      onChange({ ...k, cases: move(k.cases, at, -1) })
                    }
                  >
                    <ChevronUpIcon className="size-4" />
                  </Button>
                  <Button
                    type="button"
                    size="icon-xs"
                    variant="ghost"
                    aria-label="Move down"
                    disabled={at === k.cases.length - 1}
                    onClick={() =>
                      onChange({ ...k, cases: move(k.cases, at, 1) })
                    }
                  >
                    <ChevronDownIcon className="size-4" />
                  </Button>
                  <Button
                    type="button"
                    size="icon-xs"
                    variant="ghost"
                    aria-label="Remove"
                    disabled={k.cases.length === 1}
                    onClick={() =>
                      onChange({
                        ...k,
                        cases: k.cases.filter((_, i) => i !== at),
                      })
                    }
                  >
                    <XMarkIcon className="size-4" />
                  </Button>
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="self-start"
        onClick={() => onChange({ ...k, cases: [...k.cases, newCase()] })}
      >
        <PlusIcon className="size-4" /> Add a Case
      </Button>
    </div>
  );
}

export function DialogA(props: DialogProps) {
  const { type, policy, initial, above, onSave, onClose } = props;
  const [s, setS] = useState(initial);
  const k = s.counting;
  const set = (counting: Settings["counting"]) => setS({ ...s, counting });
  const changes = above ? changesOf(s, above.settings) : [];
  const listed = k.per === "occasion" && k.listed;
  return (
    <Shell
      title={`${type.name} in ${policy.name}`}
      description={
        above
          ? `${above.from.name} gives: ${lowerFirst(headline(above.settings))}. Setting it here replaces all of its settings.`
          : "Not offered by the layers above: setting it here adds it."
      }
      wide={cn(listed ? "sm:max-w-5xl" : "sm:max-w-xl")}
      onClose={onClose}
      onSave={() => onSave(s)}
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
        <>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-medium">Allowance</span>
            <Amount
              key={k.unit}
              unit={k.unit}
              value={k.allowance}
              onChange={(allowance) => set({ ...k, allowance })}
            />
            <span>in</span>
            <LengthInput r={k} onChange={set} />
          </div>
          <Radios
            legend="Rolling period runs"
            value={k.direction}
            options={[
              ["forward", "Forward", "From the first day taken"],
              ["backward", "Backward", "Back from each day taken"],
            ]}
            onChange={(direction) => set({ ...k, direction })}
          />
          <p className={hint}>
            {rollingExample(k)} Days beyond the Allowance are shown, never
            refused.
          </p>
          <ProRate k={k} onChange={set} />
        </>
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
                "The Worker picks which, each with its own amount",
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
          {k.listed ? (
            <CaseTable k={k} onChange={set} />
          ) : (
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
      {changes.length > 0 && (
        <p className="text-xs font-medium text-amber-700">
          Differs from {above!.from.name}: {changes.join(". ")}. Allowed, but is
          it meant?
        </p>
      )}
    </Shell>
  );
}
