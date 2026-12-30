// PROTOTYPE (#1553), throwaway. What the variants share: deciding, the forms, History.
import { AppHeader } from "@poc/chrome/components/app-header";
import { Badge } from "@poc/ui/components/badge";
import { Button } from "@poc/ui/components/button";
import { DatePicker } from "@poc/ui/components/date-picker";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@poc/ui/components/dialog";
import { Textarea } from "@poc/ui/components/textarea";
import { cn } from "@poc/ui/lib/utils";
import * as React from "react";
import {
  accountsOf, currentOf, daysIn, daysText, holds, lengthOf, manages, nameOf, type Placed, previewOf,
  type Request, short, span, stepsOf, stepWhoOne, today, types, waitsForMe, whyNot, workerOf, workers,
} from "./model";
import { useStore } from "./store";

export type StepsView = React.ComponentType<{ placed: Placed[]; request?: Request | undefined }>;
export const viewOf = (view: string | null, me: Parameters<typeof manages>[0]) => {
  const has = [
    ...(workers.some((w) => w.id === me.id) ? ["mine"] : []),
    ...(workers.some((w) => manages(me, w)) ? ["team"] : []),
    ...(accountsOf(me).length ? ["approvals"] : []),
  ];
  return has.includes(view ?? "") ? view! : has.includes("team") ? "team" : has[0]!;
};
const labels: Record<string, string> = { mine: "My time off", team: "Team", approvals: "Approvals" };

export function Header() {
  const { me, params } = useStore();
  const at = viewOf(params.get("view"), me);
  const all = ["mine", "team", "approvals"].filter((v) => viewOf(v, me) === v);
  const { go } = useStore();
  return (
    <AppHeader
      label="Time"
      sections={all.map((v) => ({ label: labels[v]!, href: `#${v}`, current: v === at }) as never)}
      renderLink={({ href, ...props }) => (
        <a
          href={href}
          {...props}
          onClick={(e) => {
            e.preventDefault();
            go({ view: href.slice(1), id: undefined, worker: undefined, account: undefined });
          }}
        />
      )}
    />
  );
}

const stateColours: Record<string, string> = {
  approved: "border-transparent bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-200",
  declined: "border-transparent bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200",
};
export const StateBadge = ({ state }: { state: Request["state"] }) => (
  <Badge variant="outline" className={stateColours[state]}>
    {state[0]!.toUpperCase() + state.slice(1)}
  </Badge>
);
export const Warn = ({ children, className }: { children: React.ReactNode; className?: string }) => (
  <p className={cn("text-sm font-medium text-amber-700 dark:text-amber-400", className)}>{children}</p>
);
export const Dot = () => <span aria-hidden className="size-2.5 shrink-0 rounded-full bg-sky-500" />;

export function History({ lines }: { lines: Request["history"] }) {
  if (!lines.length) return <p className="text-sm text-muted-foreground">No changes yet.</p>;
  return (
    <ol className="flex flex-col gap-2 text-sm">
      {lines.map((l, i) => (
        <li key={i}>
          <span>{l.text}</span>
          <span className="text-muted-foreground"> · {nameOf(l.by)}, {short(l.on)}</span>
          {l.reason && <p className="mt-0.5 border-l-2 pl-2 text-muted-foreground">“{l.reason}”</p>}
        </li>
      ))}
    </ol>
  );
}

/** Approve and Decline, an Administrator's override, or why neither. */
export function Decide({ request, onDone }: { request: Request; onDone?: () => void }) {
  const { me, decide } = useStore();
  const [mode, setMode] = React.useState<"decline" | "override">();
  const [reason, setReason] = React.useState("");
  const [tried, setTried] = React.useState(false);
  const [refused, setRefused] = React.useState<string>();
  const at = currentOf(request);
  const worker = nameOf(request.worker);
  const act = (how: "approve" | "decline", override = false) => {
    if (override && !reason.trim()) return setTried(true);
    const result = decide(request.id, how, { reason: reason.trim(), override });
    setMode(undefined);
    setReason("");
    setTried(false);
    setRefused(result.refused);
    if (!result.refused) onDone?.();
  };
  const notice = refused && (
    <p role="alert" className="rounded-md border border-amber-500/50 bg-amber-500/5 p-3 text-sm font-medium text-amber-700 dark:text-amber-400">
      {refused}
    </p>
  );
  if (!at) return notice || null;
  const mine = waitsForMe(me, request);
  const mayOverride = me.admin && me.id !== request.worker && !mine;
  const field = (label: string, hint: string) => (
    <>
      <label className="text-sm font-medium" htmlFor="why">{label}</label>
      <p className="text-xs text-muted-foreground">{hint}</p>
      <Textarea id="why" rows={2} autoFocus value={reason} onChange={(e) => setReason(e.target.value)} />
      {tried && !reason.trim() && <p role="alert" className="text-sm text-destructive">Give a reason.</p>}
    </>
  );
  const box = "flex flex-col gap-2 rounded-md border bg-muted/40 p-3";
  const never = <Button size="sm" variant="ghost" onClick={() => setMode(undefined)}>Never mind</Button>;
  return (
    <div className="flex flex-col gap-2 text-sm">
      {notice}
      {mode === "decline" ? (
        <div className={box}>
          {field(`Why, for ${worker} to read`, "Optional. It shows in the History. Declining ends the request.")}
          <div className="flex gap-2">
            <Button size="sm" variant="destructive" onClick={() => act("decline")}>Decline it</Button>
            {never}
          </div>
        </div>
      ) : mode === "override" ? (
        <div className={box}>
          <p className="font-medium">Override step {at.n}, for {stepWhoOne(at.step)}</p>
          {field("Reason", `${worker} will read it, as will everyone who sees the request.`)}
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => act("approve", true)}>Approve step {at.n}</Button>
            <Button size="sm" variant="destructive" onClick={() => act("decline", true)}>Decline the request</Button>
            {never}
          </div>
        </div>
      ) : mine ? (
        <div className="flex gap-2">
          <Button size="sm" onClick={() => act("approve")}>Approve</Button>
          <Button size="sm" variant="outline" onClick={() => setMode("decline")}>Decline</Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <p className="text-xs text-muted-foreground">{whyNot(me, request)}</p>
          {mayOverride && <Button size="sm" variant="outline" onClick={() => setMode("override")}>Override…</Button>}
        </div>
      )}
    </div>
  );
}

const Label = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="flex flex-col gap-1.5">
    <span className="text-sm font-medium">{label}</span>
    {children}
  </div>
);
function Dates({ first, last, set }: { first: string; last: string; set: (f: string, l: string) => void }) {
  return (
    <div className="grid grid-cols-2 gap-3">
      <Label label="First day">
        <DatePicker name="first" aria-label="First day" value={first} onValueChange={(v) => set(v, last < v ? v : last)} />
      </Label>
      <Label label="Last day">
        <DatePicker name="last" aria-label="Last day" value={last} min={first} onValueChange={(v) => set(first, v)} />
      </Label>
    </div>
  );
}
function Reason({ value, set, tried, label }: { value: string; set: (v: string) => void; tried: boolean; label: string }) {
  return (
    <Label label={label}>
      <p className="text-xs text-muted-foreground">The Worker will read it.</p>
      <Textarea aria-label={label} rows={2} value={value} onChange={(e) => set(e.target.value)} />
      {tried && !value.trim() && <p role="alert" className="text-sm text-destructive">Give a reason.</p>}
    </Label>
  );
}

/** Ask for Leave, or record it for a Worker, showing the steps before it's sent. */
function LeaveForm({ worker, Steps, onDone }: { worker: string; Steps: StepsView; onDone: (id?: string) => void }) {
  const { me, stepsFor, ask } = useStore();
  const w = workerOf(worker);
  const recording = me.id !== worker;
  const [type, setType] = React.useState(types[0]!);
  const [[first, last], setDates] = React.useState(["2027-03-01", "2027-03-05"]);
  const [reason, setReason] = React.useState("");
  const [tried, setTried] = React.useState(false);
  const n = daysIn(first!, last!);
  const steps = stepsFor(worker);
  const placed = previewOf(steps, type, n, recording ? me : undefined, w.account);
  const firstStep = placed.find((s) => s.state !== "skipped");
  const override = recording && me.admin && firstStep && !holds(me, w.account, firstStep.step);
  const left = placed.filter((s) => s.state === "later");
  return (
    <div className="flex flex-col gap-4 text-sm">
      <Label label="Type">
        <select aria-label="Type" className="h-9 rounded-md border bg-transparent px-2" value={type} onChange={(e) => setType(e.target.value)}>
          {types.map((t) => <option key={t}>{t}</option>)}
        </select>
      </Label>
      <Dates first={first!} last={last!} set={(f, l) => setDates([f, l])} />
      <p>Counts <strong>{daysText(n)}</strong>.</p>
      <section aria-label="Who approves it" className="flex flex-col gap-2 rounded-md border bg-muted/40 p-3">
        <h3 className="font-medium">Who approves it</h3>
        <Steps placed={placed} />
        {recording && !override && (
          <p className="text-muted-foreground">
            {firstStep?.state === "passed"
              ? left.length ? `Recording it approves step ${firstStep.n}. It then waits for ${stepWhoOne(left[0]!.step)}.` : "Recording it approves it."
              : `You can’t approve the first step, so it waits for ${stepWhoOne(firstStep!.step)}.`}
          </p>
        )}
        {override && <p className="text-muted-foreground">Recording it overrides step {firstStep.n}{left.length > 1 ? `. It then waits for ${stepWhoOne(left[1]!.step)}` : ""}.</p>}
      </section>
      {override && <Reason label={`Why you’re overriding step ${firstStep.n}`} value={reason} set={setReason} tried={tried} />}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={() => onDone()}>Cancel</Button>
        <Button onClick={() => (override && !reason.trim() ? setTried(true) : onDone(ask(worker, type, first!, last!, reason.trim())))}>
          {recording ? "Record leave" : "Request leave"}
        </Button>
      </div>
    </div>
  );
}

/** Change the days: starts again, refused, needs a reason, or approves it. */
function ChangeForm({ request, Steps, onDone }: { request: Request; Steps: StepsView; onDone: () => void }) {
  const { me, change, changing, go } = useStore();
  const [[first, last], setDates] = React.useState([request.first, request.last]);
  const [reason, setReason] = React.useState("");
  const [tried, setTried] = React.useState(false);
  const c = changing(request, first!, last!);
  const own = me.id === request.worker;
  return (
    <div className="flex flex-col gap-4 text-sm">
      <Dates first={first!} last={last!} set={(f, l) => setDates([f, l])} />
      <p>Counts <strong>{daysText(c.after)}</strong>{c.after !== c.before && `, not ${c.before}`}.</p>
      {c.restarts && <Warn>Adding or moving days starts this request again at step 1. {nameOf(request.passed.at(-1)!.by)}’s approval will no longer count.</Warn>}
      {(c.restarts || (request.state === "requested" && !c.same)) && !c.approvesNow && (
        <Steps placed={c.restarts ? c.steps.map((s) => ({ ...s, state: "later" as const, pass: undefined })) : stepsOf({ ...request, first: first!, last: last! })} request={request} />
      )}
      {c.approvesNow && <p>At {daysText(c.after)} it needs no more approval, so saving it makes it Approved.</p>}
      {c.refused && (
        <div role="alert" className="flex flex-col gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-3">
          <p className="font-medium text-destructive">These days are already Approved, and more need every step again.</p>
          <p>{own ? "Ask for the extra days as leave of their own." : "Record the extra days as leave of their own."} To move it, cancel it and {own ? "ask" : "record it"} again.</p>
          <Button size="sm" variant="outline" className="w-fit" onClick={() => go({ dialog: "leave", worker: request.worker, id: undefined })}>
            {own ? "Ask for the extra days" : "Record the extra days"}
          </Button>
        </div>
      )}
      {c.needsReason && <Reason label="Why you’re adding days without the steps" value={reason} set={setReason} tried={tried} />}
      {request.state === "approved" && !c.adds && !c.same && <p className="text-muted-foreground">Giving days back needs no approval.</p>}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onDone}>Never mind</Button>
        <Button
          disabled={c.refused || c.same}
          onClick={() => {
            if (c.needsReason && !reason.trim()) return setTried(true);
            change(request, first!, last!, reason.trim() || undefined);
            onDone();
          }}
        >
          Save
        </Button>
      </div>
    </div>
  );
}

export function Dialogs({ Steps }: { Steps: StepsView }) {
  const { params, go, requests, me } = useStore();
  const which = params.get("dialog");
  const request = requests.find((r) => r.id === params.get("change"));
  const worker = params.get("worker") ?? me.id;
  const close = () => go({ dialog: undefined, change: undefined });
  const own = worker === me.id;
  return (
    <Dialog open={which !== null} onOpenChange={(open) => !open && close()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{which === "change" ? "Change dates" : own ? "Ask for time off" : "Record time off"}</DialogTitle>
          <DialogDescription>
            {request && which === "change" ? `${request.type}, ${span(request)}` : own ? "Your request, and who approves it." : `For ${nameOf(worker)}.`}
          </DialogDescription>
        </DialogHeader>
        {which === "change" && request && <ChangeForm key={request.id} request={request} Steps={Steps} onDone={close} />}
        {which === "leave" && workers.some((w) => w.id === worker) && <LeaveForm key={worker} worker={worker} Steps={Steps} onDone={close} />}
      </DialogContent>
    </Dialog>
  );
}

/** What may be done with a request besides deciding it. */
export function Actions({ request }: { request: Request }) {
  const { me, go, cancel } = useStore();
  if (request.state !== "requested" && request.state !== "approved") return null;
  const own = me.id === request.worker;
  if (request.state === "approved" && request.first < today) return null;
  return (
    <div className="flex gap-2">
      <Button size="sm" variant="outline" onClick={() => go({ dialog: "change", change: request.id })}>Change dates</Button>
      {(own || request.state === "approved") && (
        <Button size="sm" variant="ghost" onClick={() => cancel(request)}>{request.state === "requested" ? "Withdraw" : "Cancel leave"}</Button>
      )}
    </div>
  );
}

export const recordedText = (r: Request, me: string) =>
  r.recordedBy ? `Recorded by ${r.recordedBy === me ? "you" : nameOf(r.recordedBy)}${r.worker === me ? " for you" : ""}` : undefined;
export const summary = (r: Request) => `${daysText(lengthOf(r))}, ${span(r)}`;
export const AsToday = ({ children }: { children: React.ReactNode }) => (
  <div className="rounded-lg border border-dashed p-4 text-center text-xs text-muted-foreground">{children}, as today</div>
);
/** A draft of an Account's workflow, saved as a whole. */
export function useDraft(account: string) {
  const { workflows, saveWorkflow } = useStore();
  const saved = workflows[account]!;
  const [draft, setDraft] = React.useState<typeof saved.steps>();
  return {
    saved,
    steps: draft ?? saved.steps,
    editing: draft !== undefined,
    dirty: draft !== undefined && JSON.stringify(draft) !== JSON.stringify(saved.steps),
    start: () => setDraft(saved.steps.map((s) => ({ ...s, id: saved.own ? s.id : `d${s.id}` }))),
    set: setDraft,
    stop: () => setDraft(undefined),
    save: () => { saveWorkflow(account, draft); setDraft(undefined); },
    reset: () => { saveWorkflow(account, undefined); setDraft(undefined); },
  };
}
export const newStep = () => ({ id: `s${Math.random().toString(36).slice(2, 7)}`, kinds: [] });
export function move<T>(all: T[], i: number, by: number) {
  const next = [...all];
  [next[i], next[i + by]] = [next[i + by]!, next[i]!];
  return next;
}

/** Variant D leaves out the steps a request doesn't need, and numbers the rest. */
export const OnlyApplying = React.createContext(false);
export function useShown(placed: Placed[]) {
  return React.useContext(OnlyApplying)
    ? placed.filter((p) => p.state !== "skipped").map((p, i) => ({ ...p, n: i + 1 }))
    : placed;
}
