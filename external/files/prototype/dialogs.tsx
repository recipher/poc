/** PROTOTYPE (#1303), throwaway: the dialogs every variant opens. */
import { Button } from "@poc/ui/components/button";
import { Checkbox } from "@poc/ui/components/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@poc/ui/components/dialog";
import { Input } from "@poc/ui/components/input";
import { Label } from "@poc/ui/components/label";
import { Textarea } from "@poc/ui/components/textarea";
import * as React from "react";

import {
  counterparties,
  type Kind,
  kinds,
  legalEntity,
  look,
  type RecallReason,
  type Transfer,
} from "./model";
import { useStore } from "./store";

function Reasons({
  value,
  onChange,
  options,
}: {
  value?: string;
  onChange: (r: RecallReason) => void;
  options: [RecallReason, string][];
}) {
  return (
    <div
      role="radiogroup"
      aria-label="Reason"
      className="flex flex-col gap-2 text-sm"
    >
      {options.map(([reason, help]) => (
        <label
          key={reason}
          className="flex items-start gap-3 rounded-md border p-3 has-checked:border-primary"
        >
          <input
            type="radio"
            name="reason"
            className="mt-1"
            checked={value === reason}
            onChange={() => onChange(reason)}
          />
          <span>
            <span className="font-medium">{reason}</span>
            <span className="block text-muted-foreground">{help}</span>
          </span>
        </label>
      ))}
    </div>
  );
}
const mistakes: [RecallReason, string][] = [
  ["Wrong recipient", "It should have gone to someone else"],
  ["Wrong file", "Right person, but it held something they shouldn't have"],
];

function Body({
  t,
  type,
  close,
}: {
  t: Transfer;
  type: "recall" | "report" | "answer" | "mark" | "erase" | "team" | "unable";
  close: () => void;
}) {
  const store = useStore();
  const l = look(t, store.me);
  const [reason, setReason] = React.useState<RecallReason>();
  const [note, setNote] = React.useState("");
  const [right, setRight] = React.useState<boolean>();
  const done = (act: () => void) => () => {
    act();
    close();
  };
  const noteField = (label: string) => (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor="note">{label}</Label>
      <Textarea
        id="note"
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
    </div>
  );
  const shell = (
    title: string,
    description: string,
    body: React.ReactNode,
    action: React.ReactNode,
  ) => (
    <DialogContent>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
      </DialogHeader>
      {body}
      <DialogFooter>
        <Button variant="outline" onClick={close}>
          Cancel
        </Button>
        {action}
      </DialogFooter>
    </DialogContent>
  );
  if (type === "recall") {
    const taken = l.collected
      ? `${l.other} has already downloaded files from it. Those copies can't be taken back.`
      : t.wasAvailable
        ? `${l.other} hasn't downloaded it.`
        : `${l.other} hasn't seen it, and never will.`;
    return shell(
      "Recall this transfer?",
      `Its files are deleted at once. ${taken}`,
      <>
        <Reasons
          value={reason}
          onChange={setReason}
          options={[...mistakes, ["No longer needed", "Nothing went wrong"]]}
        />
        {noteField("Note (optional)")}
        <p className="text-sm text-muted-foreground">
          {l.other} won't see the reason or note.
          {t.wasAvailable &&
            reason &&
            reason !== "No longer needed" &&
            ` Administrators will be told of a misdelivery${l.collected ? ", and whoever downloaded it asked to delete their copies" : ""}.`}
        </p>
      </>,
      <Button
        variant="destructive"
        disabled={!reason}
        onClick={done(() => store.recall(t.id, reason!, note || undefined))}
      >
        Recall
      </Button>,
    );
  }
  if (type === "report")
    return shell(
      "This isn't for us",
      `We'll tell ${l.from}, and stop downloads until they answer. Please don't open or share anything you've already downloaded.`,
      noteField("What's wrong? (optional)"),
      <Button onClick={done(() => store.report(t.id, note || undefined))}>
        Report it
      </Button>,
    );
  if (type === "unable")
    return shell(
      "Tell us what happened",
      "For example, you passed a copy on, or can't delete one. An Administrator will read this and contact you.",
      noteField("What happened to the copies?"),
      <Button
        disabled={!note.trim()}
        onClick={done(() => store.cannotConfirm(t.id, note.trim()))}
      >
        Tell the Administrators
      </Button>,
    );
  if (type === "mark")
    return shell(
      "Mark as a misdelivery?",
      `${l.other} will no longer see its title or file names. Administrators are told, and anyone who downloaded it is asked to delete their copies.`,
      <Reasons value={reason} onChange={setReason} options={mistakes} />,
      <Button
        variant="destructive"
        disabled={!reason}
        onClick={done(() => store.mark(t.id, reason!))}
      >
        Mark as a misdelivery
      </Button>,
    );
  if (type === "answer")
    return shell(
      `Was this meant for ${l.other}?`,
      t.reported?.note
        ? `They said: “${t.reported.note}”`
        : "They didn't say why.",
      <>
        <div className="grid grid-cols-2 gap-2">
          <Button
            variant={right === false ? "default" : "outline"}
            onClick={() => setRight(false)}
          >
            No, a mistake
          </Button>
          <Button
            variant={right === true ? "default" : "outline"}
            onClick={() => setRight(true)}
          >
            Yes, it's right
          </Button>
        </div>
        {right === false && (
          <Reasons value={reason} onChange={setReason} options={mistakes} />
        )}
        {right === true && noteField(`Tell ${l.other} why (optional)`)}
      </>,
      right === false ? (
        <Button
          variant="destructive"
          disabled={!reason}
          onClick={done(() => store.agree(t.id, reason!))}
        >
          Recall it
        </Button>
      ) : (
        <Button
          disabled={right === undefined}
          onClick={done(() => store.answerRight(t.id, note || undefined))}
        >
          Open it again
        </Button>
      ),
    );
  if (type === "erase")
    return shell(
      "Erase this transfer?",
      "Its files, message, title and file names go for good, from History too. If it's a misdelivery, download its timeline first.",
      noteField("Reason"),
      <Button
        variant="destructive"
        disabled={!note}
        onClick={done(() => store.erase(t.id, note))}
      >
        Erase for good
      </Button>,
    );
  return shell(
    "Give to a team",
    "Its members will be told, and can download the files.",
    <div className="flex flex-col gap-2">
      {["UK Operations", "DACH Operations"].map((team) => (
        <Button
          key={team}
          variant="outline"
          onClick={done(() => store.giveTeam(t.id, team))}
        >
          {team}
        </Button>
      ))}
    </div>,
    null,
  );
}

function RequestBody({
  id,
  counterpartyId,
  close,
}: {
  id?: string;
  counterpartyId?: string;
  close: () => void;
}) {
  const { me, requests, saveRequest, go, params } = useStore();
  const r = requests.find((each) => each.id === id);
  const [cpId, setCp] = React.useState(
    r?.counterpartyId ?? counterpartyId ?? "",
  );
  const [leId, setLe] = React.useState(r?.legalEntityId ?? "");
  const [title, setTitle] = React.useState(r?.title ?? "");
  const [due, setDue] = React.useState(r?.due ?? "");
  const [wanted, setWanted] = React.useState<Kind[]>(r?.kinds ?? []);
  const connected = counterparties.filter((c) =>
    c.legalEntityIds.some((each) => legalEntity(each)!.team === me.team),
  );
  const cp = connected.find((c) => c.id === cpId);
  const les = cp?.legalEntityIds ?? [];
  const le = leId || (les.length === 1 ? les[0]! : "");
  const field = "h-9 w-full rounded-md border bg-background px-2 text-sm";
  return (
    <DialogContent className="max-h-[90svh] overflow-y-auto">
      <DialogHeader>
        <DialogTitle>{r ? "Edit file request" : "Ask for files"}</DialogTitle>
        <DialogDescription>
          {r
            ? "They're told it has changed."
            : "They're told, and reminded before it's due."}
        </DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="who">Who from</Label>
        <select
          id="who"
          className={field}
          value={cpId}
          disabled={!!r}
          onChange={(e) => {
            setCp(e.target.value);
            setLe("");
          }}
        >
          <option value="" />
          {connected.map((c) => (
            <option key={c.id} value={c.id} disabled={!c.people.length}>
              {c.name} ({c.type}, {c.detail})
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="about">Legal entity</Label>
        <select
          id="about"
          className={field}
          value={le}
          disabled={!cp || !!r}
          onChange={(e) => setLe(e.target.value)}
        >
          <option value="" />
          {les.map((each) => (
            <option key={each} value={each}>
              {legalEntity(each)!.name}
            </option>
          ))}
        </select>
      </div>
      <fieldset className="flex flex-col gap-2 text-sm">
        <legend className="mb-2 font-medium">What do you need?</legend>
        <div className="grid grid-cols-2 gap-2">
          {kinds.map((k) => (
            <label key={k} className="flex items-center gap-2">
              <Checkbox
                checked={wanted.includes(k)}
                onCheckedChange={(on) =>
                  setWanted((all) =>
                    on ? [...all, k] : all.filter((each) => each !== k),
                  )
                }
              />
              {k}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="rtitle">Title</Label>
        <Input
          id="rtitle"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="due">Due (optional)</Label>
        <Input
          id="due"
          type="date"
          value={due}
          onChange={(e) => setDue(e.target.value)}
        />
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={close}>
          Cancel
        </Button>
        <Button
          disabled={!cp || !le || !title || !wanted.length}
          onClick={() => {
            const saved = saveRequest(
              {
                counterpartyId: cpId,
                legalEntityId: le,
                title,
                kinds: wanted,
                due: due || undefined,
              },
              r?.id,
            );
            close();
            // D's page for a Counterparty shows it already.
            if (params.get("view") !== "person")
              go({ view: "request", id: saved });
          }}
        >
          {r ? "Save" : `Ask ${cp?.name ?? ""}`}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}

/** An Administrator closing one person's copies, dealt with outside Files. */
function Settle({
  id,
  who,
  close,
}: {
  id: string;
  who: string;
  close: () => void;
}) {
  const { settle } = useStore();
  const [note, setNote] = React.useState("");
  return (
    <DialogContent>
      <DialogHeader>
        <DialogTitle>Settled outside Files?</DialogTitle>
        <DialogDescription>
          Use this once you've dealt with {who}'s copies yourself. It goes in
          the timeline.
        </DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="settled">What was agreed?</Label>
        <Textarea
          id="settled"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={close}>
          Cancel
        </Button>
        <Button
          disabled={!note.trim()}
          onClick={() => {
            settle(id, who, note.trim());
            close();
          }}
        >
          Mark settled
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}

export function Dialogs() {
  const { dialog, setDialog, all } = useStore();
  const close = () => setDialog(null);
  const t =
    dialog && dialog.type !== "request"
      ? all.find((each) => each.id === dialog.id)
      : undefined;
  return (
    <Dialog open={!!dialog} onOpenChange={(open) => !open && close()}>
      {dialog?.type === "request" && (
        <RequestBody
          id={dialog.id}
          counterpartyId={dialog.counterpartyId}
          close={close}
        />
      )}
      {dialog?.type === "settle" && (
        <Settle id={dialog.id} who={dialog.who} close={close} />
      )}
      {dialog && dialog.type !== "request" && dialog.type !== "settle" && t && (
        <Body key={dialog.type + t.id} t={t} type={dialog.type} close={close} />
      )}
    </Dialog>
  );
}
