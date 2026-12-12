// PROTOTYPE, throwaway. Variant A, "Control board": one dense table with a
// row for the suite and each App, every action a button on its row, forms
// in a side sheet, and the writers' status (as `status` reports it) in full
// below. Answers "what's the state of everything, and let me act on it".

import { ChevronDownIcon, ChevronRightIcon } from "@heroicons/react/16/solid";
import { Fragment, useState } from "react";

import { label, statusOf, type Target, targets, warnings, writerRows } from "../model.ts";
import {
  Button,
  CommandForm,
  cx,
  StatusBadge,
  statusDetail,
  type VariantProps,
  WarningList,
  WritersTable,
} from "../ui.tsx";

export function Board({ stage, now, exec }: VariantProps) {
  const [sheet, setSheet] = useState<{ kind: "on" | "announce"; target: Target }>();
  const [open, setOpen] = useState<Target>();
  const warns = warnings(stage, now);
  const rows = writerRows(stage);

  const summary = (t: Target) => {
    const mine = rows.filter((r) => (t === "suite" ? true : r.owner === t));
    if (mine.length === 0) return { text: "No writers", flagged: false };
    const held = mine.filter((r) => ["paused", "dropping", "skipping"].includes(r.state)).length;
    const flagged = mine.some((r) => r.flagged);
    return {
      text: held === 0 ? `${mine.length} running` : held === mine.length ? `All ${mine.length} held` : `${held} of ${mine.length} held`,
      flagged,
    };
  };

  return (
    <main className="mx-auto grid max-w-6xl gap-6 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{stage.name}</h1>
          <p className="text-sm text-zinc-500">
            {targets.filter((t) => statusOf(stage.sw, t, now).kind === "shut").length} shut ·{" "}
            {targets.filter((t) => statusOf(stage.sw, t, now).kind === "announced").length} announced · {warns.length} to look at
          </p>
        </div>
      </div>

      <WarningList warnings={warns} />

      <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
        <table className="w-full min-w-[820px] text-left text-sm">
          <thead className="text-xs text-zinc-500">
            <tr className="border-b border-zinc-200 dark:border-zinc-800">
              <th className="w-8" />
              <th className="py-2.5 pr-3 font-medium">Target</th>
              <th className="py-2.5 pr-3 font-medium">State</th>
              <th className="py-2.5 pr-3 font-medium">Message</th>
              <th className="py-2.5 pr-3 font-medium">Writers</th>
              <th className="py-2.5 pr-4 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            {targets.map((t) => {
              const s = statusOf(stage.sw, t, now);
              const w = summary(t);
              const expanded = open === t;
              const message = s.kind === "open" ? undefined : s.entry.message;
              return (
                <Fragment key={t}>
                  <tr className={cx("border-b border-zinc-100 align-top dark:border-zinc-800/60", t === "suite" && "bg-zinc-50 dark:bg-zinc-800/40")}>
                    <td className="py-3 pl-2">
                      <Button tone="ghost" className="size-7 px-0" onClick={() => setOpen(expanded ? undefined : t)} aria-label={`${expanded ? "Hide" : "Show"} ${label(t)}’s writers`} aria-expanded={expanded}>
                        {expanded ? <ChevronDownIcon className="size-4" /> : <ChevronRightIcon className="size-4" />}
                      </Button>
                    </td>
                    <td className="py-3 pr-3 font-medium">{label(t)}</td>
                    <td className="py-3 pr-3">
                      <StatusBadge status={s} />
                      <p className="mt-1 max-w-64 text-xs text-zinc-500">{statusDetail(s, now)}</p>
                    </td>
                    <td className="max-w-64 py-3 pr-3 text-zinc-600 dark:text-zinc-300">{message ?? <span className="text-zinc-400">—</span>}</td>
                    <td className="py-3 pr-3">
                      <span className={cx(w.flagged && "font-medium text-red-700 dark:text-red-300")}>{w.text}</span>
                      {w.flagged && <p className="text-xs text-red-700 dark:text-red-300">Needs attention</p>}
                    </td>
                    <td className="py-3 pr-4">
                      <div className="flex justify-end gap-2">
                        {s.kind === "announced" ? (
                          <Button className="h-8" onClick={() => exec({ kind: "unannounce", target: t })}>
                            Withdraw
                          </Button>
                        ) : (
                          s.kind === "open" && (
                            <Button className="h-8" onClick={() => setSheet({ kind: "announce", target: t })}>
                              Announce
                            </Button>
                          )
                        )}
                        {s.kind === "shut" && !s.bySuite ? (
                          <Button className="h-8" tone="primary" onClick={() => exec({ kind: "off", target: t })}>
                            Reopen
                          </Button>
                        ) : (
                          <Button className="h-8" tone={s.kind === "announced" && s.due ? "danger" : "outline"} disabled={s.kind === "shut"} onClick={() => setSheet({ kind: "on", target: t })}>
                            Shut
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                  {expanded && (
                    <tr className="border-b border-zinc-100 dark:border-zinc-800/60">
                      <td />
                      <td colSpan={5} className="py-2 pr-4">
                        <WritersTable stage={stage} exec={exec} only={t} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      <section className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
        <h2 className="mb-2 font-semibold">Writers on {stage.name}</h2>
        <WritersTable stage={stage} exec={exec} />
      </section>

      {sheet && (
        <div className="fixed inset-0 z-40 bg-black/30" onClick={() => setSheet(undefined)}>
          <aside onClick={(e) => e.stopPropagation()} className="absolute inset-y-0 right-0 w-full max-w-md overflow-auto bg-white p-6 shadow-xl dark:bg-zinc-900">
            <h2 className="mb-4 text-lg font-semibold">
              {sheet.kind === "on" ? "Shut" : "Announce maintenance of"} {label(sheet.target)}
            </h2>
            <CommandForm kind={sheet.kind} target={sheet.target} stage={stage} now={now} exec={exec} onDone={() => setSheet(undefined)} />
          </aside>
        </div>
      )}
    </main>
  );
}
