/**
 * PROTOTYPE, throwaway (#803). A: a card per Type and Arrival beside the
 * Balance cards, and today's one dialog, which asks "Which arrival?" once
 * the Type counts per Arrival. The Approver gets today's request card.
 */
import { Button } from "@poc/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@poc/ui/components/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { useState } from "react";

import { shortDayText } from "../../lib/days";
import { Field } from "../time-off-form";
import { HostPage } from "./host";
import {
  amountText,
  type Arrival,
  arrivalText,
  arrivalTypes,
  type ArrivalType,
  judge,
  type Leave,
  leftOf,
  outsideWindow,
  standingOf,
  typeOf,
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
import { PlanToDecide } from "./variant-c";

function ArrivalCard({
  arrival,
  type,
  approver,
  first,
}: {
  arrival: Arrival;
  type: ArrivalType;
  approver: boolean;
  /** Its date is the Arrival's, so only the first of its cards offers it. */
  first: boolean;
}) {
  const { leave, today } = useStore();
  const { taken, booked, awaiting, window } = leftOf(
    arrival,
    type,
    leave,
    today,
  );
  return (
    <li className="flex w-64 flex-col gap-1.5 p-1 text-sm">
      <span className="flex items-baseline justify-between gap-2">
        <span className="flex items-center gap-2 font-medium">
          <Dot type={type} />
          {type.name}
        </span>
        <span className="text-right">
          <LeftText arrival={arrival} type={type} />
        </span>
      </span>
      <span className={`text-xs ${muted}`}>
        {arrivalText(arrival)} · take it by {shortDayText(window.closes)}
      </span>
      <LeftBar arrival={arrival} type={type} />
      <span className={`text-xs ${muted}`}>
        {amountText(type, taken)} taken · {amountText(type, booked)} booked ·{" "}
        {amountText(type, awaiting)} awaiting a decision
      </span>
      {first && (!arrival.actual || approver) && (
        <span>
          <ActualDate arrival={arrival} approver={approver} />
        </span>
      )}
    </li>
  );
}

function Cards({
  approver,
  hideEnded,
}: {
  approver: boolean;
  /** Leaves out a Type whose Window ended, but in a Leave year it touched. */
  hideEnded: boolean;
}) {
  const { arrivals, leave, today } = useStore();
  return arrivals.flatMap((a) =>
    arrivalTypes
      .filter((t) => {
        const held = standingOf(a, t, leave);
        return (
          held.length > 0 &&
          (!hideEnded ||
            leftOf(a, t, leave, today).window.closes >= today ||
            held.some(
              (l) => l.firstDay <= "2027-12-31" && l.lastDay >= "2027-01-01",
            ))
        );
      })
      .map((t, index) => (
        <ArrivalCard
          first={index === 0}
          key={a.id + t.id}
          arrival={a}
          type={t}
          approver={approver}
        />
      )),
  );
}

function Form({ approver, onDone }: { approver: boolean; onDone: () => void }) {
  const { arrivals, leave, today, add } = useStore();
  const [typeId, setTypeId] = useState("maternity");
  const [which, setWhich] = useState(arrivals.at(-1)?.id ?? newId);
  const [fresh, setFresh] = useState(emptyArrival);
  const [[firstDay, lastDay], setSpan] = useState(["", ""]);
  const type = typeOf(typeId);
  const isNew = which === newId;
  const arrival = isNew
    ? { ...fresh, id: newId }
    : arrivals.find((a) => a.id === which)!;
  const ready = arrival.expected && firstDay && lastDay;
  const judged = ready
    ? judge(arrival, { typeId, firstDay, lastDay }, leave, today)
    : undefined;
  return (
    <div className="flex flex-col gap-4">
      <Field id="type" label="Type">
        <Select value={typeId} onValueChange={setTypeId}>
          <SelectTrigger id="type" className="w-full">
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
      </Field>
      {arrivals.length > 0 && (
        <WhichArrival value={which} onChange={setWhich} />
      )}
      {isNew && (
        <>
          <ArrivalFields value={fresh} onChange={setFresh} />
          <WhoSees approver={approver} />
        </>
      )}
      <SpanFields
        type={type}
        firstDay={firstDay}
        lastDay={lastDay}
        onChange={(first, last) => setSpan([first, last])}
      />
      {judged ? (
        <JudgedLines judged={judged} approver={approver} />
      ) : (
        <p className={`text-sm ${muted}`}>
          Give the {isNew && !fresh.expected ? "expected date, then the " : ""}
          first day and {type.unit === "weeks" ? "how many weeks" : "last day"}.
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button
          disabled={!judged || judged.refusals.length > 0}
          onClick={() => {
            add(
              isNew ? fresh : which,
              [{ typeId, firstDay, lastDay }],
              approver ? "approved" : "requested",
            );
            onDone();
          }}
        >
          {approver ? "Record leave" : "Request leave"}
        </Button>
      </div>
    </div>
  );
}

function Request({ request }: { request: Leave }) {
  const { arrivals, leave, today } = useStore();
  const arrival = arrivals.find((a) => a.id === request.arrivalId)!;
  const others = leave.filter((l) => l.id !== request.id);
  const judged = judge(arrival, request, others, today);
  const isFirst = !others.some(
    (l) => l.arrivalId === arrival.id && l.state === "approved",
  );
  return (
    <article className="flex flex-col gap-3 rounded-lg border border-amber-500/50 bg-amber-500/5 p-4 text-sm">
      <div>
        <p className="flex items-center gap-2 font-medium">
          <Dot type={judged.t} />
          {judged.t.name}
        </p>
        <p>
          {shortDayText(request.firstDay)} – {shortDayText(request.lastDay)}
        </p>
        <p>{arrivalText(arrival)}</p>
      </div>
      <JudgedLines judged={judged} approver />
      {isFirst && (
        <p className={muted}>
          The first leave for this arrival. Approving it accepts the arrival
          too, so check any certificate first: Time doesn’t keep it.
        </p>
      )}
      <DecideButtons ids={[request.id]} />
    </article>
  );
}

/** D, the one chosen: A, with C's one card an Arrival for the Approver. */
export function VariantD({ approver }: { approver: boolean }) {
  return <VariantA approver={approver} chosen />;
}

export function VariantA({
  approver,
  chosen = false,
}: {
  approver: boolean;
  chosen?: boolean;
}) {
  const { arrivals, leave } = useStore();
  const [open, setOpen] = useState(false);
  const notes = arrivals.flatMap((a) => outsideWindow(a, leave));
  return (
    <HostPage
      approver={approver}
      action={
        <Button onClick={() => setOpen(true)}>
          {approver ? "Record time off" : "Request time off"}
        </Button>
      }
      cards={<Cards approver={approver} hideEnded={chosen} />}
    >
      {notes.map((n) => (
        <p key={n} className={`text-sm ${amber}`}>
          {n}
        </p>
      ))}
      {approver &&
        chosen &&
        arrivals.map((a) => <PlanToDecide key={a.id} arrival={a} />)}
      {approver &&
        !chosen &&
        leave
          .filter((l) => l.state === "requested")
          .map((l) => <Request key={l.id} request={l} />)}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {approver ? "Record time off" : "Request time off"}
            </DialogTitle>
            <DialogDescription>
              {approver
                ? `For ${worker}: Leave is Approved as recorded.`
                : "Pick a Type and the days: the form says what they count and what happens next."}
            </DialogDescription>
          </DialogHeader>
          {open && <Form approver={approver} onDone={() => setOpen(false)} />}
        </DialogContent>
      </Dialog>
    </HostPage>
  );
}
