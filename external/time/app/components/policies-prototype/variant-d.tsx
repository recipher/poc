/**
 * PROTOTYPE (#662) variant D, "Stack": A's list with B's grid, cut down so
 * it can't sprawl. The Policies are a searchable list down the side, grouped
 * by Country. A Policy's page is a grid of its own stack only: Default, its
 * Country, itself, three columns at most however many Policies there are.
 * Each cell is what the Type comes to at that layer: bold where the layer
 * sets it, faint where it comes from the left. Only the Policy's own column
 * is edited here; a column's heading opens that Policy. Types are the rows,
 * added and Archived in place. B's Entitlements is a second tab beside
 * Policies: Workers by the Types that count, where an Adjustment is made;
 * a Worker's name under a Policy opens it there.
 */
import { PlusIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { Dialog, DialogContent, DialogTitle } from "@poc/ui/components/dialog";
import { Input } from "@poc/ui/components/input";
import { cn } from "@poc/ui/lib/utils";
import { useState } from "react";

import {
  type Family,
  type Policy,
  type Type,
  aboveOf,
  accountName,
  allowanceText,
  approvalText,
  backdatingText,
  countries,
  entitlementsOf,
  kindOf,
  leaveYearText,
  policyName,
  resolve,
  resolveLeaveYear,
  stackOf,
  workersUnder,
} from "./model";
import { Entitlements } from "./variant-b";
import {
  AddPolicyForm,
  AddTypeForm,
  EntryEditor,
  LeaveYearForm,
  TypeDot,
  usePolicies,
} from "./shared";

const families: Family[] = ["Leave", "Absence"];

export default function VariantD() {
  const [tab, setTab] = useState<"Policies" | "Entitlements">("Policies");
  const [find, setFind] = useState("");
  return (
    <div className="flex min-h-svh flex-1 flex-col">
      <header className="flex items-end gap-6 border-b px-6 pt-6">
        <h1 className="pb-2 text-2xl font-semibold">Policies</h1>
        {(["Policies", "Entitlements"] as const).map((name) => (
          <button
            key={name}
            type="button"
            onClick={() => {
              setFind("");
              setTab(name);
            }}
            className={cn(
              "-mb-px border-b-2 px-1 pb-2 text-sm",
              tab === name
                ? "border-primary font-medium"
                : "border-transparent text-muted-foreground",
            )}
          >
            {name}
          </button>
        ))}
      </header>
      {tab === "Policies" ? (
        <PoliciesTab
          onWorker={(name) => {
            setFind(name);
            setTab("Entitlements");
          }}
        />
      ) : (
        <div className="p-6">
          <Entitlements key={find} initialQ={find} />
        </div>
      )}
    </div>
  );
}

function PoliciesTab({ onWorker }: { onWorker: (name: string) => void }) {
  const { policies, policyOf } = usePolicies();
  const [chosen, setChosen] = useState("acme:GB");
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const policy = policyOf(chosen) ?? policyOf("default")!;
  const matches = (target: Policy) =>
    policyName(target).toLowerCase().includes(q.trim().toLowerCase());
  const item = (target: Policy, indent = false) => (
    <li key={target.id}>
      <button
        type="button"
        onClick={() => setChosen(target.id)}
        className={cn(
          "flex w-full items-center justify-between gap-2 rounded-md px-2 py-2 text-left text-sm hover:bg-muted/60",
          indent && "pl-6",
          policy.id === target.id && "bg-muted font-medium",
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
    <main className="flex flex-1 flex-col gap-6 p-6 md:flex-row">
      <nav className="flex flex-col gap-3 md:w-72 md:shrink-0 md:border-r md:pr-6">
        <Input
          type="search"
          placeholder="Search by country or account"
          value={q}
          onChange={(event) => setQ(event.target.value)}
        />
        <ul>
          {matches(policyOf("default")!) && item(policyOf("default")!)}
          {policies
            .filter((target) => kindOf(target) === "Country")
            .map((country) => {
              const accounts = policies.filter(
                (target) =>
                  kindOf(target) === "Account" &&
                  target.country === country.country &&
                  matches(target),
              );
              // A Country stays while any of its Accounts matches.
              if (!matches(country) && accounts.length === 0) return null;
              return [
                item(country),
                ...accounts.map((account) => item(account, true)),
              ];
            })}
        </ul>
        <Button
          variant="outline"
          size="sm"
          className="self-start"
          onClick={() => setAdding(true)}
        >
          <PlusIcon /> Add a Policy
        </Button>
      </nav>
      <section className="min-w-0 flex-1">
        <PolicyPage
          key={policy.id}
          policy={policy}
          onOpen={setChosen}
          onWorker={onWorker}
        />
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

function PolicyPage({
  policy,
  onOpen,
  onWorker,
}: {
  policy: Policy;
  onOpen: (policyId: string) => void;
  onWorker: (name: string) => void;
}) {
  const { policies, adjustments, types, archiveType } = usePolicies();
  const [editing, setEditing] = useState<Type | null>(null);
  const [year, setYear] = useState(false);
  const [addingType, setAddingType] = useState(false);
  const [archived, setArchived] = useState(false);
  const stack = [...aboveOf(policies, policy), policy];
  const under = workersUnder(policy);
  const below = policies.filter(
    (target) =>
      kindOf(policy) === "Country" &&
      kindOf(target) === "Account" &&
      target.country === policy.country,
  );
  const column = (layer: Policy) =>
    layer.id === policy.id ? "bg-primary/5" : "";
  return (
    <div className="flex flex-col gap-6">
      <header>
        <h2 className="text-lg font-semibold">{policyName(policy)}</h2>
        <p className="text-sm text-muted-foreground">
          {under.length === 1 ? "1 Worker" : `${under.length} Workers`}.{" "}
          {kindOf(policy) === "Default"
            ? "Every Worker starts from this."
            : "Read left to right: each column is what a Type comes to once that Policy has had its say."}
        </p>
      </header>

      <table className="w-full max-w-4xl border-separate border-spacing-0 text-sm">
        <thead>
          <tr>
            <th className="w-48" />
            {stack.map((layer) => (
              <th
                key={layer.id}
                className={cn(
                  "border-b border-l px-3 py-2 text-left align-bottom font-medium",
                  column(layer),
                )}
              >
                {layer.id === policy.id ? (
                  <>
                    {policyName(layer)}
                    <span className="block text-xs font-normal text-muted-foreground">
                      This Policy: click a cell to change it
                    </span>
                  </>
                ) : (
                  <button
                    type="button"
                    className="text-left hover:underline"
                    onClick={() => onOpen(layer.id)}
                  >
                    {policyName(layer)}
                    <span className="block text-xs font-normal text-muted-foreground">
                      Open to change
                    </span>
                  </button>
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            <th className="border-b py-2 pr-3 text-left font-medium">
              Leave year starts
            </th>
            {stack.map((layer, index) => {
              const text = leaveYearText(
                resolveLeaveYear(stack.slice(0, index + 1)).leaveYear,
              );
              const cell = cn(
                "block w-full rounded px-2 py-1.5 text-left",
                layer.leaveYear ? "font-medium" : "text-muted-foreground/70",
              );
              return (
                <td
                  key={layer.id}
                  className={cn("border-b border-l p-0.5", column(layer))}
                >
                  {layer.id === policy.id ? (
                    <button
                      type="button"
                      className={cn(cell, "hover:bg-muted")}
                      onClick={() => setYear(true)}
                    >
                      {text}
                    </button>
                  ) : (
                    <span className={cell}>{text}</span>
                  )}
                </td>
              );
            })}
          </tr>
          {families.map((family) => [
            <tr key={family}>
              <th
                colSpan={stack.length + 1}
                className="pt-4 pb-1 text-left text-xs font-medium text-muted-foreground"
              >
                {family}
              </th>
            </tr>,
            ...types
              .filter(
                (type) =>
                  type.family === family && (archived || !type.archived),
              )
              .map((type) => (
                <tr key={type.id} className="group">
                  <th className="border-b py-2 pr-3 text-left align-top font-medium">
                    <span className="flex items-center gap-2">
                      <TypeDot typeId={type.id} />
                      <span
                        className={cn(
                          "flex-1",
                          type.archived && "text-muted-foreground",
                        )}
                      >
                        {type.name}
                        {type.archived && " (Archived)"}
                      </span>
                      <button
                        type="button"
                        className="text-xs font-normal text-muted-foreground opacity-0 group-hover:opacity-100 hover:underline"
                        onClick={() => archiveType(type.id, !type.archived)}
                      >
                        {type.archived ? "Restore" : "Archive"}
                      </button>
                    </span>
                  </th>
                  {stack.map((layer, index) => {
                    const own = layer.entries[type.id];
                    const resolved = resolve(
                      stack.slice(0, index + 1),
                      type.id,
                    );
                    const cell = cn(
                      "block h-full w-full rounded px-2 py-1.5 text-left",
                      !own && "text-muted-foreground/70",
                    );
                    const content = resolved ? (
                      <>
                        <span
                          className={cn(
                            "block",
                            own && "font-medium text-foreground",
                          )}
                        >
                          {allowanceText(resolved.settings)}
                        </span>
                        <span className="block text-xs">
                          {approvalText(resolved.settings)} ·{" "}
                          {backdatingText(resolved.settings).toLowerCase()}
                        </span>
                      </>
                    ) : own === "withdrawn" ? (
                      <span className="font-medium line-through">
                        Withdrawn
                      </span>
                    ) : (
                      "–"
                    );
                    return (
                      <td
                        key={layer.id}
                        className={cn(
                          "border-b border-l p-0.5 align-top",
                          column(layer),
                        )}
                      >
                        {layer.id === policy.id ? (
                          <button
                            type="button"
                            className={cn(cell, "hover:bg-muted")}
                            onClick={() => setEditing(type)}
                          >
                            {content}
                          </button>
                        ) : (
                          <span className={cell}>{content}</span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              )),
          ])}
        </tbody>
      </table>
      <div className="flex flex-wrap items-center gap-4 text-sm">
        <Button variant="outline" size="sm" onClick={() => setAddingType(true)}>
          <PlusIcon /> Type
        </Button>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={archived}
            onChange={(event) => setArchived(event.target.checked)}
          />
          Show archived Types
        </label>
        <span className="text-xs text-muted-foreground">
          <strong className="text-foreground">Bold</strong> is set in that
          Policy; faint comes from the left; “–” isn’t offered.
        </span>
      </div>

      {below.length > 0 && (
        <div>
          <h3 className="mb-1 text-sm font-medium">
            Accounts with a Policy of their own here
          </h3>
          <p className="flex flex-wrap gap-2">
            {below.map((account) => (
              <Button
                key={account.id}
                variant="outline"
                size="sm"
                onClick={() => onOpen(account.id)}
              >
                {accountName(account.accountId)}
              </Button>
            ))}
          </p>
        </div>
      )}

      <div>
        <h3 className="mb-1 text-sm font-medium">Workers under this Policy</h3>
        <p className="mb-1 text-xs text-muted-foreground">
          Their Entitlements this Leave year. A name opens them in Entitlements,
          where one is adjusted.
        </p>
        {under.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nobody yet.</p>
        ) : (
          <ul className="max-w-4xl divide-y text-sm">
            {under.map((worker) => {
              const last = stackOf(
                policies,
                worker.country,
                worker.accountId,
              ).at(-1)!;
              return (
                <li
                  key={worker.id}
                  className="flex flex-wrap items-baseline gap-x-4 gap-y-1 py-2"
                >
                  <button
                    type="button"
                    className="w-40 text-left font-medium hover:underline"
                    title="Their Entitlements"
                    onClick={() => onWorker(worker.name)}
                  >
                    {worker.name}
                  </button>
                  <span className="w-64 text-xs text-muted-foreground">
                    {accountName(worker.accountId)} ·{" "}
                    {countries[worker.country]}
                    {last.id !== policy.id && ` · then ${policyName(last)}`}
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
                      </span>
                    ),
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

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
      <Dialog open={year} onOpenChange={setYear}>
        <DialogContent className="sm:max-w-xl">
          <DialogTitle>Leave year in {policyName(policy)}</DialogTitle>
          <LeaveYearForm policy={policy} onDone={() => setYear(false)} />
        </DialogContent>
      </Dialog>
      <Dialog open={addingType} onOpenChange={setAddingType}>
        <DialogContent>
          <DialogTitle className="sr-only">Add a Type</DialogTitle>
          <AddTypeForm onDone={() => setAddingType(false)} />
        </DialogContent>
      </Dialog>
    </div>
  );
}
