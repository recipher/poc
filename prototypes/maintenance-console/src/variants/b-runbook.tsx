// PROTOTYPE, throwaway. Variant B, "Runbook timeline": time is the primary
// axis. A fortnight's timeline of what's announced and what's shut, then
// each piece of work as a job walking the runbook in
// docs/development.md: announce, shut, deploy, check status, reopen. The
// writers' status is the "check" step, beside the work it belongs to.
// Answers "what's coming, and where am I in it".

import { CheckIcon, PlusIcon, BoltIcon } from "@heroicons/react/16/solid";
import { useState } from "react";

import {
  label,
  plannedOf,
  shortLabel,
  type Stage,
  statusOf,
  type Target,
  targets,
  warnings,
  when,
  writerRows,
  ownerLabel,
} from "../model.ts";
import {
  Button,
  CommandForm,
  cx,
  inputClass,
  Field,
  Modal,
  StatusBadge,
  statusDetail,
  type VariantProps,
  WarningList,
  WriterState,
} from "../ui.tsx";

const dayMs = 86_400_000;

export function Runbook({ stage, now, exec }: VariantProps) {
  const [form, setForm] = useState<{ kind: "on" | "announce"; target: Target }>();
  const [deployed, setDeployed] = useState<Partial<Record<Target, boolean>>>({});
  const warns = warnings(stage, now);
  const jobs = targets.filter((t) => entryOrPlanned(stage, t));

  return (
    <main className="mx-auto grid max-w-6xl gap-6 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Maintenance on {stage.name}</h1>
        <div className="flex gap-2">
          <Button tone="primary" onClick={() => setForm({ kind: "announce", target: "suite" })}>
            <PlusIcon />
            Plan maintenance
          </Button>
          <Button tone="danger" onClick={() => setForm({ kind: "on", target: "suite" })}>
            <BoltIcon />
            Shut now
          </Button>
        </div>
      </div>

      <Timeline stage={stage} now={now} />

      <WarningList warnings={warns.filter((w) => !w.target || !jobs.includes(w.target))} />

      <section className="grid gap-4">
        <h2 className="font-semibold">Jobs</h2>
        {jobs.length === 0 && <p className="text-sm text-zinc-500">Nothing announced or shut. Plan maintenance to start a job.</p>}
        {jobs.map((t) => (
          <Job
            key={t}
            target={t}
            stage={stage}
            now={now}
            deployed={!!deployed[t]}
            setDeployed={(v) => setDeployed((d) => ({ ...d, [t]: v }))}
            onShut={() => setForm({ kind: "on", target: t })}
            exec={exec}
            warns={warns.filter((w) => w.target === t).map((w) => w.text)}
          />
        ))}
      </section>

      {form && (
        <Modal title={form.kind === "on" ? "Shut now" : "Plan maintenance"} onClose={() => setForm(undefined)}>
          <div className="grid gap-4">
            <Field label="What">
              <select id="target" className={inputClass} value={form.target} onChange={(e) => setForm({ ...form, target: e.target.value as Target })}>
                {targets.map((t) => (
                  <option key={t} value={t}>
                    {label(t)}
                  </option>
                ))}
              </select>
            </Field>
            <CommandForm key={form.target} kind={form.kind} target={form.target} stage={stage} now={now} exec={exec} onDone={() => setForm(undefined)} />
          </div>
        </Modal>
      )}
    </main>
  );
}

const entryOrPlanned = (stage: Stage, t: Target) =>
  (t === "suite" ? stage.sw.suite : stage.sw.apps?.[t]) ?? plannedOf(stage.sw, t);

/** Two days back to twelve ahead, a row per target with something on it. */
function Timeline({ stage, now }: { stage: Stage; now: Date }) {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const from = start.getTime() - 2 * dayMs;
  const to = from + 14 * dayMs;
  const pos = (ms: number) => ((Math.min(Math.max(ms, from), to) - from) / (to - from)) * 100;
  const days = Array.from({ length: 14 }, (_, i) => new Date(from + i * dayMs));
  const rows = targets.filter((t) => entryOrPlanned(stage, t));

  return (
    <section className="overflow-x-auto rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
      <div className="min-w-[720px]">
        <div className="relative ml-36 flex text-xs text-zinc-500">
          {days.map((d) => (
            <span key={d.getTime()} className={cx("flex-1 border-l border-zinc-100 pl-1 dark:border-zinc-800", [0, 6].includes(d.getDay()) && "bg-zinc-50 dark:bg-zinc-800/40")}>
              {d.toLocaleDateString(undefined, { weekday: "short", day: "numeric" })}
            </span>
          ))}
        </div>
        <div className="relative mt-1">
          {rows.length === 0 && <p className="ml-36 py-3 text-sm text-zinc-500">Nothing in this fortnight.</p>}
          {rows.map((t) => {
            const e = t === "suite" ? stage.sw.suite : stage.sw.apps?.[t];
            const p = plannedOf(stage.sw, t);
            return (
              <div key={t} className="flex h-9 items-center">
                <span className="w-36 truncate pr-2 text-sm font-medium">{shortLabel(t)}</span>
                <div className="relative h-6 flex-1 rounded bg-zinc-50 dark:bg-zinc-800/40">
                  {e && (
                    <Bar
                      left={pos(new Date(e.since).getTime())}
                      right={e.until ? pos(new Date(e.until).getTime()) : 100}
                      open={!e.until}
                      className="bg-red-500 text-white"
                      text={e.until ? `Shut until ${when(e.until)}` : "Shut, no end given"}
                      short="Shut"
                    />
                  )}
                  {p && (
                    <Bar
                      left={pos(new Date(p.at).getTime())}
                      right={p.until ? pos(new Date(p.until).getTime()) : pos(new Date(p.at).getTime() + 3_600_000)}
                      open={!p.until}
                      className="bg-[repeating-linear-gradient(135deg,var(--color-amber-300)_0_6px,var(--color-amber-200)_6px_12px)] text-amber-950"
                      text={`Announced from ${when(p.at)}`}
                      short="Announced"
                    />
                  )}
                </div>
              </div>
            );
          })}
          <div className="pointer-events-none absolute inset-y-0 ml-36 w-[calc(100%-9rem)]">
            <div className="absolute inset-y-0 w-0.5 bg-fuchsia-600" style={{ left: `${pos(now.getTime())}%` }}>
              <span className="absolute -top-5 -translate-x-1/2 rounded bg-fuchsia-600 px-1 text-[11px] text-white">now</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function Bar({ left, right, open, className, text, short }: { left: number; right: number; open: boolean; className: string; text: string; short: string }) {
  return (
    <div
      title={text}
      className={cx("absolute inset-y-0 flex min-w-24 items-center overflow-hidden rounded px-1.5 text-xs font-medium whitespace-nowrap", open && "rounded-r-none [mask-image:linear-gradient(to_right,black_80%,transparent)]", className)}
      style={{ left: `${left}%`, width: `${Math.max(right - left, 0.8)}%` }}
    >
      {short}
    </div>
  );
}

type Step = { name: string; state: "done" | "current" | "todo"; body?: React.ReactNode };

function Job({
  target,
  stage,
  now,
  deployed,
  setDeployed,
  onShut,
  exec,
  warns,
}: {
  target: Target;
  stage: Stage;
  now: Date;
  deployed: boolean;
  setDeployed: (v: boolean) => void;
  onShut: () => void;
  exec: VariantProps["exec"];
  warns: string[];
}) {
  const s = statusOf(stage.sw, target, now);
  const shut = s.kind === "shut" && !s.bySuite;
  const all = writerRows(stage).filter((r) => target === "suite" || r.owner === target);
  const clean = all.every((r) => !r.flagged);
  // For the suite, only what's held or flagged; the rest as a count.
  const rows = target === "suite" ? all.filter((r) => r.flagged || !["running", "live", "scheduled"].includes(r.state)) : all;
  const rest = all.length - rows.length;
  const checked = shut && deployed && clean;

  const steps: Step[] = [
    {
      name: "Announce",
      state: "done",
      body: s.kind === "announced" && (
        <Button className="h-8" onClick={() => exec({ kind: "unannounce", target })}>
          Withdraw
        </Button>
      ),
    },
    {
      name: "Shut",
      state: shut ? "done" : "current",
      body: !shut && (
        <Button className="h-8" tone={s.kind === "announced" && s.due ? "danger" : "outline"} onClick={onShut}>
          Shut {shortLabel(target)}
        </Button>
      ),
    },
    {
      name: "Deploy",
      state: !shut ? "todo" : deployed ? "done" : "current",
      body: shut && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" className="size-4" checked={deployed} onChange={(e) => setDeployed(e.target.checked)} />
          Deployed (by hand, outside the console)
        </label>
      ),
    },
    {
      name: "Check status",
      state: !shut || !deployed ? "todo" : clean ? "done" : "current",
      body: (
        <ul className="grid gap-1">
          {rows.map((r) => (
            <li key={r.name} className="flex flex-wrap items-center justify-between gap-x-3">
              <span className="font-mono text-xs">
                {r.name}
                {target === "suite" && <span className="ml-1 font-sans text-zinc-500">· {ownerLabel(r.owner)}</span>}
              </span>
              <WriterState row={r} />
            </li>
          ))}
          {all.length === 0 && <li className="text-sm text-zinc-500">{shortLabel(target)} has no writers.</li>}
          {rest > 0 && <li className="text-sm text-zinc-500">{rest} more running as usual</li>}
        </ul>
      ),
    },
    {
      name: "Reopen",
      state: checked ? "current" : "todo",
      body: shut && (
        <Button className="h-8" tone={checked ? "primary" : "outline"} onClick={() => exec({ kind: "off", target })}>
          Reopen {shortLabel(target)}
        </Button>
      ),
    },
  ];

  return (
    <article className="rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
      <header className="flex flex-wrap items-center gap-3 border-b border-zinc-100 px-4 py-3 dark:border-zinc-800">
        <h3 className="font-semibold">{label(target)}</h3>
        <StatusBadge status={s} />
        <span className="text-xs text-zinc-500">{statusDetail(s, now)}</span>
      </header>
      {s.kind !== "open" && s.entry.message && <p className="px-4 pt-3 text-sm text-zinc-600 dark:text-zinc-300">“{s.entry.message}”</p>}
      {warns.length > 0 && (
        <ul className="mx-4 mt-3 grid gap-1 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100">
          {warns.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}
      <ol className="grid gap-px p-4 md:grid-cols-[repeat(3,minmax(0,1fr))_minmax(0,1.6fr)_minmax(0,1fr)] md:gap-3">
        {steps.map((step, i) => (
          <li key={step.name} className={cx("grid content-start gap-2 rounded-lg p-3", step.state === "current" ? "bg-zinc-100 ring-1 ring-zinc-300 dark:bg-zinc-800 dark:ring-zinc-600" : "")}>
            <p className="flex items-center gap-2 text-sm font-medium">
              <span
                className={cx(
                  "grid size-6 flex-none place-items-center rounded-full text-xs",
                  step.state === "done" ? "bg-emerald-600 text-white" : step.state === "current" ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900" : "bg-zinc-200 text-zinc-600 dark:bg-zinc-700 dark:text-zinc-300",
                )}
              >
                {step.state === "done" ? <CheckIcon className="size-3.5" /> : i + 1}
              </span>
              {step.name}
            </p>
            {step.body}
          </li>
        ))}
      </ol>
    </article>
  );
}
