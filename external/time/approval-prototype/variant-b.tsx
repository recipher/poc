// PROTOTYPE (#1553) B: in words. The workflow reads as sentences, and approvers work down one queue.
import { XMarkIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { Checkbox } from "@poc/ui/components/checkbox";
import { Input } from "@poc/ui/components/input";
import { Popover, PopoverContent, PopoverTrigger } from "@poc/ui/components/popover";
import { cn } from "@poc/ui/lib/utils";
import * as React from "react";
import {
  accountName, accountsOf, applies, conditionText, currentOf, eligible, kindNames, kinds, list, manages, mayChange, nameOf, type Placed,
  type Request, short, type Step, stepsOf, stepWhoOne, types, waitsForMe, warningsOf, workerOf, workers,
} from "./model";
import { Actions, AsToday, Decide, Dialogs, Dot, Header, History, move, newStep, recordedText, StateBadge, summary, useDraft, useShown, viewOf, Warn } from "./shared";
import { useStore } from "./store";

const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);
/** Where a request is, in a sentence or two. */
export function Sentence({ placed: all, request }: { placed: Placed[]; request?: Request | undefined }) {
  const placed = useShown(all);
  const passed = placed.filter((p) => p.state === "passed");
  const at = placed.find((p) => p.state === "current");
  const later = placed.filter((p) => p.state === "later");
  const skipped = placed.filter((p) => p.state === "skipped");
  const nobody = request && at && !at.step.kinds.includes("hrteam") && !eligible(request, at.step).length;
  return (
    <div className="flex flex-col gap-1 text-sm">
      {passed.length > 0 && (
        <p>{passed.map(({ pass, step }) => `${nameOf(pass!.by)} ${pass!.override ? `overrode the step for ${stepWhoOne(step)}` : pass!.recorded ? "approves it by recording it" : "approved it"}${pass!.recorded ? "" : ` on ${short(pass!.on)}`}`).join(". ")}.</p>
      )}
      {at && (
        <p><strong className="font-semibold">Waiting for {nobody ? "an Administrator" : stepWhoOne(at.step)}</strong>{nobody && `, as nobody else can decide for ${stepWhoOne(at.step)}`}{later.length > 0 && `, then ${later.map((l) => stepWhoOne(l.step)).join(", then ")}`}.</p>
      )}
      {!at && later.length > 0 && <p>{passed.length ? "Then it needs approval from" : "It needs approval from"} <strong className="font-semibold">{later.map((l) => stepWhoOne(l.step)).join(", then ")}</strong>.</p>}
      {skipped.length > 0 && <p className="text-muted-foreground">{skipped.map(({ step }) => `${cap(stepWhoOne(step))} isn’t needed: only for ${conditionText(step)}`).join(". ")}.</p>}
    </div>
  );
}

const Word = ({ children, label, edit }: { children: React.ReactNode; label: string; edit?: React.ReactNode }) =>
  edit ? (
    <Popover>
      <PopoverTrigger asChild>
        <button aria-label={label} className="rounded border-b-2 border-dotted border-primary bg-muted px-1.5 py-0.5 font-medium hover:bg-accent">{children}</button>
      </PopoverTrigger>
      <PopoverContent className="w-72 text-sm">{edit}</PopoverContent>
    </Popover>
  ) : <strong className="font-semibold">{children}</strong>;
const ordinals = ["First", "Then", "Then", "Then", "Then"];

function StepSentence({ step, i, onChange, tools }: { step: Step; i: number; onChange?: ((s: Step) => void) | undefined; tools?: React.ReactNode }) {
  const checks = <T extends string>(all: T[], on: T[], name: (t: T) => string, set: (next: T[]) => void) => (
    <div className="flex flex-col gap-2">
      {all.map((k) => (
        <label key={k} className="flex items-center gap-2">
          <Checkbox checked={on.includes(k)} onCheckedChange={(c) => set(all.filter((x) => (x === k ? c : on.includes(x))))} />{name(k)}
        </label>
      ))}
    </div>
  );
  return (
    <div className="flex items-start gap-2 text-lg leading-9">
      <p className="flex-1">
        {ordinals[i]},{" "}
        <Word label="Who approves" edit={onChange && <><p className="mb-2 text-xs text-muted-foreground">Any one of these</p>{checks(kinds, step.kinds, (k) => kindNames[k].many, (next) => onChange({ ...step, kinds: next }))}</>}>
          {step.kinds.length ? stepWhoOne(step) : "choose who"}
        </Word>{" "}
        approves{" "}
        <Word label="Which Types" edit={onChange && <><p className="mb-2 text-xs text-muted-foreground">None ticked means any leave</p>{checks(types, step.types ?? [], (t) => t, (next) => onChange({ ...step, types: next.length ? next : undefined }))}</>}>
          {step.types?.length ? list(step.types) : "any leave"}
        </Word>{" "}
        <Word label="What length" edit={onChange && <label className="flex items-center gap-2">At least <Input type="number" min={0} className="h-7 w-16" value={step.minDays ?? 0} onChange={(e) => onChange({ ...step, minDays: Number(e.target.value) || undefined })} /> days (0 for any)</label>}>
          {step.minDays ? `of ${step.minDays} days or more` : "of any length"}
        </Word>.
      </p>
      {tools}
    </div>
  );
}

function Workflow({ account }: { account: string }) {
  const { me } = useStore();
  const d = useDraft(account);
  const warn = warningsOf(d.steps, account);
  const may = mayChange(me, account);
  const edit = (steps: Step[]) => d.set(steps);
  const lengths = [...new Set([1, ...d.steps.flatMap((s) => (s.minDays ? [s.minDays] : []))])].sort((a, b) => a - b);
  const names = [...new Set(d.steps.flatMap((s) => s.types ?? []))];
  const rows = [...names, "Any other leave"].flatMap((t) => lengths.map((n) => ({ t: names.length ? t : "Any leave", n, who: d.steps.filter((s) => applies(s, t, n)) })));
  const bands = rows.filter((r, i) => { const p = rows[i - 1]; return !p || p.t !== r.t || p.who.length !== r.who.length; });
  return (
    <article className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <div>
        <h2 className="text-xl font-semibold">How leave is approved at {accountName(account)}</h2>
        <p className="text-sm text-muted-foreground">{d.saved.own ? "The Account’s own rules." : "The default. Change any of it to make it the Account’s own."}{may && " Click any underlined words to change them."}</p>
      </div>
      <div className="flex flex-col gap-2">
        {d.steps.map((s, i) => (
          <div key={s.id}>
            <StepSentence step={s} i={i} onChange={may ? (next) => edit(d.steps.map((x) => (x.id === s.id ? next : x))) : undefined}
              tools={may && d.steps.length > 1 && (
                <span className="flex pt-1">
                  {i > 0 && <Button size="sm" variant="ghost" onClick={() => edit(move(d.steps, i, -1))}>Earlier</Button>}
                  <Button size="icon-sm" variant="ghost" aria-label="Remove" onClick={() => edit(d.steps.filter((x) => x.id !== s.id))}><XMarkIcon /></Button>
                </span>
              )} />
            {warn.perStep[i] && (warn.perStep[i].level === "note" ? <p className="text-sm text-muted-foreground">{warn.perStep[i].text}</p> : <Warn>{warn.perStep[i].text}</Warn>)}
          </div>
        ))}
        {may && d.steps.length < 5 && <button className="w-fit text-lg text-muted-foreground hover:text-foreground" onClick={() => edit([...d.steps, newStep()])}>+ Then…</button>}
      </div>
      {warn.overall && <Warn>{warn.overall}</Warn>}
      <section className="rounded-lg border p-4 text-sm">
        <h3 className="mb-2 font-medium">What that means</h3>
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1">
          {bands.map((b) => (
            <React.Fragment key={b.t + b.n}>
              <dt>{b.t}{bands.length > 1 && (b.n === 1 ? "" : `, ${b.n} days or more`)}</dt>
              <dd className="text-muted-foreground">{b.who.length ? `${b.who.length} ${b.who.length === 1 ? "approval" : "approvals"}: ${b.who.map(stepWhoOne).join(", then ")}` : "Nobody approves it"}</dd>
            </React.Fragment>
          ))}
        </dl>
      </section>
      {warn.error && <p role="alert" className="text-sm font-medium text-destructive">{warn.error}</p>}
      {d.dirty && (
        <div className="sticky bottom-16 flex items-center gap-3 rounded-lg border bg-background p-3 text-sm shadow-lg">
          <span className="flex-1">For requests made from now on. Those already made keep their steps.</span>
          <Button variant="ghost" onClick={d.stop}>Undo</Button>
          <Button disabled={warn.blocked} onClick={d.save}>Save</Button>
        </div>
      )}
      {may && d.saved.own && !d.dirty && <Button variant="outline" className="w-fit" onClick={d.reset}>Go back to the default</Button>}
      <section><h3 className="mb-2 text-sm font-medium">History</h3><History lines={d.saved.history} /></section>
    </article>
  );
}

export function Queue() {
  const { me, go, params, requests, decide } = useStore();
  const [ticked, setTicked] = React.useState<string[]>([]);
  const seen = requests.filter((r) => manages(me, workerOf(r.worker)) && r.state === "requested");
  const mine = seen.filter((r) => waitsForMe(me, r));
  const stuck = me.admin ? seen.filter((r) => { const s = currentOf(r)!.step; return !s.kinds.includes("hrteam") && !eligible(r, s).length; }) : [];
  const others = seen.filter((r) => !mine.includes(r) && !stuck.includes(r));
  const open = requests.find((r) => r.id === params.get("id")) ?? mine[0] ?? stuck[0] ?? others[0];
  const row = (r: Request, tick: boolean) => (
    <li key={r.id} className={cn("flex items-center gap-3 rounded-md px-3 py-2 hover:bg-muted", r === open && "bg-muted")}>
      {tick && <Checkbox aria-label={`Choose ${nameOf(r.worker)}`} checked={ticked.includes(r.id)} onCheckedChange={(on) => setTicked(on ? [...ticked, r.id] : ticked.filter((x) => x !== r.id))} />}
      <button className="flex min-w-0 flex-1 flex-col text-left text-sm" onClick={() => go({ id: r.id })}>
        <span className="font-medium">{nameOf(r.worker)}</span>
        <span className="truncate">{r.type}, {summary(r)}</span>
        {!tick && <span className="truncate text-xs text-muted-foreground">Waiting for {stepWhoOne(currentOf(r)!.step)}</span>}
      </button>
    </li>
  );
  const group = (title: string, all: Request[], tick = false) => all.length > 0 && (
    <section><h3 className="mb-1 px-3 text-xs font-medium text-muted-foreground">{title} ({all.length})</h3><ul>{all.map((r) => row(r, tick))}</ul></section>
  );
  const chosen = ticked.filter((id) => mine.some((r) => r.id === id));
  return (
    <>
      <section className="flex flex-col gap-4 md:w-list-column md:shrink-0 md:border-r md:py-6 md:pr-6">
        <div className="flex gap-2 text-sm"><span className="rounded-md bg-muted px-2 py-1 font-medium">Requests</span><span className="px-2 py-1 text-muted-foreground">Workers (as today)</span></div>
        {group("Waiting for you", mine, true)}
        {mine.length === 0 && <p className="px-3 text-sm text-muted-foreground">Nothing waits for you.</p>}
        {chosen.length > 1 && <Button size="sm" className="mx-3 w-fit" onClick={() => { chosen.forEach((id) => decide(id, "approve")); setTicked([]); }}>Approve {chosen.length}</Button>}
        {group("Nobody else can decide", stuck)}
        {group("Waiting for others", others)}
      </section>
      <section className="min-w-0 flex-1 md:py-6">
        {open && <Detail key={open.id} request={open} />}
      </section>
    </>
  );
}
function Detail({ request: r }: { request: Request }) {
  const { me, go } = useStore();
  const w = workerOf(r.worker);
  return (
    <article className="flex max-w-2xl flex-col gap-5 text-sm">
      <div>
        <p className="text-muted-foreground">{w.name} · {w.role} · {accountName(w.account)}</p>
        <h2 className="flex items-center gap-2 text-lg font-semibold"><Dot />{r.type}, {summary(r)} <StateBadge state={r.state} /></h2>
        {r.recordedBy && <p>{recordedText(r, me.id)}</p>}
      </div>
      <Sentence placed={stepsOf(r)} request={r} />
      <Decide request={r} />
      <AsToday>What approving agrees to, and who else is off</AsToday>
      <div className="flex gap-2"><Actions request={r} />{w.id !== me.id && <Button size="sm" variant="ghost" onClick={() => go({ dialog: "leave", worker: w.id })}>Record time off</Button>}</div>
      <section><h3 className="mb-2 font-medium">History</h3><History lines={r.history} /></section>
    </article>
  );
}

function Mine() {
  const { me, go, requests } = useStore();
  const mine = requests.filter((r) => r.worker === me.id);
  return (
    <section className="flex w-full max-w-3xl flex-col gap-6 md:py-6">
      <div className="flex justify-end"><Button onClick={() => go({ dialog: "leave", worker: me.id })}>Ask for time off</Button></div>
      <AsToday>Balance cards and calendar</AsToday>
      <ul className="divide-y text-sm">
        {mine.map((r) => (
          <li key={r.id} className="py-3">
            <details>
              <summary className="cursor-pointer list-none">
                <span className="flex items-center gap-2 font-medium"><Dot />{r.type}, {summary(r)} <StateBadge state={r.state} /></span>
                {r.state === "requested" && <span className="pl-4.5 text-muted-foreground">{cap(stepWhoOne(currentOf(r)!.step))} decides next</span>}
              </summary>
              <div className="flex flex-col gap-4 py-3 pl-4.5">
                {r.recordedBy && <p>{recordedText(r, me.id)}</p>}
                <Sentence placed={stepsOf(r)} request={r} />
                <Actions request={r} />
                <History lines={r.history} />
              </div>
            </details>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function VariantB() {
  const { params, me, go } = useStore();
  const view = viewOf(params.get("view"), me);
  const all = accountsOf(me);
  const account = all.find((a) => a.id === params.get("account"))?.id ?? all[0]?.id;
  return (
    <div className="flex min-h-svh flex-col">
      <Header />
      <main className="flex flex-1 flex-col gap-6 p-6 pb-24 md:flex-row md:py-0">
        {view === "mine" ? <Mine /> : view === "team" ? <Queue /> : (
          <section className="flex w-full flex-col gap-6 md:py-6">
            {all.length > 1 && (
              <label className="mx-auto flex w-full max-w-3xl items-center gap-2 text-sm">Account
                <select className="h-9 rounded-md border bg-transparent px-2" value={account} onChange={(e) => go({ account: e.target.value })}>
                  {all.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              </label>
            )}
            {account && workers && <Workflow key={account} account={account} />}
          </section>
        )}
      </main>
      <Dialogs Steps={Sentence} />
    </div>
  );
}
