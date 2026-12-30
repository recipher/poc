// PROTOTYPE (#1553) A: today's screens, with a vertical list of steps wherever a request shows.
import { ArrowDownIcon, ArrowUpIcon, CheckIcon, MinusIcon, TrashIcon, XMarkIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { Checkbox } from "@poc/ui/components/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@poc/ui/components/dialog";
import { Input } from "@poc/ui/components/input";
import { cn } from "@poc/ui/lib/utils";
import {
  accountName, accountsOf, conditionText, currentOf, eligible, kindNames, kinds, manages, mayChange,
  nameOf, type Placed, type Request, short, type Step, stepWho, stepWhoOne, types, stepsOf, waitsForMe, warningsOf, workers,
} from "./model";
import {
  Actions, AsToday, Decide, Dialogs, Dot, Header, History, move, newStep, recordedText, StateBadge, summary, useDraft, useShown, viewOf, Warn,
} from "./shared";
import { useStore } from "./store";

export function StepList({ placed: all, request }: { placed: Placed[]; request?: Request | undefined }) {
  const placed = useShown(all);
  return (
    <ol className="flex flex-col text-sm">
      {placed.map(({ step, n, pass, state }, i) => {
        const nobody = request && state === "current" && !step.kinds.includes("hrteam") && !eligible(request, step).length;
        return (
          <li key={step.id} className="flex gap-3">
            <span className="flex flex-col items-center">
              <span
                className={cn(
                  "flex size-5 shrink-0 items-center justify-center rounded-full border text-xs",
                  state === "passed" && "border-transparent bg-green-600 text-white",
                  state === "current" && "border-2 border-amber-500 font-medium",
                  state === "declined" && "border-transparent bg-red-600 text-white",
                  state === "skipped" && "border-dashed text-muted-foreground",
                )}
              >
                {state === "passed" ? <CheckIcon className="size-3.5" /> : state === "skipped" ? <MinusIcon className="size-3.5" /> : state === "declined" ? <XMarkIcon className="size-3.5" /> : n}
              </span>
              {i < placed.length - 1 && <span className="min-h-3 w-px flex-1 bg-border" />}
            </span>
            <span className={cn("flex flex-col pb-3", state === "skipped" && "text-muted-foreground")}>
              <span className={cn(state === "current" && "font-medium")}>{stepWho(step)}</span>
              <span className="text-xs text-muted-foreground">
                {pass
                  ? pass.recorded ? `Approved by ${nameOf(pass.by)} recording it` : `${pass.override ? "Overridden" : "Approved"} by ${nameOf(pass.by)}, ${short(pass.on)}`
                  : state === "skipped" ? `Not needed: only for ${conditionText(step)}`
                  : state === "declined" ? "Declined"
                  : nobody ? "Nobody can decide this step, so an Administrator will"
                  : state === "current" ? "Waiting" : placed.some((p) => p.state === "current") ? "Next" : conditionText(step) && `For ${conditionText(step)}`}
              </span>
              {pass?.override && <span className="text-xs text-muted-foreground">“{pass.override}”</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function StepCard({ step, n, count, warning, onChange, onMove, onRemove }: {
  step: Step; n: number; count: number; warning?: { level: string; text: string } | undefined;
  onChange?: (s: Step) => void; onMove?: (by: number) => void; onRemove?: () => void;
}) {
  return (
    <li className="flex flex-col gap-3 rounded-lg border p-4 text-sm">
      <div className="flex items-center justify-between">
        <h3 className="font-medium">Step {n}</h3>
        {onChange && (
          <span className="flex">
            <Button size="icon-sm" variant="ghost" aria-label="Move up" disabled={n === 1} onClick={() => onMove!(-1)}><ArrowUpIcon /></Button>
            <Button size="icon-sm" variant="ghost" aria-label="Move down" disabled={n === count} onClick={() => onMove!(1)}><ArrowDownIcon /></Button>
            <Button size="icon-sm" variant="ghost" aria-label="Remove step" disabled={count === 1} onClick={onRemove}><TrashIcon /></Button>
          </span>
        )}
      </div>
      {onChange ? (
        <>
          <fieldset className="grid grid-cols-2 gap-2">
            <legend className="mb-2 text-xs text-muted-foreground">Any one of these approves</legend>
            {kinds.map((k) => (
              <label key={k} className="flex items-center gap-2">
                <Checkbox checked={step.kinds.includes(k)} onCheckedChange={(on) => onChange({ ...step, kinds: kinds.filter((x) => (x === k ? on : step.kinds.includes(x))) })} />
                {kindNames[k].many}
              </label>
            ))}
          </fieldset>
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-xs text-muted-foreground">Only needed when</legend>
            <label className="flex items-center gap-2">
              <Checkbox checked={!!step.minDays} onCheckedChange={(on) => onChange({ ...step, minDays: on ? 10 : undefined })} />
              It’s at least
              <Input type="number" min={1} className="h-7 w-16" disabled={!step.minDays} value={step.minDays ?? ""} onChange={(e) => onChange({ ...step, minDays: Number(e.target.value) || 1 })} />
              days
            </label>
            <label className="flex items-center gap-2">
              <Checkbox checked={!!step.types} onCheckedChange={(on) => onChange({ ...step, types: on ? [types[0]!] : undefined })} />
              It’s one of these Types
            </label>
            {step.types && (
              <span className="flex flex-wrap gap-x-4 gap-y-2 pl-6">
                {types.map((t) => (
                  <label key={t} className="flex items-center gap-2">
                    <Checkbox checked={step.types!.includes(t)} onCheckedChange={(on) => { const next = types.filter((x) => (x === t ? on : step.types!.includes(x))); onChange({ ...step, types: next.length ? next : undefined }); }} />
                    {t}
                  </label>
                ))}
              </span>
            )}
          </fieldset>
        </>
      ) : (
        <div>
          <p>{stepWho(step)}</p>
          <p className="text-muted-foreground">{conditionText(step) ? `Only for ${conditionText(step)}` : "Every request"}</p>
        </div>
      )}
      {warning && (warning.level === "note" ? <p className="text-muted-foreground">{warning.text}</p> : <Warn>{warning.text}</Warn>)}
    </li>
  );
}

function Workflow({ account }: { account: string }) {
  const { me } = useStore();
  const d = useDraft(account);
  const warn = warningsOf(d.steps, account);
  return (
    <div className="flex max-w-4xl flex-col gap-6 lg:flex-row">
      <div className="flex min-w-0 flex-1 flex-col gap-4">
        <div>
          <h2 className="text-lg font-semibold">Who approves leave</h2>
          <p className="text-sm text-muted-foreground">
            {accountName(account)} {d.saved.own ? "has its own steps." : "follows the default: one approval, from any of these."} Each request passes them in order.
          </p>
        </div>
        {warn.overall && <Warn>{warn.overall}</Warn>}
        <ol className="flex flex-col gap-3">
          {d.steps.map((s, i) => (
            <StepCard
              key={s.id} step={s} n={i + 1} count={d.steps.length} warning={warn.perStep[i]}
              {...(d.editing && {
                onChange: (next: Step) => d.set(d.steps.map((x) => (x.id === s.id ? next : x))),
                onMove: (by: number) => d.set(move(d.steps, i, by)),
                onRemove: () => d.set(d.steps.filter((x) => x.id !== s.id)),
              })}
            />
          ))}
        </ol>
        {d.editing ? (
          <>
            {d.steps.length < 5 && <Button variant="outline" className="w-fit" onClick={() => d.set([...d.steps, newStep()])}>Add a step</Button>}
            {warn.error && <p role="alert" className="text-sm font-medium text-destructive">{warn.error}</p>}
            <p className="text-sm text-muted-foreground">Requests already made keep the steps they started with.</p>
            <div className="flex gap-2">
              <Button disabled={!d.dirty || warn.blocked} onClick={d.save}>Save</Button>
              <Button variant="ghost" onClick={d.stop}>Cancel</Button>
            </div>
          </>
        ) : mayChange(me, account) ? (
          <div className="flex gap-2">
            <Button onClick={d.start}>{d.saved.own ? "Change the steps" : "Set up your own steps"}</Button>
            {d.saved.own && <Button variant="outline" onClick={d.reset}>Go back to the default</Button>}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">The Account Owner, HR managers and Administrators can change these.</p>
        )}
      </div>
      <aside className="w-full lg:w-64">
        <h3 className="mb-2 text-sm font-medium">History</h3>
        <History lines={d.saved.history} />
      </aside>
    </div>
  );
}

function RequestCard({ request }: { request: Request }) {
  const { me } = useStore();
  return (
    <article className="flex flex-col gap-3 rounded-lg border p-4 text-sm">
      <div>
        <p className="flex items-center gap-2 text-base font-medium"><Dot />{request.type}</p>
        <p>{summary(request)}</p>
        {request.recordedBy && <p className="text-muted-foreground">{recordedText(request, me.id)}</p>}
      </div>
      <StepListOf request={request} />
      <Decide request={request} />
      <Actions request={request} />
      <details className="text-sm"><summary className="cursor-pointer text-muted-foreground">History</summary><div className="pt-2"><History lines={request.history} /></div></details>
    </article>
  );
}
const StepListOf = ({ request }: { request: Request }) => <StepList placed={stepsOf(request)} request={request} />;

function Team() {
  const { me, go, params, requests } = useStore();
  const shown = workers.filter((w) => manages(me, w));
  const w = shown.find((x) => x.id === params.get("worker"));
  const count = (id: string) => requests.filter((r) => r.worker === id && waitsForMe(me, r)).length;
  const theirs = requests.filter((r) => r.worker === w?.id);
  const open = theirs.filter((r) => r.state === "requested");
  return (
    <>
      <section className="flex flex-col gap-3 md:w-list-column md:shrink-0 md:border-r md:py-6 md:pr-6">
        <p className="text-sm">Only with something to decide ({shown.filter((x) => count(x.id)).length})</p>
        <ul className="flex flex-col gap-1">
          {shown.map((x) => (
            <li key={x.id}>
              <button onClick={() => go({ worker: x.id })} className={cn("flex w-full items-center gap-3 rounded-md px-3 py-2 text-left hover:bg-muted", x === w && "bg-muted")}>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate font-medium">{x.name}</span>
                  <span className="truncate text-sm text-muted-foreground">{x.role} · {accountName(x.account)}</span>
                </span>
                {count(x.id) > 0 && <span className="rounded-full bg-amber-500 px-1.5 text-xs text-white">{count(x.id)} to decide</span>}
              </button>
            </li>
          ))}
        </ul>
      </section>
      <section className="flex min-w-0 flex-1 flex-col gap-6 md:py-6">
        {w ? (
          <>
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">{w.name}</h2>
              {w.id !== me.id && <Button onClick={() => go({ dialog: "leave", worker: w.id })}>Record time off</Button>}
            </div>
            <AsToday>Balance cards</AsToday>
            {open.length > 0 && (
              <section className="flex flex-col gap-3">
                <h3 className="text-sm font-medium">Requests</h3>
                <div className="grid gap-3 xl:grid-cols-2">{open.map((r) => <RequestCard key={r.id} request={r} />)}</div>
              </section>
            )}
            <AsToday>Calendar</AsToday>
            <Rest requests={theirs.filter((r) => r.state !== "requested")} />
          </>
        ) : <AsToday>Who’s off, for everyone</AsToday>}
      </section>
    </>
  );
}

function Rest({ requests }: { requests: Request[] }) {
  const { go } = useStore();
  if (!requests.length) return null;
  return (
    <section className="flex flex-col gap-2 text-sm">
      <h3 className="font-medium">Decided</h3>
      {requests.map((r) => (
        <button key={r.id} className="flex w-fit items-center gap-2 hover:underline" onClick={() => go({ id: r.id })}>
          {r.type}, {summary(r)} <StateBadge state={r.state} />
        </button>
      ))}
    </section>
  );
}

export function Mine() {
  const { me, go, requests } = useStore();
  const mine = requests.filter((r) => r.worker === me.id);
  return (
    <section className="flex w-full max-w-3xl flex-col gap-6 md:py-6">
      <div className="flex justify-end"><Button onClick={() => go({ dialog: "leave", worker: me.id })}>Ask for time off</Button></div>
      <AsToday>Balance cards</AsToday>
      <section className="flex flex-col gap-2 text-sm">
        <h2 className="font-medium">Requested</h2>
        {mine.filter((r) => r.state === "requested").map((r) => {
          const at = currentOf(r)!;
          return (
            <button key={r.id} onClick={() => go({ id: r.id })} className="flex items-center gap-3 rounded-md border px-3 py-2 text-left hover:bg-muted">
              <Dot />
              <span className="flex flex-1 flex-col">
                <span className="font-medium">{r.type}, {summary(r)}</span>
                <span className="text-muted-foreground">Waiting for {stepWhoOne(at.step)}</span>
              </span>
              <StateBadge state={r.state} />
            </button>
          );
        })}
      </section>
      <AsToday>Calendar</AsToday>
      <Rest requests={mine.filter((r) => r.state !== "requested")} />
    </section>
  );
}

export function Opened() {
  const { params, go, requests, me } = useStore();
  const r = requests.find((x) => x.id === params.get("id"));
  return (
    <Dialog open={!!r} onOpenChange={(o) => !o && go({ id: undefined })}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader><DialogTitle>Time off</DialogTitle><DialogDescription>What it is and what happened to it.</DialogDescription></DialogHeader>
        {r && (
          <div className="flex flex-col gap-4 text-sm">
            <div>
              <p className="flex items-center gap-2 text-base font-medium"><Dot />{r.type} <StateBadge state={r.state} /></p>
              <p>{summary(r)}</p>
              {r.recordedBy && <p className="text-muted-foreground">{recordedText(r, me.id)}</p>}
            </div>
            <StepListOf request={r} />
            <Actions request={r} />
            <section><h3 className="mb-2 font-medium">History</h3><History lines={r.history} /></section>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function Approvals() {
  const { me, params, go } = useStore();
  const all = accountsOf(me);
  const account = all.find((a) => a.id === params.get("account"))?.id ?? (all.length === 1 ? all[0]!.id : undefined);
  const { workflows } = useStore();
  return (
    <>
      {all.length > 1 && (
        <ul className="flex flex-col gap-1 md:w-list-column md:shrink-0 md:border-r md:py-6 md:pr-6">
          {all.map((a) => (
            <li key={a.id}>
              <button onClick={() => go({ account: a.id })} className={cn("flex w-full flex-col rounded-md px-3 py-2 text-left hover:bg-muted", a.id === account && "bg-muted")}>
                <span className="font-medium">{a.name}</span>
                <span className="text-sm text-muted-foreground">{workflows[a.id]!.own ? `Its own, ${workflows[a.id]!.steps.length} steps` : "Default"}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <section className="min-w-0 flex-1 md:py-6">
        {account ? <Workflow key={account} account={account} /> : <p className="text-sm text-muted-foreground">Choose an account.</p>}
      </section>
    </>
  );
}

export function VariantA() {
  const { params, me } = useStore();
  const view = viewOf(params.get("view"), me);
  return (
    <div className="flex min-h-svh flex-col">
      <Header />
      <main className="flex flex-1 flex-col gap-6 p-6 pb-24 md:flex-row md:py-0">
        {view === "mine" ? <Mine /> : view === "team" ? <Team /> : <Approvals />}
      </main>
      <Opened />
      <Dialogs Steps={StepList} />
    </div>
  );
}
