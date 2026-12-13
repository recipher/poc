/**
 * PROTOTYPE (#662) variant C, "Types": Type first, and no Policy pages at
 * all. The Types are the list down the side, with the Leave year at its
 * head. A Type's page is a rule and its exceptions, read downwards:
 * "Everywhere", then "In France", then "For Acme Robotics in United
 * Kingdom", each saying how many Workers get it. The layers are only ever
 * met as exceptions. An Adjustment is NOT made in Policies: it's made on the
 * Worker's page in Team (#660), mocked here, where each balance opens to say
 * in a sentence how the Entitlement is made up.
 */
import { PlusIcon } from "@heroicons/react/16/solid";
import { ArrowLeftIcon } from "@heroicons/react/20/solid";
import { Button } from "@poc/ui/components/button";
import { Dialog, DialogContent, DialogTitle } from "@poc/ui/components/dialog";
import { cn } from "@poc/ui/lib/utils";
import { useState } from "react";

import {
  type Entitlement,
  type Family,
  type Policy,
  type Type,
  accountName,
  countries,
  daysText,
  entitlementsOf,
  fmtDate,
  kindOf,
  leaveYearText,
  policyName,
  resolveLeaveYear,
  settingsText,
  signed,
  stackOf,
  workerOf,
  workers,
  workersFrom,
} from "./model";
import {
  AddPolicyForm,
  AddTypeForm,
  AdjustForm,
  EntryEditor,
  LeaveYearForm,
  TypeDot,
  selectClass,
  usePolicies,
} from "./shared";

const families: Family[] = ["Leave", "Absence"];
const people = (n: number) => (n === 1 ? "1 Worker" : `${n} Workers`);
/** A layer, as an exception reads. */
const where = (policy: Policy) =>
  kindOf(policy) === "Default"
    ? "Everywhere"
    : kindOf(policy) === "Country"
      ? `In ${countries[policy.country!]}`
      : `For ${accountName(policy.accountId)} in ${countries[policy.country!]}`;
/** Default, then each Country with its Accounts under it. */
const ordered = (policies: Policy[]) => [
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

export default function VariantC() {
  const { types } = usePolicies();
  const [chosen, setChosen] = useState("annual");
  const [archived, setArchived] = useState(false);
  const [adding, setAdding] = useState(false);
  const type = types.find(({ id }) => id === chosen);
  const item = (id: string, label: React.ReactNode) => (
    <li key={id}>
      <button
        type="button"
        onClick={() => setChosen(id)}
        className={cn(
          "flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-sm hover:bg-muted/60",
          chosen === id && "bg-muted font-medium",
        )}
      >
        {label}
      </button>
    </li>
  );
  if (chosen === "team")
    return <TeamWorker onBack={() => setChosen("annual")} />;
  return (
    <main className="flex min-h-svh flex-1 flex-col gap-6 p-6 md:flex-row">
      <nav className="flex flex-col gap-3 md:w-72 md:shrink-0 md:border-r md:pr-6">
        <h1 className="text-2xl font-semibold">Policies</h1>
        <ul>{item("year", "Leave year")}</ul>
        {families.map((family) => (
          <div key={family}>
            <p className="px-2 pb-1 text-xs font-medium text-muted-foreground">
              {family}
            </p>
            <ul>
              {types
                .filter(
                  (type) =>
                    type.family === family && (archived || !type.archived),
                )
                .map((type) =>
                  item(
                    type.id,
                    <>
                      <TypeDot typeId={type.id} />
                      <span
                        className={cn(type.archived && "text-muted-foreground")}
                      >
                        {type.name}
                        {type.archived && " (Archived)"}
                      </span>
                    </>,
                  ),
                )}
            </ul>
          </div>
        ))}
        <Button
          variant="outline"
          size="sm"
          className="self-start"
          onClick={() => setAdding(true)}
        >
          <PlusIcon /> Add a Type
        </Button>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={archived}
            onChange={(event) => setArchived(event.target.checked)}
          />
          Show archived
        </label>
        <p className="mt-4 border-t pt-3 text-sm text-muted-foreground">
          One Worker’s Entitlement is adjusted on their page in Team.{" "}
          <button
            type="button"
            className="text-foreground underline"
            onClick={() => setChosen("team")}
          >
            See it there
          </button>
        </p>
      </nav>
      <section className="min-w-0 flex-1">
        {type ? <TypePage key={type.id} type={type} /> : <LeaveYearPage />}
      </section>
      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent>
          <DialogTitle className="sr-only">Add a Type</DialogTitle>
          <AddTypeForm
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

/** One rule in a Type's or the Leave year's list: where, what, for whom. */
function Rule({
  policy,
  what,
  count,
  struck,
  onEdit,
}: {
  policy: Policy;
  what: string;
  count?: number;
  struck?: boolean;
  onEdit: () => void;
}) {
  return (
    <li
      className={cn(
        "flex flex-wrap items-baseline gap-x-4 gap-y-1 py-3",
        kindOf(policy) === "Account" && "pl-8",
        kindOf(policy) === "Country" && "pl-4",
      )}
    >
      <span className="w-64 font-medium">
        {kindOf(policy) !== "Default" && (
          <span className="font-normal text-muted-foreground">except </span>
        )}
        {kindOf(policy) === "Default"
          ? where(policy)
          : where(policy).replace(/^./, (letter) => letter.toLowerCase())}
      </span>
      <span className={cn("flex-1", struck && "text-muted-foreground")}>
        {what}
      </span>
      {count !== undefined && (
        <span className="text-xs text-muted-foreground">{people(count)}</span>
      )}
      <Button variant="ghost" size="sm" onClick={onEdit}>
        Edit
      </Button>
    </li>
  );
}

/** Picks where an exception goes, making its Policy if there isn't one. */
function AddException({ onPick }: { onPick: (policyId: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        variant="outline"
        size="sm"
        className="self-start"
        onClick={() => setOpen(true)}
      >
        <PlusIcon /> Add an exception
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogTitle className="sr-only">Add an exception</DialogTitle>
          <AddPolicyForm
            onDone={(id) => {
              setOpen(false);
              if (id) onPick(id);
            }}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}

function TypePage({ type }: { type: Type }) {
  const { policies, policyOf, archiveType } = usePolicies();
  const [editing, setEditing] = useState<string | null>(null);
  const rules = ordered(policies).filter((policy) => policy.entries[type.id]);
  const byDefault = policyOf("default")!;
  const edited = editing ? policyOf(editing) : undefined;
  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <header className="flex items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <TypeDot typeId={type.id} />
            {type.name}
            {type.archived && (
              <span className="text-sm font-normal text-muted-foreground">
                Archived
              </span>
            )}
          </h2>
          <p className="text-sm text-muted-foreground">
            {type.family === "Leave"
              ? "Leave: planned and asked for."
              : "Absence: reported, and seen only by a Worker’s Approvers."}{" "}
            {type.archived &&
              "It can’t be chosen for new time off, and stays on what already uses it."}
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => archiveType(type.id, !type.archived)}
        >
          {type.archived ? "Restore" : "Archive"}
        </Button>
      </header>

      <ul className="divide-y text-sm">
        {!byDefault.entries[type.id] && (
          <li className="flex flex-wrap items-baseline gap-x-4 py-3">
            <span className="w-64 font-medium">Everywhere</span>
            <span className="flex-1 text-muted-foreground">Not offered</span>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setEditing("default")}
            >
              Offer everywhere
            </Button>
          </li>
        )}
        {rules.map((policy) => {
          const entry = policy.entries[type.id]!;
          return (
            <Rule
              key={policy.id}
              policy={policy}
              what={entry === "withdrawn" ? "Not offered" : settingsText(entry)}
              struck={entry === "withdrawn"}
              count={
                entry === "withdrawn"
                  ? undefined
                  : workersFrom(policies, policy, type.id).length
              }
              onEdit={() => setEditing(policy.id)}
            />
          );
        })}
      </ul>
      <AddException onPick={setEditing} />
      <p className="text-xs text-muted-foreground">
        The most particular rule wins for each Worker, by their own Country and
        their Account. An exception replaces all of the settings.
      </p>

      <Dialog open={edited !== undefined} onOpenChange={() => setEditing(null)}>
        <DialogContent className="sm:max-w-xl">
          <DialogTitle className="sr-only">Edit a Type’s settings</DialogTitle>
          {edited && (
            <EntryEditor
              policy={edited}
              type={type}
              onDone={() => setEditing(null)}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function LeaveYearPage() {
  const { policies, policyOf } = usePolicies();
  const [editing, setEditing] = useState<string | null>(null);
  const edited = editing ? policyOf(editing) : undefined;
  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <header>
        <h2 className="text-lg font-semibold">Leave year</h2>
        <p className="text-sm text-muted-foreground">
          When a Worker’s Entitlements begin again, for every Type at once.
        </p>
      </header>
      <ul className="divide-y text-sm">
        {ordered(policies)
          .filter((policy) => policy.leaveYear)
          .map((policy) => (
            <Rule
              key={policy.id}
              policy={policy}
              what={`Starts ${leaveYearText(policy.leaveYear!)}`}
              count={
                workers.filter(
                  (worker) =>
                    resolveLeaveYear(
                      stackOf(policies, worker.country, worker.accountId),
                    ).from.id === policy.id,
                ).length
              }
              onEdit={() => setEditing(policy.id)}
            />
          ))}
      </ul>
      <AddException onPick={setEditing} />
      <Dialog open={edited !== undefined} onOpenChange={() => setEditing(null)}>
        <DialogContent className="sm:max-w-xl">
          <DialogTitle>
            {edited &&
              `Leave year, ${where(edited).replace(/^./, (letter) => letter.toLowerCase())}`}
          </DialogTitle>
          {edited && (
            <LeaveYearForm policy={edited} onDone={() => setEditing(null)} />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

/**
 * Team's Worker page (#660), cut down to its header and balances, with what
 * an Administrator gets added: "Adjust" on a balance, and each balance
 * opening to how its Entitlement is made up, which the Worker and their
 * Approvers read too.
 */
function TeamWorker({ onBack }: { onBack: () => void }) {
  const { policies, adjustments, types } = usePolicies();
  const [workerId, setWorkerId] = useState("amara");
  const [adjusting, setAdjusting] = useState<string | null>(null);
  const worker = workerOf(workerId);
  const entitlements = entitlementsOf(policies, adjustments, types, worker);
  return (
    <main className="flex min-h-svh flex-1 flex-col gap-6 p-6">
      <p className="rounded-md bg-amber-500/15 px-3 py-2 text-sm">
        This is <strong>Team</strong>, not Policies: a Worker’s page as an
        Administrator has it. Calendar and requests left out.{" "}
        <button type="button" className="underline" onClick={onBack}>
          Back to Policies
        </button>
        <select
          aria-label="Worker"
          className={cn(selectClass, "ml-3 h-7")}
          value={workerId}
          onChange={(event) => setWorkerId(event.target.value)}
        >
          {workers.map((worker) => (
            <option key={worker.id} value={worker.id}>
              {worker.name}
            </option>
          ))}
        </select>
      </p>
      <header>
        <h2 className="flex items-center gap-1 text-lg font-semibold">
          <ArrowLeftIcon className="size-5 text-muted-foreground" />
          {worker.name}
        </h2>
        <p className="text-sm text-muted-foreground">
          {worker.role} · {accountName(worker.accountId)} ·{" "}
          {countries[worker.country]}
          {entitlements[0] &&
            ` · leave year ${fmtDate(entitlements[0].year.start)} – ${fmtDate(entitlements[0].year.end)}`}
        </p>
      </header>
      <div className="flex flex-wrap items-start gap-4">
        {entitlements.map((entitlement) => (
          <Makeup
            key={entitlement.type.id}
            entitlement={entitlement}
            onAdjust={() => setAdjusting(entitlement.type.id)}
          />
        ))}
        {entitlements.length === 0 && (
          <p className="text-sm text-muted-foreground">
            Nothing in their Effective Policy counts against an Entitlement.
          </p>
        )}
      </div>
      <Dialog open={adjusting !== null} onOpenChange={() => setAdjusting(null)}>
        <DialogContent className="sm:max-w-xl">
          <DialogTitle className="sr-only">Adjust an Entitlement</DialogTitle>
          {adjusting && (
            <AdjustForm
              worker={worker}
              typeId={adjusting}
              onDone={() => setAdjusting(null)}
            />
          )}
        </DialogContent>
      </Dialog>
    </main>
  );
}

/** A balance that opens to say, in sentences, how its Entitlement is made up. */
function Makeup({
  entitlement,
  onAdjust,
}: {
  entitlement: Entitlement;
  onAdjust: () => void;
}) {
  return (
    <details className="w-80 rounded-lg border p-3 text-sm" open>
      <summary className="flex cursor-pointer items-baseline justify-between gap-2">
        <span className="flex items-center gap-2 font-medium">
          <TypeDot typeId={entitlement.type.id} />
          {entitlement.type.name}
        </span>
        <span>
          <strong className="font-semibold">{entitlement.total}</strong>
          <span className="text-muted-foreground"> days’ Entitlement</span>
        </span>
      </summary>
      <div className="mt-2 flex flex-col gap-1.5 text-muted-foreground">
        <p>
          {entitlement.allowance === 0
            ? "No Allowance: only what’s been added."
            : `${daysText(entitlement.allowance)} a year${
                entitlement.proRating
                  ? `, ${entitlement.proRated} for the part of this Leave year they’re here (${entitlement.proRating}).`
                  : "."
              }`}
        </p>
        {entitlement.adjustments.map((adjustment) => (
          <p key={adjustment.id}>
            <span className="font-medium text-foreground">
              {signed(adjustment.days)}
            </span>{" "}
            “{adjustment.reason}”, {adjustment.by}, {fmtDate(adjustment.on)}
          </p>
        ))}
        <Button
          variant="outline"
          size="sm"
          className="mt-1 self-start"
          onClick={onAdjust}
        >
          Adjust
        </Button>
        <p className="text-xs">
          From {policyName(entitlement.from)}’s Policy. Only an Administrator
          sees Adjust.
        </p>
      </div>
    </details>
  );
}
