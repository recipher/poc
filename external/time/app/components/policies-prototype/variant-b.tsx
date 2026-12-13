/**
 * PROTOTYPE (#662) variant B, "Grid": everything at once. Types run down,
 * Policies run across (Default, each Country, each Account in it), and each
 * cell is what that Type comes to at that layer: bold where the layer sets
 * it, faint where it comes from the left, struck where withdrawn, a dash
 * where not offered. Clicking a cell edits it. Types are the rows
 * themselves: added and Archived in place. A second tab, Entitlements, is
 * Workers by the Types that count, each cell the Entitlement and how it's
 * made up, and an Adjustment is made THERE, in Policies, by clicking a cell.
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
  type Worker,
  aboveOf,
  accountName,
  allowanceText,
  approvalText,
  backdatingText,
  countries,
  entitlementOf,
  fmtDate,
  kindOf,
  leaveYearText,
  leaveYearsOf,
  policyName,
  resolve,
  resolveLeaveYear,
  signed,
  workerOf,
  workers,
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
type Tab = "Policies" | "Entitlements";

export default function VariantB() {
  const [tab, setTab] = useState<Tab>("Policies");
  return (
    <main className="flex min-h-svh flex-1 flex-col gap-4 p-6">
      <header className="flex items-end gap-6 border-b">
        <h1 className="pb-2 text-2xl font-semibold">Policies</h1>
        {(["Policies", "Entitlements"] as const).map((name) => (
          <button
            key={name}
            type="button"
            onClick={() => setTab(name)}
            className={cn(
              "-mb-px border-b-2 px-1 pb-2 text-sm",
              tab === name
                ? "border-primary font-medium"
                : "border-transparent text-muted-foreground",
            )}
          >
            {name === "Policies" ? "Types by Policy" : name}
          </button>
        ))}
      </header>
      {tab === "Policies" ? <Grid /> : <Entitlements />}
    </main>
  );
}

function Grid() {
  const { policies, types, archiveType } = usePolicies();
  const [cell, setCell] = useState<{ policy: Policy; type: Type } | null>(null);
  const [year, setYear] = useState<Policy | null>(null);
  const [adding, setAdding] = useState<"policy" | "type" | null>(null);
  const [archived, setArchived] = useState(false);
  // Default, then each Country with its Accounts beside it.
  const columns = [
    ...policies.filter((policy) => kindOf(policy) === "Default"),
    ...policies
      .filter((policy) => kindOf(policy) === "Country")
      .flatMap((country) => [
        country,
        ...policies.filter(
          (policy) =>
            kindOf(policy) === "Account" && policy.country === country.country,
        ),
      ]),
  ];
  const cellClass =
    "block h-full w-full rounded px-2 py-1.5 text-left hover:bg-muted";
  return (
    <div className="flex flex-col gap-3">
      <div className="overflow-x-auto">
        <table className="border-separate border-spacing-0 text-sm">
          <thead>
            <tr>
              <th className="sticky left-0 z-10 w-48 min-w-48 bg-background" />
              {columns.map((policy) => (
                <th
                  key={policy.id}
                  className={cn(
                    "w-44 min-w-44 border-b px-2 pb-2 text-left align-bottom font-medium",
                    kindOf(policy) !== "Account" && "border-l",
                  )}
                >
                  {kindOf(policy) === "Account" ? (
                    <>
                      <span className="block text-xs font-normal text-muted-foreground">
                        {countries[policy.country!]}, for
                      </span>
                      {accountName(policy.accountId)}
                    </>
                  ) : (
                    policyName(policy)
                  )}
                  <span className="block text-xs font-normal text-muted-foreground">
                    {workersUnder(policy).length} Workers
                  </span>
                </th>
              ))}
              <th className="border-b border-l px-2 pb-2 align-bottom">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setAdding("policy")}
                >
                  <PlusIcon /> Policy
                </Button>
              </th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th className="sticky left-0 z-10 border-b bg-background py-2 pr-3 text-left font-medium">
                Leave year starts
              </th>
              {columns.map((policy) => {
                const resolved = resolveLeaveYear([
                  ...aboveOf(policies, policy),
                  policy,
                ]);
                return (
                  <td
                    key={policy.id}
                    className={cn(
                      "border-b p-0.5",
                      kindOf(policy) !== "Account" && "border-l",
                    )}
                  >
                    <button
                      type="button"
                      className={cn(
                        cellClass,
                        policy.leaveYear
                          ? "font-medium"
                          : "text-muted-foreground/70",
                      )}
                      onClick={() => setYear(policy)}
                    >
                      {leaveYearText(resolved.leaveYear)}
                    </button>
                  </td>
                );
              })}
              <td className="border-b border-l" />
            </tr>
            {families.map((family) => [
              <tr key={family}>
                <th
                  colSpan={columns.length + 2}
                  className="sticky left-0 pt-4 pb-1 text-left text-xs font-medium text-muted-foreground"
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
                    <th className="sticky left-0 z-10 border-b bg-background py-2 pr-3 text-left font-medium">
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
                    {columns.map((policy) => {
                      const own = policy.entries[type.id];
                      const resolved = resolve(
                        [...aboveOf(policies, policy), policy],
                        type.id,
                      );
                      return (
                        <td
                          key={policy.id}
                          className={cn(
                            "border-b p-0.5 align-top",
                            kindOf(policy) !== "Account" && "border-l",
                          )}
                        >
                          <button
                            type="button"
                            className={cn(
                              cellClass,
                              !own && "text-muted-foreground/70",
                              own && "bg-primary/5",
                            )}
                            onClick={() => setCell({ policy, type })}
                          >
                            {resolved ? (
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
                                  {approvalText(resolved.settings)}
                                </span>
                                <span className="block text-xs">
                                  {backdatingText(resolved.settings)}
                                </span>
                              </>
                            ) : own === "withdrawn" ? (
                              <span className="font-medium line-through">
                                Withdrawn
                              </span>
                            ) : (
                              "–"
                            )}
                          </button>
                        </td>
                      );
                    })}
                    <td className="border-b border-l" />
                  </tr>
                )),
            ])}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center gap-4 text-sm">
        <Button variant="outline" size="sm" onClick={() => setAdding("type")}>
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
          <strong className="rounded bg-primary/5 px-1 text-foreground">
            Bold
          </strong>{" "}
          is set in that Policy; faint comes from the Policy it sits on; “–”
          isn’t offered. Click any cell to change it.
        </span>
      </div>

      <Dialog open={cell !== null} onOpenChange={() => setCell(null)}>
        <DialogContent className="sm:max-w-xl">
          <DialogTitle className="sr-only">Edit a Type’s settings</DialogTitle>
          {cell && <EntryEditor {...cell} onDone={() => setCell(null)} />}
        </DialogContent>
      </Dialog>
      <Dialog open={year !== null} onOpenChange={() => setYear(null)}>
        <DialogContent className="sm:max-w-xl">
          <DialogTitle>
            {year && `Leave year in ${policyName(year)}`}
          </DialogTitle>
          {year && <LeaveYearForm policy={year} onDone={() => setYear(null)} />}
        </DialogContent>
      </Dialog>
      <Dialog open={adding !== null} onOpenChange={() => setAdding(null)}>
        <DialogContent>
          <DialogTitle className="sr-only">Add</DialogTitle>
          {adding === "policy" && (
            <AddPolicyForm onDone={() => setAdding(null)} />
          )}
          {adding === "type" && <AddTypeForm onDone={() => setAdding(null)} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Workers by the Types that count: each cell an Entitlement, adjusted there. */
export function Entitlements({ initialQ = "" }: { initialQ?: string }) {
  const { policies, adjustments, types, typeOf } = usePolicies();
  const [q, setQ] = useState(initialQ);
  const [cell, setCell] = useState<{ worker: Worker; typeId: string } | null>(
    null,
  );
  const of = (worker: Worker, type: Type) =>
    entitlementOf(policies, adjustments, worker, type);
  const counted = types.filter((type) =>
    workers.some((worker) => of(worker, type)),
  );
  const shown = workers.filter((worker) =>
    `${worker.name} ${accountName(worker.accountId)} ${countries[worker.country]}`
      .toLowerCase()
      .includes(q.trim().toLowerCase()),
  );
  return (
    <div className="flex flex-col gap-4">
      <Input
        type="search"
        placeholder="Search by name, account or country"
        className="max-w-sm"
        value={q}
        onChange={(event) => setQ(event.target.value)}
      />
      <table className="max-w-5xl text-sm">
        <thead>
          <tr className="border-b text-left">
            <th className="py-2 pr-4 font-medium">Worker</th>
            <th className="py-2 pr-4 font-medium">Leave year</th>
            {counted.map((type) => (
              <th key={type.id} className="py-2 pr-4 font-medium">
                <span className="flex items-center gap-1.5">
                  <TypeDot typeId={type.id} className="size-2" />
                  {type.name}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y">
          {shown.map((worker) => {
            const year = leaveYearsOf(policies, worker)[0]!;
            return (
              <tr key={worker.id}>
                <td className="py-2 pr-4">
                  <span className="block font-medium">{worker.name}</span>
                  <span className="block text-xs text-muted-foreground">
                    {accountName(worker.accountId)} ·{" "}
                    {countries[worker.country]}
                  </span>
                </td>
                <td className="py-2 pr-4 text-xs text-muted-foreground">
                  {fmtDate(year.start)} –<br />
                  {fmtDate(year.end)}
                </td>
                {counted.map((type) => {
                  const entitlement = of(worker, type);
                  if (!entitlement) {
                    return (
                      <td
                        key={type.id}
                        className="py-2 pr-4 text-muted-foreground"
                      >
                        –
                      </td>
                    );
                  }
                  const plain =
                    !entitlement.proRating &&
                    entitlement.adjustments.length === 0;
                  return (
                    <td key={type.id} className="p-0.5 pr-4 align-top">
                      <button
                        type="button"
                        className="block w-full rounded px-2 py-1.5 text-left hover:bg-muted"
                        title={[
                          entitlement.proRating &&
                            `Pro-rated: ${entitlement.proRating}`,
                          ...entitlement.adjustments.map(
                            (adjustment) =>
                              `${signed(adjustment.days)}: ${adjustment.reason} (${adjustment.by}, ${fmtDate(adjustment.on)})`,
                          ),
                        ]
                          .filter(Boolean)
                          .join("\n")}
                        onClick={() => setCell({ worker, typeId: type.id })}
                      >
                        <span className="block font-medium tabular-nums">
                          {entitlement.total}
                        </span>
                        {!plain && (
                          <span className="block text-xs text-muted-foreground tabular-nums">
                            {entitlement.allowance}
                            {entitlement.proRating &&
                              ` → ${entitlement.proRated} pro-rated`}
                            {entitlement.adjustments.map(
                              ({ days }) => ` ${signed(days)}`,
                            )}
                          </span>
                        )}
                      </button>
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="text-xs text-muted-foreground">
        Each Worker’s Entitlement for the Leave year they’re in. Click one to
        adjust it; hover for why it differs from the Allowance.
      </p>

      <div>
        <h2 className="mb-1 text-sm font-medium">Adjustments made</h2>
        <ul className="max-w-3xl divide-y text-sm">
          {[...adjustments].reverse().map((adjustment) => (
            <li key={adjustment.id} className="flex items-baseline gap-3 py-2">
              <span className="w-12 font-medium tabular-nums">
                {signed(adjustment.days)}
              </span>
              <span className="flex-1">
                {workerOf(adjustment.workerId).name},{" "}
                {typeOf(adjustment.typeId).name}, Leave year from{" "}
                {fmtDate(adjustment.anchor)}
                <span className="block text-xs text-muted-foreground">
                  “{adjustment.reason}”, {adjustment.by},{" "}
                  {fmtDate(adjustment.on)}
                </span>
              </span>
            </li>
          ))}
        </ul>
      </div>

      <Dialog open={cell !== null} onOpenChange={() => setCell(null)}>
        <DialogContent className="sm:max-w-xl">
          <DialogTitle className="sr-only">Adjust an Entitlement</DialogTitle>
          {cell && <AdjustForm {...cell} onDone={() => setCell(null)} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}
