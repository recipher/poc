// PROTOTYPE (#1553), throwaway. State in memory, and where you are in the URL.
import * as React from "react";
import { useSearchParams } from "react-router";
import {
  currentOf, daysIn, daysText, defaultSteps, eligible, holds, lengthOf, nameOf, type Request,
  startRequests, startWorkflows, type Step, stepWhoOne, today, users, type User, type Workflow,
  workerOf, canPass, stepsOf,
} from "./model";

type Result = { refused?: string };
function useValue() {
  const [params, setParams] = useSearchParams();
  const [requests, setRequests] = React.useState(startRequests);
  const [workflows, setWorkflows] = React.useState(startWorkflows);
  const [toast, setToast] = React.useState<string>();
  const [race, setRace] = React.useState(false);
  const me = users.find((u) => u.id === params.get("as")) ?? users[0]!;
  const go = (next: Record<string, string | undefined>, replace = false) =>
    setParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        for (const [k, v] of Object.entries(next)) if (v === undefined) p.delete(k); else p.set(k, v);
        return p;
      },
      { replace },
    );
  const put = (r: Request) => setRequests((all) => all.some((x) => x.id === r.id) ? all.map((x) => (x.id === r.id ? r : x)) : [r, ...all]);
  const pass = (r: Request, by: User, reason?: string): Request => {
    const at = currentOf(r)!;
    const passed = [...r.passed, { stepId: at.step.id, by: by.id, on: today, ...(reason !== undefined && { override: reason }) }];
    const after = { ...r, passed };
    const done = !currentOf(after);
    return {
      ...after,
      state: done ? "approved" : "requested",
      history: [
        { on: today, by: by.id, text: `${reason === undefined ? "Approved" : "Overrode"} step ${at.n}${done ? ", the last it needed" : ""}`, reason },
        ...r.history,
      ],
    };
  };
  const decide = (id: string, how: "approve" | "decline", { reason, override }: { reason?: string | undefined; override?: boolean } = {}): Result => {
    const r = requests.find((x) => x.id === id)!;
    const at = currentOf(r);
    if (race && at) {
      setRace(false);
      const other = eligible(r, at.step).find((u) => u.id !== me.id);
      if (other) {
        const moved = pass(r, other);
        put(moved);
        const now = currentOf(moved);
        const refused = `${other.name} approved step ${at.n} while you had this open, so your decision wasn’t saved. ${now ? `It now waits for ${stepWhoOne(now.step)}.` : "It’s now Approved."}`;
        setToast(refused);
        return { refused };
      }
      const cut = { ...r, last: r.first, history: [{ on: today, by: r.worker, text: `Cut from ${daysText(lengthOf(r))} to 1` }, ...r.history] };
      put(cut);
      const refused = `${nameOf(r.worker)} changed the days while you had this open, so your decision wasn’t saved. Check it again.`;
        setToast(refused);
        return { refused };
    }
    if (!at) return {};
    if (how === "approve") {
      const next = pass(r, me, override ? reason : undefined);
      put(next);
      const now = currentOf(next);
      setToast(now ? `Step ${at.n} ${override ? "overridden" : "approved"}. It now waits for ${stepWhoOne(now.step)}.` : `${nameOf(r.worker)}’s leave is Approved.`);
    } else {
      put({ ...r, state: "declined", history: [{ on: today, by: me.id, text: `${override ? "Declined by override" : "Declined"} at step ${at.n}`, reason: reason || undefined }, ...r.history] });
      setToast(`Declined. ${nameOf(r.worker)} will be told.`);
    }
    return {};
  };
  const stepsFor = (worker: string) => workflows[workerOf(worker).account]!.steps;
  const ask = (worker: string, type: string, first: string, last: string, reason?: string) => {
    const by = me.id;
    const recording = by !== worker;
    let r: Request = {
      id: `n${requests.length}`, worker, type, first, last, state: "requested", steps: stepsFor(worker), passed: [],
      ...(recording && { recordedBy: by }),
      history: [{ on: today, by, text: recording ? `Recorded for ${nameOf(worker)}` : "Requested" }],
    };
    const at = currentOf(r)!;
    if (recording && holds(me, workerOf(worker).account, at.step)) r = pass(r, me);
    else if (recording && me.admin) r = pass(r, me, reason);
    put(r);
    const now = currentOf(r);
    setToast(now ? `${recording ? "Recorded" : "Sent"}. It waits for ${stepWhoOne(now.step)}.` : "Recorded, and Approved.");
    return r.id;
  };
  /** What a change of dates would do, before it's saved. */
  const changing = (r: Request, first: string, last: string) => {
    const before = lengthOf(r);
    const after = daysIn(first, last);
    const same = first === r.first && last === r.last;
    const adds = first < r.first || last > r.last;
    const lone = stepsOf({ ...r, first, last, passed: [] }).filter((s) => s.state !== "skipped");
    const alone = lone.every(({ step }) => canPass(me, { ...r, passed: [] }, step));
    const kept = { ...r, first, last };
    return {
      before, after, same, adds,
      restarts: r.state === "requested" && adds && r.passed.length > 0,
      refused: r.state === "approved" && adds && !alone && !me.admin,
      needsReason: r.state === "approved" && adds && !alone && !!me.admin,
      approvesNow: r.state === "requested" && !adds && !same && !currentOf(kept),
      steps: lone,
    };
  };
  const change = (r: Request, first: string, last: string, reason?: string) => {
    const c = changing(r, first, last);
    const line = { on: today, by: me.id, text: `Changed from ${daysText(c.before)} to ${c.after}${c.restarts ? ", so it started again at step 1" : ""}`, reason };
    let next: Request = { ...r, first, last, history: [line, ...r.history] };
    if (c.restarts || (r.state === "requested" && c.adds)) next = { ...next, passed: [], steps: stepsFor(r.worker) };
    if (r.state === "approved" && c.adds)
      next = { ...next, passed: c.steps.map(({ step }) => ({ stepId: step.id, by: me.id, on: today, ...(reason && { override: reason }) })) };
    if (c.approvesNow)
      next = { ...next, state: "approved", history: [{ on: today, by: "system", text: `Approved: the steps left were no longer needed, as it’s now ${daysText(c.after)}` }, ...next.history] };
    put(next);
    setToast(c.approvesNow ? "Saved. No step is left, so it’s Approved." : "Saved.");
  };
  const cancel = (r: Request) => {
    put({ ...r, state: "cancelled", history: [{ on: today, by: me.id, text: r.state === "requested" ? "Withdrawn" : "Cancelled" }, ...r.history] });
    setToast("Done.");
  };
  const saveWorkflow = (account: string, steps: Step[] | undefined) => {
    setWorkflows((all) => ({
      ...all,
      [account]: {
        own: steps !== undefined,
        steps: steps ?? defaultSteps,
        history: [{ on: today, by: me.id, text: steps ? "Changed the steps" : "Went back to the default" }, ...all[account]!.history],
      } satisfies Workflow,
    }));
    setToast(`Saved. It applies to requests made from now on.${me.roles[account]?.includes("owner") ? "" : " The Account Owner will be told."}`);
  };
  return { params, go, me, requests, workflows, toast, setToast, race, setRace, decide, ask, change, changing, cancel, saveWorkflow, stepsFor };
}
const Context = React.createContext<ReturnType<typeof useValue> | undefined>(undefined);
export function StoreProvider({ children }: { children: React.ReactNode }) {
  return <Context.Provider value={useValue()}>{children}</Context.Provider>;
}
export const useStore = () => React.useContext(Context)!;
