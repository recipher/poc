/* eslint-disable react-refresh/only-export-components */
/**
 * PROTOTYPE (#662), throwaway: the in-memory store the Policies variants
 * share, the forms that edit one Type's settings, a Leave year and an
 * Adjustment (the same data whatever the layout), and the black panel that
 * shows the state: any Worker's Effective Policy and Entitlements, and what
 * has changed.
 */
import { Button } from "@poc/ui/components/button";
import { Input } from "@poc/ui/components/input";
import { cn } from "@poc/ui/lib/utils";
import {
  type ReactNode,
  createContext,
  useContext,
  useMemo,
  useState,
} from "react";

import {
  type Adjustment,
  type Entry,
  type Family,
  type LeaveYear,
  type Policy,
  type Settings,
  type Type,
  type Worker,
  aboveOf,
  administrator,
  daysText,
  entitlementOf,
  entitlementsOf,
  familyDefaults,
  fmtDate,
  initialAdjustments,
  initialPolicies,
  initialTypes,
  kindOf,
  leaveYearText,
  leaveYearsOf,
  monthNames,
  policyId,
  policyName,
  resolve,
  resolveLeaveYear,
  settingsText,
  signed,
  stackOf,
  today,
  workerOf,
  workers,
} from "./model";

type Store = {
  types: Type[];
  policies: Policy[];
  adjustments: Adjustment[];
  /** What the Administrator has changed, newest first: the History to be. */
  log: string[];
  typeOf: (id: string) => Type;
  policyOf: (id: string) => Policy | undefined;
  /** Undefined takes the layer's say on the Type away: the layer above's. */
  setEntry: (policyId: string, typeId: string, entry?: Entry) => void;
  setLeaveYear: (policyId: string, leaveYear: LeaveYear | null) => void;
  addPolicy: (country: string, accountId: string | null) => string;
  addType: (name: string, family: Family) => string;
  archiveType: (id: string, archived: boolean) => void;
  adjust: (adjustment: Omit<Adjustment, "id" | "by" | "on">) => void;
  reset: () => void;
};
const StoreContext = createContext<Store | null>(null);
export const usePolicies = () => useContext(StoreContext)!;

export function PoliciesProvider({ children }: { children: ReactNode }) {
  const [types, setTypes] = useState(initialTypes);
  const [policies, setPolicies] = useState(initialPolicies);
  const [adjustments, setAdjustments] = useState(initialAdjustments);
  const [log, setLog] = useState<string[]>([]);
  const store = useMemo<Store>(() => {
    const say = (what: string) => setLog((log) => [what, ...log]);
    const typeOf = (id: string) => types.find((type) => type.id === id)!;
    const policyOf = (id: string) =>
      policies.find((policy) => policy.id === id);
    const patch = (id: string, change: (policy: Policy) => Policy) =>
      setPolicies((policies) =>
        policies.map((policy) => (policy.id === id ? change(policy) : policy)),
      );
    return {
      types,
      policies,
      adjustments,
      log,
      typeOf,
      policyOf,
      setEntry(id, typeId, entry) {
        patch(id, (policy) => {
          const entries = { ...policy.entries };
          if (entry) entries[typeId] = entry;
          else delete entries[typeId];
          return { ...policy, entries };
        });
        say(
          `${policyName(policyOf(id)!)}: ${typeOf(typeId).name} ${
            entry === undefined
              ? "no longer set here"
              : entry === "withdrawn"
                ? "withdrawn"
                : `set to ${settingsText(entry).toLowerCase()}`
          }`,
        );
      },
      setLeaveYear(id, leaveYear) {
        patch(id, (policy) => ({ ...policy, leaveYear }));
        say(
          `${policyName(policyOf(id)!)}: Leave year ${
            leaveYear
              ? `starts ${leaveYearText(leaveYear)}`
              : "no longer set here"
          }`,
        );
      },
      addPolicy(country, accountId) {
        const id = policyId(country, accountId);
        if (!policyOf(id)) {
          const policy: Policy = {
            id,
            country,
            accountId,
            leaveYear: null,
            entries: {},
          };
          setPolicies((policies) => [...policies, policy]);
          say(`${policyName(policy)}: Policy created`);
        }
        return id;
      },
      addType(name, family) {
        const id = `t${types.length}`;
        setTypes((types) => [...types, { id, name, family, archived: false }]);
        say(`${name} added to ${family}`);
        return id;
      },
      archiveType(id, archived) {
        setTypes((types) =>
          types.map((type) => (type.id === id ? { ...type, archived } : type)),
        );
        say(`${typeOf(id).name} ${archived ? "Archived" : "restored"}`);
      },
      adjust(adjustment) {
        setAdjustments((adjustments) => [
          ...adjustments,
          {
            ...adjustment,
            id: `a${adjustments.length + 1}`,
            by: administrator,
            on: today,
          },
        ]);
        say(
          `${workerOf(adjustment.workerId).name}: ${typeOf(adjustment.typeId).name} adjusted ${signed(adjustment.days)} (“${adjustment.reason}”)`,
        );
      },
      reset() {
        setTypes(initialTypes);
        setPolicies(initialPolicies);
        setAdjustments(initialAdjustments);
        setLog([]);
      },
    };
  }, [types, policies, adjustments, log]);
  return <StoreContext value={store}>{children}</StoreContext>;
}

const colours: Record<string, string> = {
  annual: "bg-emerald-500",
  study: "bg-sky-500",
  unpaid: "bg-violet-500",
  toil: "bg-teal-500",
  rtt: "bg-indigo-500",
  sabbatical: "bg-stone-500",
  sick: "bg-rose-500",
  appointment: "bg-orange-500",
};
export function TypeDot({
  typeId,
  className,
}: {
  typeId: string;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-block size-2.5 shrink-0 rounded-full",
        colours[typeId] ?? "bg-fuchsia-500",
        className,
      )}
    />
  );
}

export const selectClass =
  "h-9 rounded-md border bg-background px-2 text-sm shadow-xs";

/** One Type's settings in a Policy: all of them, replaced together (#655). */
export function SettingsForm({
  initial,
  saveLabel = "Save",
  onSave,
  onCancel,
  children,
}: {
  initial: Settings;
  saveLabel?: string;
  onSave: (settings: Settings) => void;
  onCancel: () => void;
  /** Other ways out, beside Save and Cancel. */
  children?: ReactNode;
}) {
  const [approval, setApproval] = useState(initial.approval);
  const [backdating, setBackdating] = useState<"none" | "days" | "unlimited">(
    typeof initial.backdating === "number" ? "days" : initial.backdating,
  );
  const [within, setWithin] = useState(
    typeof initial.backdating === "number" ? initial.backdating : 7,
  );
  const [counts, setCounts] = useState(initial.allowance !== null);
  const [allowance, setAllowance] = useState(initial.allowance ?? 0);
  return (
    <form
      className="flex flex-col gap-3 text-sm"
      onSubmit={(event) => {
        event.preventDefault();
        onSave({
          approval,
          backdating: backdating === "days" ? within : backdating,
          allowance: counts ? allowance : null,
        });
      }}
    >
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={approval}
          onChange={(event) => setApproval(event.target.checked)}
        />
        Needs approval in advance
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <span>Backdating</span>
        <select
          aria-label="Backdating"
          className={selectClass}
          value={backdating}
          onChange={(event) =>
            setBackdating(event.target.value as typeof backdating)
          }
        >
          <option value="none">Not allowed</option>
          <option value="days">Allowed up to</option>
          <option value="unlimited">Allowed, with no limit</option>
        </select>
        {backdating === "days" && (
          <>
            <Input
              type="number"
              aria-label="Days back"
              min={1}
              className="w-20"
              value={within}
              onChange={(event) => setWithin(Number(event.target.value))}
            />
            days back
          </>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={counts}
            onChange={(event) => setCounts(event.target.checked)}
          />
          Counts against an Entitlement
        </label>
        {counts && (
          <>
            <span className="text-muted-foreground">with an Allowance of</span>
            <Input
              type="number"
              aria-label="Allowance"
              min={0}
              step={0.5}
              className="w-20"
              value={allowance}
              onChange={(event) => setAllowance(Number(event.target.value))}
            />
            days a Leave year
          </>
        )}
      </div>
      {counts && allowance === 0 && (
        <p className="text-xs text-muted-foreground">
          No Allowance: a Worker’s Entitlement is only what an Administrator
          adds by Adjustment, as for Time off in lieu.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <Button type="submit" size="sm">
          {saveLabel}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <span className="flex-1" />
        {children}
      </div>
    </form>
  );
}

/**
 * Edits what one Policy says of one Type: set it here, hand it back to the
 * layer above, or (a Country Policy only) withdraw it. Says what the layer
 * above gives, and how many Workers the change reaches.
 */
export function EntryEditor({
  policy,
  type,
  onDone,
}: {
  policy: Policy;
  type: Type;
  onDone: () => void;
}) {
  const { policies, setEntry } = usePolicies();
  const above = resolve(aboveOf(policies, policy), type.id);
  const own = policy.entries[type.id];
  const initial =
    own && own !== "withdrawn"
      ? own
      : (above?.settings ?? familyDefaults[type.family]);
  const done = (entry?: Entry) => {
    setEntry(policy.id, type.id, entry);
    onDone();
  };
  return (
    <div className="flex flex-col gap-3">
      <p className="flex items-center gap-2 font-medium">
        <TypeDot typeId={type.id} />
        {type.name} in {policyName(policy)}
      </p>
      {kindOf(policy) !== "Default" && (
        <p className="text-sm text-muted-foreground">
          {above
            ? `${policyName(above.from)} gives: ${settingsText(above.settings).toLowerCase()}.`
            : "Not offered by the layers above: setting it here adds it."}{" "}
          Setting it here replaces all of its settings.
        </p>
      )}
      <SettingsForm
        initial={initial}
        saveLabel={own && own !== "withdrawn" ? "Save" : "Set here"}
        onSave={done}
        onCancel={onDone}
      >
        {own && kindOf(policy) !== "Default" && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => done(undefined)}
          >
            {above
              ? `Use ${policyName(above.from)}’s`
              : own === "withdrawn"
                ? "Stop withdrawing"
                : "Stop offering here"}
          </Button>
        )}
        {own && kindOf(policy) === "Default" && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => done(undefined)}
          >
            Stop offering by Default
          </Button>
        )}
        {kindOf(policy) === "Country" && above && own !== "withdrawn" && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => done("withdrawn")}
          >
            Withdraw in {policyName(policy)}
          </Button>
        )}
      </SettingsForm>
      <p className="text-xs text-muted-foreground">
        Applies from now on, to new requests only. Balances follow at once.
      </p>
    </div>
  );
}

/** A Leave year's start: a day and month, or the layer above's. */
export function LeaveYearForm({
  policy,
  onDone,
}: {
  policy: Policy;
  onDone: () => void;
}) {
  const { policies, setLeaveYear } = usePolicies();
  const above = aboveOf(policies, policy);
  const inherited =
    above.length > 0 ? resolveLeaveYear(above) : { leaveYear: undefined };
  const [value, setValue] = useState<LeaveYear>(
    policy.leaveYear ?? inherited.leaveYear ?? { day: 1, month: 1 },
  );
  return (
    <form
      className="flex flex-wrap items-center gap-2 text-sm"
      onSubmit={(event) => {
        event.preventDefault();
        setLeaveYear(policy.id, value);
        onDone();
      }}
    >
      <span>Starts on</span>
      <Input
        type="number"
        aria-label="Day"
        min={1}
        max={28}
        className="w-16"
        value={value.day}
        onChange={(event) =>
          setValue({ ...value, day: Number(event.target.value) })
        }
      />
      <select
        aria-label="Month"
        className={selectClass}
        value={value.month}
        onChange={(event) =>
          setValue({ ...value, month: Number(event.target.value) })
        }
      >
        {monthNames.map((name, index) => (
          <option key={name} value={index + 1}>
            {name}
          </option>
        ))}
      </select>
      <Button type="submit" size="sm">
        Save
      </Button>
      {policy.leaveYear && "from" in inherited && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => {
            setLeaveYear(policy.id, null);
            onDone();
          }}
        >
          Use {policyName(inherited.from)}’s
        </Button>
      )}
      <Button type="button" size="sm" variant="ghost" onClick={onDone}>
        Cancel
      </Button>
      <p className="w-full text-xs text-muted-foreground">
        Moving it moves every Leave year’s ends, past ones too: each day of time
        off counts in the year it now falls in.
      </p>
    </form>
  );
}

/**
 * An Adjustment: signed days on one Worker's Entitlement for one Type in one
 * Leave year, with a reason the Worker reads (#661). Never edited: countered
 * by another.
 */
export function AdjustForm({
  worker,
  typeId: given,
  onDone,
}: {
  worker: Worker;
  typeId?: string;
  onDone: () => void;
}) {
  const { policies, adjustments, types, adjust } = usePolicies();
  const years = leaveYearsOf(policies, worker);
  const counted = entitlementsOf(policies, adjustments, types, worker);
  const [typeId, setTypeId] = useState(given ?? counted[0]?.type.id ?? "");
  const [next, setNext] = useState(false);
  const [days, setDays] = useState("");
  const [reason, setReason] = useState("");
  const year = years[next ? 1 : 0]!;
  const entitlement = types
    .filter((type) => type.id === typeId)
    .map((type) =>
      entitlementOf(policies, adjustments, worker, type, year.start),
    )[0];
  const amount = Number(days);
  const valid =
    entitlement !== undefined &&
    amount !== 0 &&
    Number.isFinite(amount) &&
    (amount * 2) % 1 === 0 &&
    reason.trim() !== "";
  return (
    <form
      className="flex flex-col gap-3 text-sm"
      onSubmit={(event) => {
        event.preventDefault();
        if (!valid) return;
        adjust({
          workerId: worker.id,
          typeId,
          anchor: year.start,
          days: amount,
          reason: reason.trim(),
        });
        onDone();
      }}
    >
      <p className="text-base font-medium">
        Adjust {worker.name}’s Entitlement
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label="Type"
          className={selectClass}
          value={typeId}
          onChange={(event) => setTypeId(event.target.value)}
        >
          {counted.map(({ type }) => (
            <option key={type.id} value={type.id}>
              {type.name}
            </option>
          ))}
        </select>
        <select
          aria-label="Leave year"
          className={selectClass}
          value={next ? "next" : "this"}
          onChange={(event) => setNext(event.target.value === "next")}
        >
          <option value="this">
            This Leave year ({fmtDate(years[0]!.start)} –{" "}
            {fmtDate(years[0]!.end)})
          </option>
          <option value="next">
            Next Leave year ({fmtDate(years[1]!.start)} –{" "}
            {fmtDate(years[1]!.end)})
          </option>
        </select>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          type="number"
          aria-label="Days"
          step={0.5}
          placeholder="e.g. 2 or -1.5"
          className="w-36"
          value={days}
          onChange={(event) => setDays(event.target.value)}
        />
        days, added or (with a minus) taken away
      </div>
      <textarea
        aria-label="Reason"
        placeholder={`Why? ${worker.name.split(" ")[0]} reads this.`}
        className="min-h-16 rounded-md border bg-background p-2 shadow-xs"
        value={reason}
        onChange={(event) => setReason(event.target.value)}
      />
      {entitlement && (
        <p className="text-muted-foreground">
          {entitlement.type.name} Entitlement: {daysText(entitlement.total)}
          {valid && (
            <>
              {" "}
              →{" "}
              <strong className="text-foreground">
                {daysText(entitlement.total + amount)}
              </strong>
            </>
          )}
        </p>
      )}
      <div className="flex items-center gap-2">
        <Button type="submit" size="sm" disabled={!valid}>
          Adjust
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <span className="text-xs text-muted-foreground">
          A reason is required. It can’t be edited after: counter it with
          another.
        </span>
      </div>
    </form>
  );
}

/** Picks a layer to make a Policy for: a Country, and perhaps an Account. */
export function AddPolicyForm({
  onDone,
}: {
  onDone: (policyId?: string) => void;
}) {
  const { addPolicy, policyOf } = usePolicies();
  const [country, setCountry] = useState("DE");
  const [accountId, setAccountId] = useState("");
  const exists = policyOf(policyId(country, accountId || null)) !== undefined;
  return (
    <form
      className="flex flex-col gap-3 text-sm"
      onSubmit={(event) => {
        event.preventDefault();
        // An Account Policy sits on its Country's, made if it isn't there.
        onDone(addPolicy(country, accountId || null));
      }}
    >
      <p className="text-base font-medium">Add a Policy</p>
      <div className="flex flex-wrap items-center gap-2">
        <span>For</span>
        <select
          aria-label="Account"
          className={selectClass}
          value={accountId}
          onChange={(event) => setAccountId(event.target.value)}
        >
          <option value="">every Account</option>
          <option value="acme">Acme Robotics</option>
          <option value="borealis">Borealis Foods</option>
        </select>
        <span>in</span>
        <select
          aria-label="Country"
          className={selectClass}
          value={country}
          onChange={(event) => setCountry(event.target.value)}
        >
          <option value="GB">United Kingdom</option>
          <option value="FR">France</option>
          <option value="US">United States</option>
          <option value="DE">Germany</option>
          <option value="IE">Ireland</option>
        </select>
      </div>
      <p className="text-xs text-muted-foreground">
        It starts empty, changing nothing, until it sets a Type or a Leave year.
      </p>
      <div className="flex items-center gap-2">
        <Button type="submit" size="sm">
          {exists ? "Open it" : "Add"}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => onDone()}
        >
          Cancel
        </Button>
      </div>
    </form>
  );
}

/** A new global Type: a name and a Family, which never changes (#655). */
export function AddTypeForm({ onDone }: { onDone: (typeId?: string) => void }) {
  const { addType } = usePolicies();
  const [name, setName] = useState("");
  const [family, setFamily] = useState<Family>("Leave");
  return (
    <form
      className="flex flex-col gap-3 text-sm"
      onSubmit={(event) => {
        event.preventDefault();
        if (name.trim()) onDone(addType(name.trim(), family));
      }}
    >
      <p className="text-base font-medium">Add a Type</p>
      <Input
        aria-label="Name"
        placeholder="Name, e.g. Parental leave"
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
      <div className="flex items-center gap-4">
        {(["Leave", "Absence"] as const).map((option) => (
          <label key={option} className="flex items-center gap-2">
            <input
              type="radio"
              name="family"
              checked={family === option}
              onChange={() => setFamily(option)}
            />
            {option}
          </label>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        {family === "Leave"
          ? "Leave: planned and asked for. It starts needing approval, with no backdating, counted."
          : "Absence: reported, not planned. It starts needing no approval, backdated without limit, not counted. Workers don’t see each other’s."}{" "}
        The Family can’t change later. No Policy offers it until one sets it.
      </p>
      <div className="flex items-center gap-2">
        <Button type="submit" size="sm" disabled={!name.trim()}>
          Add
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => onDone()}
        >
          Cancel
        </Button>
      </div>
    </form>
  );
}

/**
 * PROTOTYPE controls, not part of any design: one Worker's Effective Policy
 * and Entitlements as the state now has them, and what's been changed.
 */
export function PoliciesPrototypePanel() {
  const store = usePolicies();
  const [open, setOpen] = useState(false);
  const [workerId, setWorkerId] = useState("amara");
  const worker = workerOf(workerId);
  const stack = stackOf(store.policies, worker.country, worker.accountId);
  const year = resolveLeaveYear(stack);
  return (
    <div className="fixed bottom-4 left-4 z-50 max-h-[70svh] max-w-md overflow-auto rounded-lg bg-black p-2 text-xs text-white shadow-lg">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">PROTOTYPE</span>
        <button
          type="button"
          className="rounded px-1.5 py-0.5 hover:bg-white/20"
          onClick={() => setOpen(!open)}
        >
          {open ? "Hide" : "Show"} a Worker’s Effective Policy
        </button>
        <button
          type="button"
          className="rounded px-1.5 py-0.5 hover:bg-white/20"
          onClick={store.reset}
        >
          Reset
        </button>
      </div>
      {open && (
        <div className="mt-2 flex flex-col gap-2">
          <select
            aria-label="Worker"
            className="rounded bg-white/15 px-1 py-0.5"
            value={workerId}
            onChange={(event) => setWorkerId(event.target.value)}
          >
            {workers.map((worker) => (
              <option key={worker.id} value={worker.id} className="text-black">
                {worker.name}
              </option>
            ))}
          </select>
          <pre className="whitespace-pre-wrap">
            {[
              `Stack: ${stack.map(policyName).join(" → ")}`,
              `Leave year: ${leaveYearText(year.leaveYear)} (${policyName(year.from)})`,
              ...store.types.flatMap((type) => {
                const resolved = resolve(stack, type.id);
                if (!resolved) return [];
                const entitlement = entitlementOf(
                  store.policies,
                  store.adjustments,
                  worker,
                  type,
                );
                return [
                  `${type.name}${type.archived ? " (Archived)" : ""}: ${settingsText(resolved.settings).toLowerCase()} (${policyName(resolved.from)})${
                    entitlement
                      ? `\n   Entitlement ${entitlement.total}: ${entitlement.allowance} → ${entitlement.proRated} pro-rated${entitlement.adjustments.map(({ days }) => ` ${signed(days)}`).join("")}`
                      : ""
                  }`,
                ];
              }),
              "",
              "Changes:",
              ...(store.log.length > 0 ? store.log : ["none yet"]),
            ].join("\n")}
          </pre>
        </div>
      )}
    </div>
  );
}
