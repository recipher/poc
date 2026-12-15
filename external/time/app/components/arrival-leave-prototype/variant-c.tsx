/**
 * PROTOTYPE, throwaway (#803). C: a plan. Leave for an Arrival is laid out
 * all at once in a sheet, a row a Block of any Type, with a running total
 * beside it, and sent together. The page keeps one quiet line an Arrival.
 * The Approver decides the plan as one, or row by row.
 */
import { PlusIcon, XMarkIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@poc/ui/components/sheet";
import { useState } from "react";

import { shortDayText } from "../../lib/days";
import { HostPage } from "./host";
import {
  amountText,
  type Arrival,
  arrivalText,
  arrivalTypes,
  type Asked,
  judge,
  type Leave,
  outsideWindow,
  shown,
  standingOf,
  typeOf,
  windowOf,
  worker,
} from "./model";
import {
  ActualDate,
  amber,
  ArrivalFields,
  DecideButtons,
  Dot,
  emptyArrival,
  JudgedLines,
  LeftBar,
  LeftText,
  muted,
  SpanFields,
  WhichArrival,
  WhoSees,
} from "./parts";
import { newId, useStore } from "./store";

type Row = Asked & { key: number };
/** The rows before `index`, as Leave, so each is judged after the last. */
const asLeave = (rows: readonly Row[], arrivalId: string): Leave[] =>
  rows
    .filter((r) => r.firstDay && r.lastDay)
    .map((r) => ({ ...r, id: String(r.key), arrivalId, state: "requested" }));

function Plan({ approver, onDone }: { approver: boolean; onDone: () => void }) {
  const { arrivals, leave, today, add } = useStore();
  const [which, setWhich] = useState(arrivals.at(-1)?.id ?? newId);
  const [fresh, setFresh] = useState(emptyArrival);
  const [rows, setRows] = useState<Row[]>([
    { key: 0, typeId: "maternity", firstDay: "", lastDay: "" },
  ]);
  const isNew = which === newId;
  const arrival: Arrival = isNew
    ? { ...fresh, id: newId }
    : arrivals.find((a) => a.id === which)!;
  const set = (key: number, to: Partial<Row>) =>
    setRows((all) => all.map((r) => (r.key === key ? { ...r, ...to } : r)));
  const judged = rows.map((row, index) =>
    arrival.expected && row.firstDay && row.lastDay
      ? judge(
          arrival,
          row,
          [...leave, ...asLeave(rows.slice(0, index), arrival.id)],
          today,
        )
      : undefined,
  );
  const planned = [...leave, ...asLeave(rows, arrival.id)];
  const types = arrivalTypes.filter(
    (t) => standingOf(arrival, t, planned).length > 0,
  );
  return (
    <div className="flex flex-col gap-6 overflow-y-auto p-4 pt-0">
      <section className="flex flex-col gap-3">
        {arrivals.length > 0 && (
          <WhichArrival value={which} onChange={setWhich} />
        )}
        {isNew && (
          <>
            <ArrivalFields value={fresh} onChange={setFresh} />
            <WhoSees approver={approver} />
          </>
        )}
      </section>
      <section className="flex flex-col gap-3">
        <h3 className="text-sm font-medium">The leave</h3>
        {rows.map((row, index) => {
          const type = typeOf(row.typeId);
          const window = arrival.expected ? windowOf(arrival, type) : undefined;
          const result = judged[index];
          return (
            <div
              key={row.key}
              className="flex flex-col gap-3 rounded-md border p-3"
            >
              <div className="flex items-center gap-2">
                <Select
                  value={row.typeId}
                  onValueChange={(typeId) => set(row.key, { typeId })}
                >
                  <SelectTrigger className="flex-1" aria-label="Type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {arrivalTypes.map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {rows.length > 1 && (
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label="Remove"
                    onClick={() =>
                      setRows((all) => all.filter((r) => r.key !== row.key))
                    }
                  >
                    <XMarkIcon className="size-4" />
                  </Button>
                )}
              </div>
              <SpanFields
                type={type}
                firstDay={row.firstDay}
                lastDay={row.lastDay}
                onChange={(firstDay, lastDay) =>
                  set(row.key, { firstDay, lastDay })
                }
              />
              {result ? (
                <JudgedLines judged={result} approver={approver} />
              ) : (
                window && (
                  <p className={`text-sm ${muted}`}>
                    Can be taken from {shortDayText(window.opens)} to{" "}
                    {shortDayText(window.closes)}.
                  </p>
                )
              )}
            </div>
          );
        })}
        <div>
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              setRows((all) => [
                ...all,
                {
                  key: all.at(-1)!.key + 1,
                  typeId: all.at(-1)!.typeId,
                  firstDay: "",
                  lastDay: "",
                },
              ])
            }
          >
            <PlusIcon className="size-4" /> Add more leave
          </Button>
        </div>
      </section>
      {types.length > 0 && arrival.expected && (
        <section className="flex flex-col gap-1 border-t pt-3 text-sm">
          <h3 className="font-medium">After this</h3>
          {types.map((t) => (
            <p key={t.id} className="flex items-center gap-2">
              <Dot type={t} /> {t.name}:{" "}
              <LeftText arrival={arrival} type={t} leave={planned} />
            </p>
          ))}
        </section>
      )}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button
          disabled={judged.some((j) => !j || j.refusals.length > 0)}
          onClick={() => {
            add(
              isNew ? fresh : which,
              rows.map(({ typeId, firstDay, lastDay }) => ({
                typeId,
                firstDay,
                lastDay,
              })),
              approver ? "approved" : "requested",
            );
            onDone();
          }}
        >
          {approver
            ? "Record leave"
            : rows.length > 1
              ? `Request all ${rows.length}`
              : "Request leave"}
        </Button>
      </div>
    </div>
  );
}

/** One quiet line an Arrival, opening to its Types. */
function ArrivalLine({
  arrival,
  approver,
}: {
  arrival: Arrival;
  approver: boolean;
}) {
  const { leave, today } = useStore();
  const types = arrivalTypes.filter(
    (t) => standingOf(arrival, t, leave).length > 0,
  );
  const due = !arrival.actual && arrival.expected <= today;
  const notes = outsideWindow(arrival, leave);
  return (
    <details
      className="rounded-md border px-3 py-2 text-sm"
      open={due || notes.length > 0}
    >
      <summary className="cursor-pointer">
        <span className="font-medium">{arrivalText(arrival)}</span>
        {types.map((t) => (
          <span key={t.id}>
            {" · "}
            {t.name} <LeftText arrival={arrival} type={t} />
          </span>
        ))}
      </summary>
      <div className="flex flex-col gap-3 pt-3">
        {types.map((t) => (
          <div key={t.id} className="flex max-w-md flex-col gap-1">
            <span>
              {t.name}, to take by {shortDayText(windowOf(arrival, t).closes)}
            </span>
            <LeftBar arrival={arrival} type={t} />
            {standingOf(arrival, t, leave).map((l) => (
              <span key={l.id} className={muted}>
                {shortDayText(l.firstDay)} – {shortDayText(l.lastDay)} (
                {l.state})
              </span>
            ))}
          </div>
        ))}
        {notes.map((n) => (
          <p key={n} className={amber}>
            {n}
          </p>
        ))}
        <div>
          <ActualDate arrival={arrival} approver={approver} prominent={due} />
        </div>
      </div>
    </details>
  );
}

/** Everything asked for an Arrival, decided as one or row by row. */
export function PlanToDecide({ arrival }: { arrival: Arrival }) {
  const { leave, today } = useStore();
  const asked = leave
    .filter((l) => l.arrivalId === arrival.id && l.state === "requested")
    .sort((a, b) => (a.firstDay < b.firstDay ? -1 : 1));
  if (asked.length === 0) return null;
  return (
    <article className="flex flex-col gap-3 rounded-lg border border-amber-500/50 bg-amber-500/5 p-4 text-sm">
      <p className="font-medium">
        {worker} asks for leave: {arrivalText(arrival)}
      </p>
      {asked.map((l) => {
        const judged = judge(
          arrival,
          l,
          leave.filter((o) => o.id !== l.id),
          today,
        );
        return (
          <div
            key={l.id}
            className="flex flex-wrap items-start justify-between gap-3 border-t border-amber-500/30 pt-3"
          >
            <div>
              <p className="flex items-center gap-2 font-medium">
                <Dot type={judged.t} />
                {judged.t.name}, {shortDayText(l.firstDay)} –{" "}
                {shortDayText(l.lastDay)}
                <span className={muted}>
                  {amountText(judged.t, judged.count)}
                </span>
              </p>
              <JudgedLines judged={judged} approver />
            </div>
            {asked.length > 1 && <DecideButtons ids={[l.id]} />}
          </div>
        );
      })}
      {!leave.some(
        (l) => l.arrivalId === arrival.id && l.state === "approved",
      ) && (
        <p className={muted}>
          The first leave for this arrival. Approving any of it accepts the
          arrival too, so check any certificate first: Time doesn’t keep it.
        </p>
      )}
      <div className="border-t border-amber-500/30 pt-3">
        <DecideButtons ids={asked.map((l) => l.id)} all={asked.length > 1} />
      </div>
    </article>
  );
}

export function VariantC({ approver }: { approver: boolean }) {
  const { arrivals, leave } = useStore();
  const [open, setOpen] = useState(false);
  const visible = arrivals.filter((a) => shown(a, leave));
  return (
    <HostPage
      approver={approver}
      action={
        <span className="flex gap-2">
          <Button variant="outline" onClick={() => setOpen(true)}>
            {approver ? "Record parental leave" : "Plan parental leave"}
          </Button>
          <Button disabled title="As today, for every other Type">
            {approver ? "Record time off" : "Request time off"}
          </Button>
        </span>
      }
    >
      {approver && visible.map((a) => <PlanToDecide key={a.id} arrival={a} />)}
      {visible.map((a) => (
        <ArrivalLine key={a.id} arrival={a} approver={approver} />
      ))}
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className="w-full! sm:max-w-xl!">
          <SheetHeader>
            <SheetTitle>
              {approver ? "Record parental leave" : "Plan parental leave"}
            </SheetTitle>
            <SheetDescription>
              {approver
                ? `For ${worker}: Approved as recorded.`
                : "Lay out all the leave you want for this arrival. Each part goes to an Approver."}
            </SheetDescription>
          </SheetHeader>
          {open && <Plan approver={approver} onDone={() => setOpen(false)} />}
        </SheetContent>
      </Sheet>
    </HostPage>
  );
}
