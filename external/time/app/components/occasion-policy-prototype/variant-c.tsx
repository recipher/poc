/**
 * PROTOTYPE, variant C: the layer above and this Policy side by
 * side, a row per Case, and a Rolling period drawn as a line of time. An
 * Account's cell says only what it changes.
 */
import { ArrowRightIcon, PlusIcon, XMarkIcon } from "@heroicons/react/16/solid";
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
  rollingExample,
  Shell,
  unitOptions,
  withPer,
  type DialogProps,
} from "./fields";
import {
  amount,
  approvalText,
  caseText,
  changesOf,
  diffCases,
  headline,
  newCase,
  type Case,
  type Occasion,
  type Rolling,
  type Settings,
} from "./model";

export function CellC({
  s,
  above,
}: {
  s: Settings;
  above: DialogProps["above"];
}) {
  const k = s.counting;
  if (above && above.settings.counting.per === k.per) {
    const changes = changesOf(s, above.settings);
    return (
      <>
        <span className="block">
          {changes.length === 0
            ? `Same as ${above.from.name}`
            : `As ${above.from.name}, but:`}
        </span>
        <span className="block text-xs font-normal">
          {changes.map((change) => (
            <span key={change} className="block">
              {change}
            </span>
          ))}
        </span>
      </>
    );
  }
  const shown = k.per === "occasion" && k.listed ? k.cases.slice(0, 3) : [];
  return (
    <>
      <span className="block">{headline(s)}</span>
      {shown.map((one) => (
        <span key={one.id} className="block truncate text-xs font-normal">
          {amount(one.allowance, (k as Occasion).unit)} · {one.name}
        </span>
      ))}
      {k.per === "occasion" && k.cases.length > 3 && (
        <span className="block text-xs font-normal">
          and {k.cases.length - 3} more Cases
        </span>
      )}
      <span className="block text-xs font-normal">{approvalText(s)}</span>
    </>
  );
}

/** A Rolling period as a line of time: used days, and what the period holds. */
function Strip({ r }: { r: Rolling }) {
  const forward = r.direction === "forward";
  const days = [12, 40, 62, 88];
  const span = 50;
  const windows = forward
    ? [
        [12, 12 + span],
        [62.5, 100],
      ]
    : [[88 - span, 88]];
  return (
    <div className="flex flex-col gap-1">
      <div className="relative h-10 rounded border bg-background">
        {windows.map(([from, to]) => (
          <div
            key={from}
            className="absolute inset-y-1 rounded bg-primary/15"
            style={{ left: `${from}%`, width: `${to! - from!}%` }}
          />
        ))}
        {days.map((day) => (
          <div
            key={day}
            className={cn(
              "absolute inset-y-2.5 w-1.5 rounded",
              windows.some(([from, to]) => day >= from! - 1 && day <= to!)
                ? "bg-primary"
                : "bg-muted-foreground/40",
            )}
            style={{ left: `${day}%` }}
          />
        ))}
      </div>
      <p className={hint}>
        {forward
          ? "Each bar is leave taken. The first opens a period; the first after it ends opens the next."
          : "Each bar is leave taken. The latest is counted with those in the shaded period before it."}{" "}
        {rollingExample(r)}
      </p>
    </div>
  );
}

export function DialogC(props: DialogProps) {
  const { type, policy, initial, above, onSave, onClose } = props;
  const [s, setS] = useState(initial);
  const [open, setOpen] = useState<string>();
  const k = s.counting;
  const set = (counting: Settings["counting"]) => setS({ ...s, counting });
  const aboveK = above?.settings.counting;
  const aboveList = aboveK?.per === "occasion" ? aboveK : undefined;
  const rows =
    k.per !== "occasion"
      ? []
      : aboveList
        ? diffCases(k, aboveList)
        : k.cases.map((own) => ({
            own,
            above: undefined,
            changes: [],
            was: [],
            less: false,
          }));
  const change = (one: Case) =>
    k.per === "occasion" &&
    set({ ...k, cases: k.cases.map((was) => (was.id === one.id ? one : was)) });
  return (
    <Shell
      title={`${type.name} in ${policy.name}`}
      description={
        above
          ? `${above.from.name} on the left, this Policy on the right. Saving keeps a whole copy here.`
          : "Not offered by the layers above: setting it here adds it."
      }
      wide="sm:max-w-4xl"
      onClose={onClose}
      onSave={() => onSave(s)}
      footer={<HandBack {...props} />}
    >
      <div className="flex flex-wrap items-center gap-2 text-sm">
        Counts
        <Pick
          label="Counts"
          value={k.per}
          options={perOptions.map(([key, text]) => [key, text] as const)}
          onChange={(per) => setS(withPer(s, per, initial.counting))}
        />
        {(k.per === "occasion" || k.per === "rolling") && (
          <>
            in
            <Pick
              label="Counted in"
              value={k.unit}
              options={unitOptions(k.per).map(
                ([key, text]) => [key, text] as const,
              )}
              onChange={(unit) => set(inUnit(k, unit))}
            />
          </>
        )}
        {k.per === "occasion" && (
          <Pick
            label="Allowance"
            value={k.listed ? "list" : "one"}
            options={[
              ["one", "one amount"],
              ["list", "a list of Cases"],
            ]}
            onChange={(next) =>
              set({
                ...k,
                listed: next === "list",
                cases: next === "list" ? k.cases : k.cases.slice(0, 1),
              })
            }
          />
        )}
      </div>
      {k.per === "rolling" && (
        <div className="grid gap-4 text-sm sm:grid-cols-[14rem_1fr]">
          <div className="rounded-md border bg-muted/40 p-3 text-muted-foreground">
            <span className="block text-xs font-medium">
              {above?.from.name ?? "Layers above"}
            </span>
            {above ? headline(above.settings) : "Not offered"}
          </div>
          <div className="flex flex-col gap-3 rounded-md border p-3">
            <span className="text-xs font-medium">{policy.name}</span>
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
            <Strip r={k} />
          </div>
        </div>
      )}
      {k.per === "occasion" && !k.listed && (
        <CaseFields
          one={k.cases[0]!}
          unit={k.unit}
          onChange={(one) => set({ ...k, cases: [one] })}
        />
      )}
      {k.per === "occasion" && k.listed && (
        <div className="flex flex-col gap-2">
          <table className="w-full table-fixed text-sm">
            <thead>
              <tr className="text-left text-xs text-muted-foreground">
                <th className="w-[38%] pb-1 font-medium">
                  {aboveList ? above!.from.name : "Layers above: not offered"}
                </th>
                <th className="w-8" />
                <th className="pb-1 font-medium">{policy.name}</th>
                <th className="w-8" />
              </tr>
            </thead>
            <tbody>
              {rows.map((d) => {
                const id = d.own?.id ?? `gone${d.above!.id}`;
                const changed =
                  d.changes.length > 0 || !d.own || (aboveList && !d.above);
                return (
                  <tr
                    key={id}
                    className={cn("align-top", changed && "bg-amber-50")}
                  >
                    <td className="border-t p-2 text-muted-foreground">
                      {d.above ? (
                        <>
                          {d.above.name}
                          <span className="block text-xs">
                            {caseText(d.above, aboveList!.unit)}
                          </span>
                        </>
                      ) : (
                        "–"
                      )}
                    </td>
                    <td className="border-t py-2.5">
                      {changed && (
                        <ArrowRightIcon className="size-4 text-amber-700" />
                      )}
                    </td>
                    <td className="border-t p-2">
                      {!d.own ? (
                        <span className="flex items-center gap-2">
                          Not given here
                          <button
                            type="button"
                            className="text-xs underline"
                            onClick={() =>
                              set({ ...k, cases: [...k.cases, d.above!] })
                            }
                          >
                            Give it
                          </button>
                        </span>
                      ) : open === d.own.id ? (
                        <div className="flex flex-col gap-3">
                          <Input
                            aria-label="Case’s name"
                            autoFocus
                            maxLength={80}
                            placeholder="Death of a parent, say"
                            value={d.own.name}
                            onChange={(event) =>
                              change({ ...d.own!, name: event.target.value })
                            }
                          />
                          <CaseFields
                            one={d.own}
                            unit={k.unit}
                            onChange={change}
                          />
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="self-start"
                            onClick={() => setOpen(undefined)}
                          >
                            Done
                          </Button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          className="w-full rounded text-left hover:bg-muted"
                          onClick={() => setOpen(d.own!.id)}
                        >
                          {d.own.name || "New Case"}
                          <span className="block text-xs text-muted-foreground">
                            {caseText(d.own, k.unit)}
                          </span>
                        </button>
                      )}
                    </td>
                    <td className="border-t py-2">
                      {d.own && k.cases.length > 1 && (
                        <Button
                          type="button"
                          size="icon-xs"
                          variant="ghost"
                          aria-label="Remove"
                          onClick={() =>
                            set({
                              ...k,
                              cases: k.cases.filter(
                                (one) => one.id !== d.own!.id,
                              ),
                            })
                          }
                        >
                          <XMarkIcon className="size-4" />
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="self-start"
            onClick={() => {
              const one = newCase();
              set({ ...k, cases: [...k.cases, one] });
              setOpen(one.id);
            }}
          >
            <PlusIcon className="size-4" /> Add a Case
          </Button>
        </div>
      )}
      {(k.per === "occasion" || k.per === "rolling") && (
        <>
          <ProRate k={k} onChange={set} />
          <Approval s={s} onChange={setS} />
        </>
      )}
      {(k.per === "leaveYear" || k.per === "arrival") && <AsToday />}
    </Shell>
  );
}
