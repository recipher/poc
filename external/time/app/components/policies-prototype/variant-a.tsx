/**
 * PROTOTYPE (#662) variant A, "Layers": Policy first. The Policies are a
 * list down the side, as they stack: Default, each Country, each Account in
 * it. A Policy's page says what it sits on, its Leave year, and every Type
 * as this layer leaves it: set here, come from above, withdrawn, or not
 * offered. The Workers it's a layer of are listed under it with their
 * Entitlements, and an Adjustment is made THERE, in Policies: a Worker opens
 * as a ledger (Allowance, pro-rating, each Adjustment, the Entitlement).
 * Types themselves are a page at the foot of the list.
 */
import { PlusIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { Dialog, DialogContent, DialogTitle } from "@poc/ui/components/dialog";
import { cn } from "@poc/ui/lib/utils";
import { useState } from "react";

import {
  type Entitlement,
  type Family,
  type Policy,
  type Type,
  type Worker,
  aboveOf,
  accountName,
  allowanceText,
  approvalText,
  backdatingText,
  countries,
  daysText,
  entitlementsOf,
  fmtDate,
  kindOf,
  leaveYearText,
  policyName,
  resolve,
  resolveLeaveYear,
  signed,
  stackOf,
  workersUnder,
} from "./model";
import {
  AddPolicyForm,
  AddTypeForm,
  AdjustForm,
  EntryEditor,
  LeaveYearForm,
  TypeDot,
  usePolicies,
} from "./shared";

const families: Family[] = ["Leave", "Absence"];

export default function VariantA() {
  const { policies, policyOf } = usePolicies();
  const [chosen, setChosen] = useState("default");
  const [adding, setAdding] = useState(false);
  const policy = policyOf(chosen);
  const item = (target: Policy, indent = false) => (
    <li key={target.id}>
      <button
        type="button"
        onClick={() => setChosen(target.id)}
        className={cn(
          "flex w-full items-center justify-between gap-2 rounded-md px-2 py-2 text-left text-sm hover:bg-muted/60",
          indent && "pl-6",
          chosen === target.id && "bg-muted font-medium",
        )}
      >
        <span className="truncate">
          {indent ? accountName(target.accountId) : policyName(target)}
        </span>
        <span className="shrink-0 text-xs text-muted-foreground">
          {workersUnder(target).length}
        </span>
      </button>
    </li>
  );
  return (
    <main className="flex min-h-svh flex-1 flex-col gap-6 p-6 md:flex-row">
      <nav className="flex flex-col gap-3 md:w-72 md:shrink-0 md:border-r md:pr-6">
        <h1 className="text-2xl font-semibold">Policies</h1>
        <ul>
          {item(policyOf("default")!)}
          {policies
            .filter((policy) => kindOf(policy) === "Country")
            .map((country) => [
              item(country),
              ...policies
                .filter(
                  (policy) =>
                    kindOf(policy) === "Account" &&
                    policy.country === country.country,
                )
                .map((account) => item(account, true)),
            ])}
        </ul>
        <Button
          variant="outline"
          size="sm"
          className="self-start"
          onClick={() => setAdding(true)}
        >
          <PlusIcon /> Add a Policy
        </Button>
        <button
          type="button"
          onClick={() => setChosen("types")}
          className={cn(
            "mt-4 rounded-md border-t px-2 py-2 pt-3 text-left text-sm hover:bg-muted/60",
            chosen === "types" && "font-medium",
          )}
        >
          Types
        </button>
      </nav>
      <section className="min-w-0 flex-1">
        {policy ? <PolicyPage key={policy.id} policy={policy} /> : <Types />}
      </section>
      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent>
          <DialogTitle className="sr-only">Add a Policy</DialogTitle>
          <AddPolicyForm
            onDone={(id) => {
              setAdding(false);
              if (id) setChosen(id);
            }}
          />
        </DialogContent>
      </Dialog>
    </main>
  );
}

function PolicyPage({ policy }: { policy: Policy }) {
  const { policies, types } = usePolicies();
  const [editing, setEditing] = useState<Type | null>(null);
  const [year, setYear] = useState(false);
  const above = aboveOf(policies, policy);
  const stack = [...above, policy];
  const leaveYear = resolveLeaveYear(stack);
  const live = types.filter((type) => !type.archived);
  const row = (type: Type) => {
    const own = policy.entries[type.id];
    const resolved = resolve(stack, type.id);
    return { type, own, resolved, inherited: resolve(above, type.id) };
  };
  const rows = live.map(row);
  return (
    <div className="flex flex-col gap-8">
      <header>
        <h2 className="text-lg font-semibold">{policyName(policy)}</h2>
        <p className="text-sm text-muted-foreground">
          {kindOf(policy) === "Default"
            ? "Every Worker starts from this."
            : `On top of ${above.map(policyName).reverse().join(", on top of ")}.`}{" "}
          It lists only what it adds or changes.
        </p>
      </header>

      <div>
        <h3 className="mb-1 text-sm font-medium">Leave year</h3>
        {year ? (
          <LeaveYearForm policy={policy} onDone={() => setYear(false)} />
        ) : (
          <p className="flex items-center gap-3 text-sm">
            <span>Starts {leaveYearText(leaveYear.leaveYear)}</span>
            <Origin here={leaveYear.from.id === policy.id}>
              {policyName(leaveYear.from)}
            </Origin>
            <Button variant="outline" size="sm" onClick={() => setYear(true)}>
              {policy.leaveYear ? "Change" : "Set here"}
            </Button>
          </p>
        )}
      </div>

      {families.map((family) => (
        <div key={family}>
          <h3 className="mb-1 text-sm font-medium">{family}</h3>
          <table className="w-full max-w-4xl text-sm">
            <tbody className="divide-y">
              {rows
                .filter(
                  ({ type, resolved, own }) =>
                    type.family === family && (resolved || own),
                )
                .map(({ type, own, resolved, inherited }) => (
                  <tr key={type.id}>
                    <td className="w-48 py-2 pr-3">
                      <span
                        className={cn(
                          "flex items-center gap-2 font-medium",
                          !resolved && "text-muted-foreground line-through",
                        )}
                      >
                        <TypeDot typeId={type.id} />
                        {type.name}
                      </span>
                    </td>
                    {resolved ? (
                      <>
                        <td className="py-2 pr-3">
                          {approvalText(resolved.settings)}
                        </td>
                        <td className="py-2 pr-3">
                          {backdatingText(resolved.settings)}
                        </td>
                        <td className="py-2 pr-3">
                          {allowanceText(resolved.settings)}
                        </td>
                      </>
                    ) : (
                      <td
                        colSpan={3}
                        className="py-2 pr-3 text-muted-foreground"
                      >
                        Withdrawn here
                        {inherited &&
                          `: ${policyName(inherited.from)} offers it`}
                      </td>
                    )}
                    <td className="w-40 py-2 pr-3">
                      <Origin here={own !== undefined}>
                        {resolved ? policyName(resolved.from) : ""}
                      </Origin>
                    </td>
                    <td className="w-24 py-2 text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setEditing(type)}
                      >
                        {own ? "Edit" : "Override"}
                      </Button>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
          <p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            {rows.some(
              ({ type, resolved, own }) =>
                type.family === family && !resolved && !own,
            ) && "Not offered:"}
            {rows
              .filter(
                ({ type, resolved, own }) =>
                  type.family === family && !resolved && !own,
              )
              .map(({ type }) => (
                <Button
                  key={type.id}
                  variant="outline"
                  size="sm"
                  onClick={() => setEditing(type)}
                >
                  <PlusIcon /> {type.name}
                </Button>
              ))}
          </p>
        </div>
      ))}

      <PolicyWorkers policy={policy} />

      <Dialog open={editing !== null} onOpenChange={() => setEditing(null)}>
        <DialogContent className="sm:max-w-xl">
          <DialogTitle className="sr-only">Edit a Type’s settings</DialogTitle>
          {editing && (
            <EntryEditor
              policy={policy}
              type={editing}
              onDone={() => setEditing(null)}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Origin({
  here,
  children,
}: {
  here: boolean;
  children: React.ReactNode;
}) {
  return here ? (
    <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
      Set here
    </span>
  ) : (
    <span className="text-xs text-muted-foreground">from {children}</span>
  );
}

/** The Workers a Policy is a layer of, and their Entitlements this Leave year. */
function PolicyWorkers({ policy }: { policy: Policy }) {
  const { policies, adjustments, types } = usePolicies();
  const [openId, setOpenId] = useState<string | null>(null);
  const under = workersUnder(policy);
  const open = under.find((worker) => worker.id === openId);
  return (
    <div>
      <h3 className="mb-1 text-sm font-medium">
        {under.length === 1 ? "1 Worker" : `${under.length} Workers`} under this
        Policy
      </h3>
      {under.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Nobody yet: it will apply as soon as a Worker is in{" "}
          {policy.accountId ? "this Account and Country" : "this Country"}.
        </p>
      ) : (
        <ul className="max-w-4xl divide-y text-sm">
          {under.map((worker) => {
            const stack = stackOf(policies, worker.country, worker.accountId);
            const more = stack.at(-1)!.id !== policy.id;
            return (
              <li key={worker.id}>
                <button
                  type="button"
                  onClick={() => setOpenId(worker.id)}
                  className="flex w-full flex-wrap items-baseline gap-x-4 gap-y-1 py-2 text-left hover:bg-muted/40"
                >
                  <span className="w-40 font-medium">{worker.name}</span>
                  <span className="w-56 text-xs text-muted-foreground">
                    {accountName(worker.accountId)} ·{" "}
                    {countries[worker.country]}
                    {more && ` · also under ${policyName(stack.at(-1)!)}`}
                  </span>
                  {entitlementsOf(policies, adjustments, types, worker).map(
                    (entitlement) => (
                      <span
                        key={entitlement.type.id}
                        className="flex items-center gap-1.5"
                      >
                        <TypeDot
                          typeId={entitlement.type.id}
                          className="size-2"
                        />
                        {entitlement.total}
                        {(entitlement.proRating ||
                          entitlement.adjustments.length > 0) && (
                          <span className="text-xs text-muted-foreground">
                            (of {entitlement.allowance})
                          </span>
                        )}
                      </span>
                    ),
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <Dialog open={open !== undefined} onOpenChange={() => setOpenId(null)}>
        <DialogContent className="sm:max-w-xl">
          <DialogTitle className="sr-only">A Worker’s Entitlements</DialogTitle>
          {open && <WorkerLedger key={open.id} worker={open} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** One Worker's Entitlements, each a sum set out line by line. */
function WorkerLedger({ worker }: { worker: Worker }) {
  const { policies, adjustments, types } = usePolicies();
  const [adjusting, setAdjusting] = useState<string | null>(null);
  const entitlements = entitlementsOf(policies, adjustments, types, worker);
  if (adjusting !== null) {
    return (
      <AdjustForm
        worker={worker}
        typeId={adjusting || undefined}
        onDone={() => setAdjusting(null)}
      />
    );
  }
  return (
    <div className="flex flex-col gap-4 text-sm">
      <div>
        <p className="text-base font-medium">{worker.name}’s Entitlements</p>
        <p className="text-muted-foreground">
          {entitlements[0]
            ? `Leave year ${fmtDate(entitlements[0].year.start)} – ${fmtDate(entitlements[0].year.end)}`
            : "No Type that counts in their Effective Policy."}
        </p>
      </div>
      {entitlements.map((entitlement) => (
        <Ledger
          key={entitlement.type.id}
          entitlement={entitlement}
          onAdjust={() => setAdjusting(entitlement.type.id)}
        />
      ))}
    </div>
  );
}

function Ledger({
  entitlement,
  onAdjust,
}: {
  entitlement: Entitlement;
  onAdjust: () => void;
}) {
  const line = "flex items-baseline justify-between gap-4 py-1";
  return (
    <div className="rounded-lg border p-3">
      <p className="mb-1 flex items-center justify-between gap-2 font-medium">
        <span className="flex items-center gap-2">
          <TypeDot typeId={entitlement.type.id} />
          {entitlement.type.name}
        </span>
        <Button variant="outline" size="sm" onClick={onAdjust}>
          Adjust
        </Button>
      </p>
      <p className={line}>
        <span>
          Allowance{" "}
          <span className="text-xs text-muted-foreground">
            from {policyName(entitlement.from)}
          </span>
        </span>
        <span className="tabular-nums">{entitlement.allowance}</span>
      </p>
      {entitlement.proRating && (
        <p className={line}>
          <span>
            Pro-rated{" "}
            <span className="text-xs text-muted-foreground">
              {entitlement.proRating}
            </span>
          </span>
          <span className="tabular-nums">
            {signed(entitlement.proRated - entitlement.allowance)}
          </span>
        </p>
      )}
      {entitlement.adjustments.map((adjustment) => (
        <p key={adjustment.id} className={line}>
          <span>
            Adjustment{" "}
            <span className="text-xs text-muted-foreground">
              “{adjustment.reason}”, {adjustment.by}, {fmtDate(adjustment.on)}
            </span>
          </span>
          <span className="tabular-nums">{signed(adjustment.days)}</span>
        </p>
      ))}
      <p className={cn(line, "border-t font-medium")}>
        <span>Entitlement</span>
        <span className="tabular-nums">{daysText(entitlement.total)}</span>
      </p>
    </div>
  );
}

/** The global Types: add one, Archive one. Their settings live in Policies. */
function Types() {
  const { types, policies, archiveType } = usePolicies();
  const [adding, setAdding] = useState(false);
  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <header className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Types</h2>
          <p className="text-sm text-muted-foreground">
            The same everywhere. A Policy decides whether a Type is offered and
            how.
          </p>
        </div>
        <Button size="sm" onClick={() => setAdding(true)}>
          Add a Type
        </Button>
      </header>
      {families.map((family) => (
        <div key={family}>
          <h3 className="mb-1 text-sm font-medium">{family}</h3>
          <ul className="divide-y text-sm">
            {types
              .filter((type) => type.family === family)
              .map((type) => {
                const offering = policies.filter(
                  (policy) =>
                    policy.entries[type.id] &&
                    policy.entries[type.id] !== "withdrawn",
                );
                return (
                  <li key={type.id} className="flex items-center gap-3 py-2">
                    <TypeDot typeId={type.id} />
                    <span
                      className={cn(
                        "w-48 font-medium",
                        type.archived && "text-muted-foreground",
                      )}
                    >
                      {type.name}
                      {type.archived && " (Archived)"}
                    </span>
                    <span className="flex-1 text-xs text-muted-foreground">
                      {offering.length > 0
                        ? `Set in ${offering.map(policyName).join(", ")}`
                        : "In no Policy"}
                    </span>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => archiveType(type.id, !type.archived)}
                    >
                      {type.archived ? "Restore" : "Archive"}
                    </Button>
                  </li>
                );
              })}
          </ul>
        </div>
      ))}
      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent>
          <DialogTitle className="sr-only">Add a Type</DialogTitle>
          <AddTypeForm onDone={() => setAdding(false)} />
        </DialogContent>
      </Dialog>
    </div>
  );
}
