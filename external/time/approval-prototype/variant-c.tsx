// PROTOTYPE (#1553) C: a grid of steps, and one horizontal track per request, in a table across the page.
import { ArrowUpIcon, CheckIcon, ChevronRightIcon, XMarkIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { Checkbox } from "@poc/ui/components/checkbox";
import { Input } from "@poc/ui/components/input";
import { cn } from "@poc/ui/lib/utils";
import * as React from "react";
import {
  accountName, accountsOf, conditionText, eligible, kindNames, kinds, manages, mayChange, nameOf, type Placed, previewOf, type Request,
  short, type Step, stepsOf, stepWho, types, waitsForMe, warningsOf, workerOf, workers,
} from "./model";
import { Actions, AsToday, Decide, Dialogs, Header, History, move, newStep, recordedText, StateBadge, summary, useDraft, viewOf, Warn } from "./shared";
import { useStore } from "./store";

export function Track({ placed, request }: { placed: Placed[]; request?: Request | undefined }) {
  return (
    <ol className="flex flex-wrap items-stretch gap-1 text-xs">
      {placed.map(({ step, pass, state }, i) => {
        const nobody = request && state === "current" && !step.kinds.includes("hrteam") && !eligible(request, step).length;
        return (
          <li key={step.id} className="flex items-center gap-1">
            {i > 0 && <ChevronRightIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />}
            <span className={cn(
              "flex max-w-52 flex-col rounded-md border px-2 py-1",
              state === "passed" && "border-green-600/40 bg-green-50 dark:bg-green-950/40",
              state === "current" && "border-amber-500 bg-amber-50 dark:bg-amber-950/40",
              state === "declined" && "border-red-500 bg-red-50 dark:bg-red-950/40",
              state === "skipped" && "border-dashed text-muted-foreground",
            )}>
              <span className="flex items-center gap-1 font-medium">
                {state === "passed" && <CheckIcon className="size-3.5 text-green-700" />}
                <span className={cn(state === "skipped" && "line-through")}>{stepWho(step)}</span>
              </span>
              <span className="text-muted-foreground">
                {pass ? `${nameOf(pass.by)}${pass.override ? ", override" : ""}, ${short(pass.on)}` : state === "skipped" ? `Only ${conditionText(step)}` : state === "declined" ? "Declined" : nobody ? "Needs an Administrator" : state === "current" ? "Waiting" : "To come"}
              </span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function Workflow({ account }: { account: string }) {
  const { me } = useStore();
  const d = useDraft(account);
  const warn = warningsOf(d.steps, account);
  const [type, setType] = React.useState(types[0]!);
  const [days, setDays] = React.useState(5);
  const placed = previewOf(d.steps, type, days);
  const set = (id: string, next: Partial<Step>) => d.set(d.steps.map((s) => (s.id === id ? { ...s, ...next } : s)));
  const cell = "border-b px-3 py-2 text-left align-middle";
  return (
    <div className="flex flex-col gap-5 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">{accountName(account)} <span className="text-sm font-normal text-muted-foreground">{d.saved.own ? "Its own steps" : "Default"}</span></h2>
        <div className="flex gap-2">
          {d.editing ? (
            <><Button variant="ghost" onClick={d.stop}>Cancel</Button><Button disabled={!d.dirty || warn.blocked} onClick={d.save}>Save</Button></>
          ) : mayChange(me, account) && (
            <>{d.saved.own && <Button variant="outline" onClick={d.reset}>Go back to the default</Button>}<Button onClick={d.start}>{d.saved.own ? "Edit" : "Set up its own"}</Button></>
          )}
        </div>
      </div>
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full">
          <thead className="bg-muted/50 text-xs text-muted-foreground">
            <tr><th className={cell}>Step</th>{kinds.map((k) => <th key={k} className={cn(cell, "text-center")}>{kindNames[k].many}</th>)}<th className={cell}>Types</th><th className={cell}>At least</th>{d.editing && <th className={cell} />}</tr>
          </thead>
          <tbody>
            {d.steps.map((s, i) => (
              <React.Fragment key={s.id}>
                <tr className={cn(placed[i]!.state === "skipped" && "opacity-40")}>
                  <th className={cell}>{i + 1}</th>
                  {kinds.map((k) => (
                    <td key={k} className={cn(cell, "text-center")}>
                      {d.editing ? <Checkbox className="mx-auto" aria-label={`Step ${i + 1}: ${kindNames[k].many}`} checked={s.kinds.includes(k)} onCheckedChange={(on) => set(s.id, { kinds: kinds.filter((x) => (x === k ? on : s.kinds.includes(x))) })} />
                        : s.kinds.includes(k) && <CheckIcon aria-label="Yes" className="mx-auto size-4" />}
                    </td>
                  ))}
                  <td className={cell}>
                    {d.editing ? (
                      <select className="h-8 rounded-md border bg-transparent px-1" aria-label="Types" value={s.types?.[0] ?? ""} onChange={(e) => set(s.id, { types: e.target.value ? [e.target.value] : undefined })}>
                        <option value="">Any</option>{types.map((t) => <option key={t}>{t}</option>)}
                      </select>
                    ) : s.types?.join(", ") ?? "Any"}
                  </td>
                  <td className={cell}>{d.editing ? <span className="flex items-center gap-1"><Input aria-label="At least days" type="number" min={0} className="h-8 w-16" value={s.minDays ?? 0} onChange={(e) => set(s.id, { minDays: Number(e.target.value) || undefined })} /> days</span> : s.minDays ? `${s.minDays} days` : "Any length"}</td>
                  {d.editing && (
                    <td className={cell}><span className="flex">
                      <Button size="icon-sm" variant="ghost" aria-label="Move up" disabled={!i} onClick={() => d.set(move(d.steps, i, -1))}><ArrowUpIcon /></Button>
                      <Button size="icon-sm" variant="ghost" aria-label="Remove" disabled={d.steps.length === 1} onClick={() => d.set(d.steps.filter((x) => x !== s))}><XMarkIcon /></Button>
                    </span></td>
                  )}
                </tr>
                {warn.perStep[i] && <tr><td colSpan={8} className="border-b px-3 pb-2">{warn.perStep[i].level === "note" ? <p className="text-muted-foreground">{warn.perStep[i].text}</p> : <Warn>{warn.perStep[i].text}</Warn>}</td></tr>}
              </React.Fragment>
            ))}
          </tbody>
        </table>
        {d.editing && d.steps.length < 5 && <Button variant="ghost" className="m-1" onClick={() => d.set([...d.steps, newStep()])}>Add a step</Button>}
      </div>
      {warn.error && <p role="alert" className="font-medium text-destructive">{warn.error}</p>}
      {warn.overall && <Warn>{warn.overall}</Warn>}
      <section className="flex flex-col gap-3 rounded-lg border bg-muted/30 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-medium">Try a request:</h3>
          <Input aria-label="Days" type="number" min={1} className="h-8 w-16" value={days} onChange={(e) => setDays(Number(e.target.value) || 1)} /> days of
          <select aria-label="Type to try" className="h-8 rounded-md border bg-transparent px-1" value={type} onChange={(e) => setType(e.target.value)}>{types.map((t) => <option key={t}>{t}</option>)}</select>
        </div>
        <Track placed={placed} />
      </section>
      <details><summary className="cursor-pointer font-medium">History</summary><div className="pt-2"><History lines={d.saved.history} /></div></details>
    </div>
  );
}

function Table() {
  const { me, go, params, requests, decide } = useStore();
  const [tab, setTab] = React.useState<"you" | "open" | "done">("you");
  const [ticked, setTicked] = React.useState<string[]>([]);
  const seen = requests.filter((r) => manages(me, workerOf(r.worker)));
  const sets = { you: seen.filter((r) => waitsForMe(me, r)), open: seen.filter((r) => r.state === "requested"), done: seen.filter((r) => r.state !== "requested") };
  const cell = "px-3 py-3 text-left align-top";
  const chosen = ticked.filter((id) => sets.you.some((r) => r.id === id));
  return (
    <section className="flex w-full flex-col gap-4 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        {([["you", "Waiting for you"], ["open", "All open"], ["done", "Decided"]] as const).map(([k, label]) => (
          <Button key={k} size="sm" variant={tab === k ? "secondary" : "ghost"} onClick={() => setTab(k)}>{label} ({sets[k].length})</Button>
        ))}
        {chosen.length > 1 && <Button size="sm" onClick={() => { chosen.forEach((id) => decide(id, "approve")); setTicked([]); }}>Approve {chosen.length}</Button>}
        <select aria-label="Record time off for" className="ml-auto h-8 rounded-md border bg-transparent px-2" value="" onChange={(e) => go({ dialog: "leave", worker: e.target.value })}>
          <option value="" disabled>Record time off for…</option>
          {workers.filter((w) => manages(me, w) && w.id !== me.id).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
        </select>
      </div>
      {sets[tab].length === 0 ? <p className="text-muted-foreground">{tab === "you" ? "Nothing waits for you." : "None."}</p> : (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full">
            <tbody className="divide-y">
              {sets[tab].map((r) => {
                const open = params.get("id") === r.id;
                return (
                  <React.Fragment key={r.id}>
                    <tr className="hover:bg-muted/40">
                      <td className={cn(cell, "w-8")}>{tab === "you" && <Checkbox aria-label={`Choose ${nameOf(r.worker)}`} checked={ticked.includes(r.id)} onCheckedChange={(on) => setTicked(on ? [...ticked, r.id] : ticked.filter((x) => x !== r.id))} />}</td>
                      <td className={cell}><span className="font-medium">{nameOf(r.worker)}</span><br /><span className="text-xs text-muted-foreground">{accountName(workerOf(r.worker).account)}</span></td>
                      <td className={cell}>{r.type}<br /><span className="text-xs text-muted-foreground">{summary(r)}</span>{r.recordedBy && <><br /><span className="text-xs text-muted-foreground">{recordedText(r, me.id)}</span></>}</td>
                      <td className={cell}><Track placed={stepsOf(r)} request={r} /></td>
                      <td className={cell}>{r.state === "requested" ? <Decide request={r} /> : <StateBadge state={r.state} />}</td>
                      <td className={cell}><Button size="sm" variant="ghost" onClick={() => go({ id: open ? undefined : r.id })}>{open ? "Less" : "More"}</Button></td>
                    </tr>
                    {open && <tr><td /><td colSpan={5} className="px-3 pb-4"><div className="flex flex-col gap-3"><AsToday>What approving agrees to, and who else is off</AsToday><Actions request={r} /><History lines={r.history} /></div></td></tr>}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <AsToday>Workers and who’s off</AsToday>
    </section>
  );
}

function Mine() {
  const { me, go, requests } = useStore();
  const mine = requests.filter((r) => r.worker === me.id);
  const card = (r: Request) => (
    <article key={r.id} className="flex flex-col gap-3 rounded-lg border p-4 text-sm">
      <div className="flex items-center justify-between gap-3">
        <p><strong className="font-semibold">{r.type}</strong>, {summary(r)}{r.recordedBy && <span className="text-muted-foreground"> · {recordedText(r, me.id)}</span>}</p>
        <StateBadge state={r.state} />
      </div>
      <Track placed={stepsOf(r)} request={r} />
      {r.state === "declined" && r.history[0]?.reason && <p className="border-l-2 pl-2 text-muted-foreground">“{r.history[0].reason}” {nameOf(r.history[0].by)}</p>}
      <div className="flex items-center justify-between"><Actions request={r} /><details><summary className="cursor-pointer text-muted-foreground">History</summary><History lines={r.history} /></details></div>
    </article>
  );
  return (
    <section className="flex w-full max-w-4xl flex-col gap-4">
      <div className="flex items-center justify-between"><h2 className="font-medium">Your requests</h2><Button onClick={() => go({ dialog: "leave", worker: me.id })}>Ask for time off</Button></div>
      {mine.map(card)}
      <AsToday>Balance cards and calendar</AsToday>
    </section>
  );
}

export function VariantC() {
  const { params, me, go } = useStore();
  const view = viewOf(params.get("view"), me);
  const all = accountsOf(me);
  const account = all.find((a) => a.id === params.get("account"))?.id ?? all[0]?.id;
  return (
    <div className="flex min-h-svh flex-col">
      <Header />
      <main className="flex flex-1 flex-col gap-6 p-6 pb-24">
        {view === "mine" ? <Mine /> : view === "team" ? <Table /> : (
          <>
            {all.length > 1 && <div className="flex gap-1">{all.map((a) => <Button key={a.id} size="sm" variant={a.id === account ? "secondary" : "ghost"} onClick={() => go({ account: a.id })}>{a.name}</Button>)}</div>}
            {account && <Workflow key={account} account={account} />}
          </>
        )}
      </main>
      <Dialogs Steps={Track} />
    </div>
  );
}
