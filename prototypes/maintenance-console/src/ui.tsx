// PROTOTYPE, throwaway. Small pieces the three variants share: buttons,
// badges, the command form, the subscribers' status, and previews of what
// Users see (the Shell's banner and the maintenance page). Layout is each
// variant's own.

import {
  CheckCircleIcon,
  ClockIcon,
  ExclamationTriangleIcon,
  NoSymbolIcon,
  PauseCircleIcon,
  PlayCircleIcon,
  WrenchScrewdriverIcon,
  XMarkIcon,
} from "@heroicons/react/16/solid";
import { type ReactNode, useEffect, useState } from "react";

import {
  type Command,
  type Entry,
  fromLocal,
  fromNow,
  label,
  ownerLabel,
  type PlannedEntry,
  plannedOf,
  refusal,
  shortLabel,
  type Stage,
  type Status,
  type Target,
  targeted,
  toLocal,
  type Warning,
  when,
  type WriterRow,
  writerRows,
  writersOf,
} from "./model.ts";

export type VariantProps = {
  stage: Stage;
  now: Date;
  exec: (c: Command) => void;
};

export const cx = (...c: (string | false | undefined)[]) => c.filter(Boolean).join(" ");

export function Button({
  tone = "outline",
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  tone?: "primary" | "outline" | "ghost" | "danger" | "warn";
}) {
  return (
    <button
      {...props}
      className={cx(
        "inline-flex h-9 items-center justify-center gap-1.5 rounded-md px-3 text-sm font-medium whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-zinc-400 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4",
        tone === "primary" && "bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200",
        tone === "outline" && "border border-zinc-200 bg-white hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:hover:bg-zinc-800",
        tone === "ghost" && "hover:bg-zinc-100 dark:hover:bg-zinc-800",
        tone === "danger" && "bg-red-600 text-white hover:bg-red-700",
        tone === "warn" && "bg-amber-500 text-amber-950 hover:bg-amber-400",
        className,
      )}
    />
  );
}

export function Badge({ tone, children }: { tone: "open" | "announced" | "due" | "shut" | "muted"; children: ReactNode }) {
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap [&_svg]:size-3.5",
        tone === "open" && "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200",
        tone === "announced" && "bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-200",
        tone === "due" && "bg-amber-200 text-amber-950 dark:bg-amber-800 dark:text-amber-50",
        tone === "shut" && "bg-red-50 text-red-800 dark:bg-red-950 dark:text-red-200",
        tone === "muted" && "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300",
      )}
    >
      {children}
    </span>
  );
}

export function StatusBadge({ status }: { status: Status }) {
  if (status.kind === "shut")
    return (
      <Badge tone="shut">
        <WrenchScrewdriverIcon />
        {status.bySuite ? "Shut with the suite" : "Under maintenance"}
      </Badge>
    );
  if (status.kind === "announced")
    return (
      <Badge tone={status.due ? "due" : "announced"}>
        <ClockIcon />
        {status.due ? "Due now" : "Announced"}
      </Badge>
    );
  return (
    <Badge tone="open">
      <CheckCircleIcon />
      Open
    </Badge>
  );
}

/** One line on a status's times. */
export function statusDetail(status: Status, now: Date) {
  if (status.kind === "shut") {
    const e = status.entry;
    return `Since ${when(e.since)} (${fromNow(e.since, now)})${e.until ? ` · expected back ${when(e.until, e.since)} (${fromNow(e.until, now)})` : " · no end given"}`;
  }
  if (status.kind === "announced") {
    const p = status.entry;
    return `From ${when(p.at)} (${fromNow(p.at, now)})${p.until ? ` until ${when(p.until, p.at)}` : ""}`;
  }
  return "";
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="grid gap-1.5 text-sm">
      <span className="font-medium">{label}</span>
      {children}
      {hint && <span className="text-xs text-zinc-500">{hint}</span>}
    </label>
  );
}

export const inputClass =
  "h-9 w-full rounded-md border border-zinc-200 bg-white px-3 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-zinc-400 focus-visible:outline-none dark:border-zinc-700 dark:bg-zinc-900";

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-40 grid place-items-center bg-black/40 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className={cx("max-h-[90vh] w-full overflow-auto rounded-xl bg-white p-6 shadow-xl dark:bg-zinc-900", wide ? "max-w-3xl" : "max-w-lg")}
      >
        <div className="mb-4 flex items-start justify-between gap-4">
          <h2 className="text-lg font-semibold">{title}</h2>
          <Button tone="ghost" className="-mt-1 -mr-2 size-9 px-0" onClick={onClose} aria-label="Close">
            <XMarkIcon />
          </Button>
        </div>
        {children}
      </div>
    </div>
  );
}

export type Draft = { at?: string; until?: string; message?: string };

/**
 * The form for shutting a target (`on`) or announcing its maintenance
 * (`announce`): its times and message, what it will do, and, to shut the
 * whole suite, the stage's name typed to confirm. `onDraft` hears every
 * change, so a variant can preview it.
 */
export function CommandForm({
  kind,
  target,
  stage,
  now,
  exec,
  onDone,
  onDraft,
  initial,
}: {
  kind: "on" | "announce";
  target: Target;
  stage: Stage;
  now: Date;
  exec: (c: Command) => void;
  onDone: () => void;
  onDraft?: (d: Draft) => void;
  initial?: Draft;
}) {
  const planned = plannedOf(stage.sw, target);
  const [at, setAt] = useState(toLocal(initial?.at));
  const [until, setUntil] = useState(toLocal(initial?.until));
  const [message, setMessage] = useState(initial?.message ?? "");
  const [confirm, setConfirm] = useState("");
  const draft = { at: fromLocal(at), until: fromLocal(until), message: message || undefined };
  useEffect(() => onDraft?.(draft), [at, until, message]); // eslint-disable-line react-hooks/exhaustive-deps

  const command: Command =
    kind === "on"
      ? { kind: "on", target, until: draft.until, message: draft.message }
      : { kind: "announce", target, at: draft.at ?? "", until: draft.until, message: draft.message };
  const refused = refusal(command, now);
  const needsConfirm = kind === "on" && target === "suite";
  const blocked = !!refused || (needsConfirm && confirm !== stage.name);
  const paused = targeted(target).map((s) => s.name);

  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (blocked) return;
        exec(command);
        onDone();
      }}
    >
      {kind === "announce" && (
        <Field label="Due to start" hint="Nothing starts by itself: you still shut it at the time.">
          <input id="at" type="datetime-local" className={inputClass} value={at} onChange={(e) => setAt(e.target.value)} />
        </Field>
      )}
      <Field label="Expected to end" hint={kind === "on" && planned?.until ? `Leave empty to keep the announcement’s, ${when(planned.until)}.` : "Optional."}>
        <input id="until" type="datetime-local" className={inputClass} value={until} onChange={(e) => setUntil(e.target.value)} />
      </Field>
      <Field label={kind === "on" ? "Message on the maintenance page" : "Message after the banner’s sentence"} hint={kind === "on" && planned?.message ? "Leave empty to keep the announcement’s." : "Optional."}>
        <textarea
          id="message"
          rows={3}
          className={cx(inputClass, "h-auto py-2")}
          value={message}
          placeholder={kind === "on" ? planned?.message ?? "Closed until maintenance work is completed." : ""}
          onChange={(e) => setMessage(e.target.value)}
        />
      </Field>
      <div className="rounded-lg bg-zinc-50 p-3 text-sm dark:bg-zinc-800/60">
        <p className="mb-1 font-medium">What this does on {stage.name}</p>
        {kind === "announce" ? (
          <ul className="list-disc space-y-0.5 pl-5 text-zinc-600 dark:text-zinc-300">
            <li>Writes {label(target)}’s announcement under <code>planned</code>; the Shell shows its banner within 5 minutes.</li>
            <li>Shuts nothing and pauses no writer.</li>
          </ul>
        ) : (
          <ul className="list-disc space-y-0.5 pl-5 text-zinc-600 dark:text-zinc-300">
            <li>Writes the switch: every request to {shortLabel(target)} gets the maintenance page within 30 s, Administrators included.</li>
            {planned && <li>Clears its announcement, so the banner and the page never show together.</li>}
            <li>Then pauses {paused.length ? paused.join(", ") : "no buffered subscriber"}.</li>
            {writersOf(target)
              .filter((l) => !l.includes("pauses"))
              .map((l) => (
                <li key={l}>{l}.</li>
              ))}
          </ul>
        )}
      </div>
      {needsConfirm && (
        <Field label={`Type ${stage.name} to shut the whole suite`}>
          <input id="confirm" className={inputClass} value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" />
        </Field>
      )}
      {refused && <p className="text-sm text-red-600">{refused}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" tone={kind === "on" ? "danger" : "warn"} disabled={blocked}>
          {kind === "on" ? `Shut ${shortLabel(target)}` : "Announce"}
        </Button>
      </div>
    </form>
  );
}

/** The Shell's banner for one announcement, as Users see it. */
export function BannerPreview({ target, entry, now }: { target: Target; entry: PlannedEntry; now: Date }) {
  const name = shortLabel(target);
  const due = new Date(entry.at) <= now;
  return (
    <p className="flex items-start gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-100">
      <WrenchScrewdriverIcon aria-hidden className="mt-0.5 size-4 flex-none text-amber-500" />
      <span>
        {due
          ? `${name}’s maintenance is due to start now.`
          : `${name} will be under maintenance from ${when(entry.at)} (${fromNow(entry.at, now)})${entry.until ? ` until ${when(entry.until, entry.at)}` : ""}.`}
        {entry.message && ` ${entry.message}`}
      </span>
    </p>
  );
}

/** The maintenance page's body, in miniature. */
export function MaintenancePagePreview({ target, entry, now }: { target: Target; entry: Entry; now: Date }) {
  const start = new Date(entry.since).getTime();
  const end = entry.until ? new Date(entry.until).getTime() : undefined;
  const done = end ? Math.min(100, Math.max(0, ((now.getTime() - start) / (end - start)) * 100)) : undefined;
  return (
    <div className="mx-auto max-w-md p-6">
      <h3 className="flex flex-wrap items-center gap-2 text-xl font-semibold">
        {shortLabel(target)}
        <Badge tone="shut">Under maintenance</Badge>
      </h3>
      {done !== undefined && (
        <div className="mt-4">
          <div className="h-1.5 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-700">
            <div className="h-full bg-red-500" style={{ width: `${done}%` }} />
          </div>
          <p className="mt-1 flex justify-between text-xs text-zinc-500">
            <span>{when(entry.since)}</span>
            <span>{when(entry.until!, entry.since)}</span>
          </p>
        </div>
      )}
      <p className="mt-4 text-xs font-medium tracking-wide text-zinc-500">Updates</p>
      <p className="mt-1 text-sm">{entry.message ?? "Closed until maintenance work is completed."}</p>
      {target !== "suite" && <p className="mt-4 text-sm text-zinc-500">The rest of Pock is still open — pick another App from the menu.</p>}
    </div>
  );
}

export function WarningList({ warnings, compact }: { warnings: Warning[]; compact?: boolean }) {
  if (warnings.length === 0) return null;
  return (
    <ul className={cx("grid gap-2", compact && "gap-1")}>
      {warnings.map((w) => (
        <li
          key={w.text}
          className={cx(
            "flex items-start gap-2 rounded-md px-3 py-2 text-sm",
            w.tone === "danger" ? "bg-red-50 text-red-900 dark:bg-red-950 dark:text-red-100" : "bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-100",
          )}
        >
          <ExclamationTriangleIcon className="mt-0.5 size-4 flex-none" />
          {w.text}
        </li>
      ))}
    </ul>
  );
}

const writerState: Record<WriterRow["state"], { text: string; Icon: typeof PlayCircleIcon; tone: string }> = {
  running: { text: "Running", Icon: PlayCircleIcon, tone: "text-emerald-700 dark:text-emerald-300" },
  paused: { text: "Paused", Icon: PauseCircleIcon, tone: "text-amber-700 dark:text-amber-300" },
  missing: { text: "No mapping", Icon: NoSymbolIcon, tone: "text-red-700 dark:text-red-300" },
  live: { text: "Live, unbuffered", Icon: PlayCircleIcon, tone: "text-emerald-700 dark:text-emerald-300" },
  dropping: { text: "Dropping events", Icon: NoSymbolIcon, tone: "text-amber-700 dark:text-amber-300" },
  scheduled: { text: "Scheduled", Icon: PlayCircleIcon, tone: "text-emerald-700 dark:text-emerald-300" },
  skipping: { text: "Skipping runs", Icon: PauseCircleIcon, tone: "text-amber-700 dark:text-amber-300" },
};

export function WriterState({ row }: { row: WriterRow }) {
  const s = writerState[row.state];
  return (
    <span className={cx("inline-flex items-center gap-1 text-sm whitespace-nowrap", s.tone)}>
      <s.Icon className="size-4" />
      {s.text}
      {row.flagged && row.state !== "missing" && <Badge tone="shut">Disagrees</Badge>}
    </span>
  );
}

/**
 * Every writer's status, as `npm run maintenance -- status` reports it,
 * with a fix for a mapping that disagrees with the switch. `only` narrows
 * it to one target's writers.
 */
export function WritersTable({ stage, exec, only }: { stage: Stage; exec: (c: Command) => void; only?: Target }) {
  const rows = writerRows(stage).filter((r) => !only || only === "suite" || r.owner === only);
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="text-xs text-zinc-500">
          <tr className="border-b border-zinc-200 dark:border-zinc-800">
            <th className="py-2 pr-3 font-medium">Writer</th>
            {!only && <th className="py-2 pr-3 font-medium">Belongs to</th>}
            <th className="py-2 pr-3 font-medium">Kind</th>
            <th className="py-2 pr-3 font-medium">State</th>
            <th className="py-2 font-medium" />
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.name} className="border-b border-zinc-100 last:border-0 dark:border-zinc-800/60">
              <td className="py-2 pr-3 font-mono text-xs">{r.name}</td>
              {!only && <td className="py-2 pr-3">{ownerLabel(r.owner)}</td>}
              <td className="py-2 pr-3 text-zinc-500">{r.kind === "job" ? "Scheduled job" : r.buffered ? "Subscriber, queued" : "Subscriber, unbuffered"}</td>
              <td className="py-2 pr-3">
                <WriterState row={r} />
              </td>
              <td className="py-2 text-right">
                {r.flagged && r.state !== "missing" && (
                  <Button className="h-7 text-xs" onClick={() => exec({ kind: "resync", name: r.name, enabled: r.state === "paused" })}>
                    {r.state === "paused" ? "Resume" : "Pause"}
                  </Button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
