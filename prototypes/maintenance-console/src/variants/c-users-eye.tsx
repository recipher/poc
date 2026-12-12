// PROTOTYPE, throwaway. Variant C, "Users' eye view": the primary surface
// is a mock of the Shell as Users would see it on this stage (banners,
// sidebar marks, the maintenance page), and the operator picks what to act
// on by clicking it. An inspector beside it holds the actions, the target's
// writers, and a form whose draft the mock previews as it's typed.
// Answers "what will Users actually see if I do this".

import { ClockIcon, WrenchScrewdriverIcon } from "@heroicons/react/16/solid";
import { useState } from "react";

import {
  apps,
  type Entry,
  label,
  plannedOf,
  type PlannedEntry,
  shortLabel,
  type Stage,
  statusOf,
  type Target,
  warnings,
} from "../model.ts";
import {
  BannerPreview,
  Button,
  CommandForm,
  cx,
  type Draft,
  MaintenancePagePreview,
  StatusBadge,
  statusDetail,
  type VariantProps,
  WarningList,
  WritersTable,
} from "../ui.tsx";

export function UsersEye({ stage, now, exec }: VariantProps) {
  const [target, setTarget] = useState<Target>("entities");
  const [form, setForm] = useState<"on" | "announce">();
  const [draft, setDraft] = useState<Draft>({});

  // What the mock shows: the stage as it is, with the draft laid over it.
  const preview: Stage = structuredClone(stage);
  if (form === "announce" && draft.at) {
    const p: PlannedEntry = { at: draft.at, until: draft.until, message: draft.message };
    if (target === "suite") (preview.sw.planned ??= {}).suite = p;
    else ((preview.sw.planned ??= {}).apps ??= {})[target] = p;
  }
  if (form === "on") {
    const p = plannedOf(stage.sw, target);
    const e: Entry = { since: now.toISOString(), until: draft.until ?? p?.until, message: draft.message ?? p?.message };
    if (target === "suite") preview.sw.suite = e;
    else (preview.sw.apps ??= {})[target] = e;
  }

  const s = statusOf(stage.sw, target, now);
  const close = () => {
    setForm(undefined);
    setDraft({});
  };
  const pick = (t: Target) => {
    close();
    setTarget(t);
  };

  return (
    <main className="mx-auto grid max-w-7xl gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[minmax(0,1fr)_380px]">
      <section className="grid content-start gap-2">
        <p className="flex items-center justify-between text-sm text-zinc-500">
          <span>
            What Users see on {stage.name}, viewing {shortLabel(target === "suite" ? "home" : target)}
            {form && <span className="ml-2 rounded bg-fuchsia-100 px-1.5 py-0.5 text-xs text-fuchsia-900 dark:bg-fuchsia-950 dark:text-fuchsia-100">Previewing your change</span>}
          </span>
          <span>Click the logo for the whole suite, or an App</span>
        </p>
        <ShellMock stage={preview} now={now} target={target} pick={pick} />
      </section>

      <aside className="grid content-start gap-4">
        <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-semibold">{label(target)}</h2>
            <StatusBadge status={s} />
          </div>
          <p className="mt-1 text-xs text-zinc-500">{statusDetail(s, now)}</p>
          {!form && (
            <div className="mt-4 flex flex-wrap gap-2">
              {s.kind === "open" && <Button onClick={() => setForm("announce")}>Announce maintenance</Button>}
              {s.kind === "announced" && <Button onClick={() => exec({ kind: "unannounce", target })}>Withdraw announcement</Button>}
              {s.kind === "shut" && !s.bySuite ? (
                <Button tone="primary" onClick={() => exec({ kind: "off", target })}>
                  Reopen {shortLabel(target)}
                </Button>
              ) : (
                s.kind !== "shut" && (
                  <Button tone={s.kind === "announced" && s.due ? "danger" : "outline"} onClick={() => setForm("on")}>
                    Shut {shortLabel(target)}
                  </Button>
                )
              )}
              {s.kind === "shut" && s.bySuite && <p className="text-sm text-zinc-500">Shut with the suite: reopen the suite to open it.</p>}
            </div>
          )}
          {form && (
            <div className="mt-4">
              <CommandForm
                key={form + target}
                kind={form}
                target={target}
                stage={stage}
                now={now}
                exec={exec}
                onDone={close}
                onDraft={setDraft}
                initial={form === "announce" ? { at: new Date(now.getTime() + 2 * 86_400_000).toISOString() } : undefined}
              />
            </div>
          )}
        </div>

        <WarningList compact warnings={warnings(stage, now).filter((w) => w.target === target || target === "suite")} />

        <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <h3 className="mb-1 font-semibold">{target === "suite" ? "Every writer" : `${shortLabel(target)}’s writers`}</h3>
          <WritersTable stage={stage} exec={exec} only={target} />
        </div>
      </aside>
    </main>
  );
}

/** The Shell, drawn from `stage`: what a User would see right now. */
function ShellMock({ stage, now, target, pick }: { stage: Stage; now: Date; target: Target; pick: (t: Target) => void }) {
  const viewing = target === "suite" ? "home" : target;
  const suiteShut = stage.sw.suite;
  const suitePlanned = stage.sw.planned?.suite;
  const appPlanned = stage.sw.planned?.apps?.[viewing];
  const appShut = stage.sw.apps?.[viewing];

  return (
    <div className={cx("overflow-hidden rounded-xl border-4 bg-white shadow-sm dark:bg-zinc-900", target === "suite" ? "border-fuchsia-500" : "border-zinc-300 dark:border-zinc-700")}>
      <div className="flex h-11 items-center gap-3 border-b border-zinc-200 px-3 dark:border-zinc-800">
        <button onClick={() => pick("suite")} className={cx("flex items-center gap-1.5 rounded px-1.5 py-1 font-semibold", target === "suite" && "bg-fuchsia-100 dark:bg-fuchsia-950")}>
          <WrenchScrewdriverIcon className="size-4 text-zinc-400" /> Pock
        </button>
        <span className="ml-auto size-7 rounded-full bg-zinc-200 dark:bg-zinc-700" />
      </div>
      {suiteShut ? (
        <div className="min-h-[460px] bg-zinc-50 dark:bg-zinc-950">
          <MaintenancePagePreview target="suite" entry={suiteShut} now={now} />
          <p className="px-6 pb-6 text-center text-xs text-zinc-500">The Shell frames nothing while the whole suite is shut.</p>
        </div>
      ) : (
        <div className="flex min-h-[460px]">
          <nav className="w-44 flex-none border-r border-zinc-200 p-2 text-sm dark:border-zinc-800">
            {apps
              .filter((a) => a.slug !== "inbox" && a.slug !== "settings")
              .map((a) => {
                const shut = !!stage.sw.apps?.[a.slug];
                const planned = !!stage.sw.planned?.apps?.[a.slug];
                return (
                  <button
                    key={a.slug}
                    onClick={() => pick(a.slug)}
                    className={cx(
                      "flex w-full items-center gap-2 rounded px-2 py-1.5 text-left",
                      a.slug === target ? "bg-fuchsia-100 font-medium dark:bg-fuchsia-950" : "hover:bg-zinc-100 dark:hover:bg-zinc-800",
                      a.slug === "holidays" && "mt-2",
                    )}
                  >
                    <span className="truncate">{a.label}</span>
                    {shut ? <WrenchScrewdriverIcon className="size-3.5 flex-none text-red-500" aria-label="Under maintenance" /> : planned && <ClockIcon className="size-3.5 flex-none text-amber-500" aria-label="Maintenance planned" />}
                  </button>
                );
              })}
            <p className="mt-3 border-t border-zinc-200 px-2 pt-2 text-xs text-zinc-500 dark:border-zinc-800">From the header</p>
            {(["inbox", "settings"] as const).map((slug) => (
              <button key={slug} onClick={() => pick(slug)} className={cx("flex w-full items-center gap-2 rounded px-2 py-1.5 text-left", slug === target ? "bg-fuchsia-100 font-medium dark:bg-fuchsia-950" : "hover:bg-zinc-100 dark:hover:bg-zinc-800")}>
                {label(slug)}
                {stage.sw.apps?.[slug] && <WrenchScrewdriverIcon className="size-3.5 text-red-500" />}
              </button>
            ))}
          </nav>
          <div className="min-w-0 flex-1">
            {suitePlanned && <BannerPreview target="suite" entry={suitePlanned} now={now} />}
            {appPlanned && !appShut && <BannerPreview target={viewing} entry={appPlanned} now={now} />}
            {appShut ? (
              <MaintenancePagePreview target={viewing} entry={appShut} now={now} />
            ) : (
              <div className="grid gap-3 p-6">
                <p className="text-lg font-semibold">{label(viewing)}</p>
                {[80, 64, 72, 50].map((w) => (
                  <div key={w} className="h-3 rounded bg-zinc-100 dark:bg-zinc-800" style={{ width: `${w}%` }} />
                ))}
                <p className="text-xs text-zinc-400">{label(viewing)}’s own pages, open as usual.</p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
