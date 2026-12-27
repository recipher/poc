/**
 * PROTOTYPE (#1303) A, Suite pattern: Sections, a list column and a record
 * beside it, as Track and Entities are, the same for staff and outsiders.
 * Sending is one long form, reviewed in a dialog.
 */
import { AppHeader } from "@poc/chrome/components/app-header";
import { Button } from "@poc/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@poc/ui/components/dialog";
import { Input } from "@poc/ui/components/input";
import { RecordHeader } from "@poc/ui/components/record-header";
import { cn } from "@poc/ui/lib/utils";
import * as React from "react";

import { DownloadsLookup, Misdeliveries } from "./admin";
import {
  date,
  legalEntity,
  look,
  seesRequest,
  type Transfer,
  type FileRequest,
  counterparty,
} from "./model";
import {
  CopiesList,
  CounterpartyPicker,
  DownloadsTable,
  due,
  FileList,
  FilesField,
  LegalEntityField,
  RequestBadges,
  Review,
  Timeline,
  TransferActions,
  TransferBadges,
  TransferNotice,
  useDraft,
  Warnings,
  WordsFields,
} from "./shared";
import { useStore } from "./store";

export function VariantA() {
  const { me, params, go, setDialog } = useStore();
  const view = params.get("view") ?? "transfers";
  const inRequests = view === "requests" || view === "request";
  const section = inRequests
    ? "requests"
    : view === "misdeliveries" || view === "downloads"
      ? view
      : "transfers";
  const sections = [
    { label: "Transfers", key: "transfers" },
    { label: me.staff ? "File requests" : "Requests", key: "requests" },
    ...(me.administrator
      ? [
          { label: "Misdeliveries", key: "misdeliveries" },
          { label: "Downloads", key: "downloads" },
        ]
      : []),
  ];
  const canSend = !me.staff || !!me.team;
  return (
    <div className="flex min-h-svh flex-col">
      <AppHeader
        label="Files"
        action={
          canSend ? (
            inRequests && me.staff ? (
              <Button onClick={() => setDialog({ type: "request" })}>
                Ask for files
              </Button>
            ) : (
              <Button onClick={() => go({ view: "send" })}>Send files</Button>
            )
          ) : undefined
        }
        sections={sections.map((s) => ({
          label: s.label,
          href: s.key,
          current: s.key === section,
        }))}
        renderLink={({ href, ...props }) => (
          <button type="button" {...props} onClick={() => go({ view: href })} />
        )}
      />
      {section === "misdeliveries" || section === "downloads" ? (
        <main className="p-6">
          {section === "misdeliveries" ? (
            <Misdeliveries />
          ) : (
            <DownloadsLookup />
          )}
        </main>
      ) : view === "send" ? (
        <main className="p-6">
          <SendForm key={params.toString()} />
        </main>
      ) : inRequests ? (
        <Requests />
      ) : (
        <Transfers />
      )}
    </div>
  );
}

function Columns({
  list,
  record,
  selected,
}: {
  list: React.ReactNode;
  record: React.ReactNode;
  selected: boolean;
}) {
  return (
    <main className="flex flex-1 flex-col gap-6 px-6 md:flex-row">
      <section
        className={cn(
          "flex flex-col gap-4 py-6 md:flex md:w-list-column md:shrink-0 md:border-r md:pr-6",
          selected && "hidden",
        )}
      >
        {list}
      </section>
      <section
        className={cn(
          "min-w-0 flex-1 py-6 pb-24 md:block",
          !selected && "hidden",
        )}
      >
        {record}
      </section>
    </main>
  );
}
const row = (on: boolean) =>
  cn(
    "flex w-full flex-col rounded-md px-3 py-2 text-left hover:bg-muted",
    on && "bg-muted",
  );
function Switch({
  options,
  value,
  onChange,
}: {
  options: string[];
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div className="flex w-fit gap-1 rounded-md bg-muted p-1 text-sm">
      {options.map((o) => (
        <button
          key={o}
          type="button"
          aria-pressed={o === value}
          onClick={() => onChange(o)}
          className={cn(
            "rounded-sm px-3 py-1 text-muted-foreground",
            o === value && "bg-background font-medium text-foreground",
          )}
        >
          {o}
        </button>
      ))}
    </div>
  );
}
const Back = ({ to }: { to: string }) => {
  const { go } = useStore();
  return (
    <Button
      variant="ghost"
      size="sm"
      className="self-start md:hidden"
      onClick={() => go({ view: to })}
    >
      Back to the list
    </Button>
  );
};

function Transfers() {
  const { me, transfers, params, go } = useStore();
  const [box, setBox] = React.useState("All");
  const [q, setQ] = React.useState("");
  const id = params.get("id");
  const found = transfers.filter((t) => {
    const l = look(t, me);
    return (
      (box === "All" || (box === "Sent") === l.sending) &&
      `${l.title} ${l.other}`.toLowerCase().includes(q.toLowerCase())
    );
  });
  const t = transfers.find((each) => each.id === id);
  return (
    <Columns
      selected={!!id}
      list={
        <>
          <Switch
            options={["All", "Received", "Sent"]}
            value={box}
            onChange={setBox}
          />
          <Input
            aria-label="Search"
            placeholder="Search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <ul className="flex flex-col gap-1">
            {found.map((each) => {
              const l = look(each, me);
              return (
                <li key={each.id}>
                  <button
                    className={row(id === each.id)}
                    onClick={() => go({ view: "transfer", id: each.id })}
                  >
                    <span
                      className={cn(
                        "w-full truncate",
                        l.unopened ? "font-semibold" : "font-medium",
                        l.hidden && "text-muted-foreground",
                      )}
                    >
                      {l.title}
                    </span>
                    <span className="text-sm text-muted-foreground">
                      {l.sending ? "To" : "From"} {l.other} ·{" "}
                      {date(each.sentAt)}
                    </span>
                    <TransferBadges t={each} />
                  </button>
                </li>
              );
            })}
          </ul>
          {!found.length && (
            <p className="text-sm text-muted-foreground">No transfers match.</p>
          )}
        </>
      }
      record={
        t ? (
          <TransferRecord t={t} />
        ) : (
          <p className="text-sm text-muted-foreground">
            {id ? "Not found" : "Select a transfer"}
          </p>
        )
      }
    />
  );
}

function TransferRecord({ t }: { t: Transfer }) {
  const { me, requests, go } = useStore();
  const l = look(t, me);
  const r = requests.find((each) => each.id === t.requestId);
  return (
    <article className="flex max-w-3xl flex-col gap-5">
      <Back to="transfers" />
      <RecordHeader
        title={l.title}
        badges={<TransferBadges t={t} />}
        actions={<TransferActions t={t} />}
        details={[
          {
            label: l.sending ? "To" : "From",
            value: me.staff
              ? `${l.cp.name} (${l.cp.type}, ${l.cp.detail})`
              : l.other,
          },
          {
            label: "Sent",
            value: `${date(t.sentAt)}${me.staff || l.sending ? ` by ${t.sentBy}` : ""}`,
          },
          ...(t.legalEntityId
            ? [
                {
                  label: "Legal entity",
                  value: legalEntity(t.legalEntityId)!.name,
                },
              ]
            : []),
          ...(r
            ? [
                {
                  label: "Answers",
                  value: (
                    <button
                      className="underline underline-offset-4"
                      onClick={() => go({ view: "request", id: r.id })}
                    >
                      {r.title}
                    </button>
                  ),
                },
              ]
            : []),
          ...(t.status === "Available"
            ? [{ label: "Expires", value: date(t.expires) }]
            : []),
        ]}
      />
      <TransferNotice t={t} />
      {t.message && t.status === "Available" && !l.adminOnly && !l.hidden && (
        <p className="text-sm whitespace-pre-wrap">{t.message}</p>
      )}
      <FileList t={t} />
      {l.adminOnly && (
        <p className="text-sm text-muted-foreground">
          Only {l.team ?? "its operations team"}'s members can read the message
          or download the files.
        </p>
      )}
      {t.misdelivery && (l.sending || me.administrator) && (
        <section className="flex flex-col gap-2">
          <h3 className="font-medium">Copies to be deleted</h3>
          <CopiesList t={t} />
        </section>
      )}
      <section className="flex flex-col gap-2">
        <h3 className="font-medium">Downloads</h3>
        <DownloadsTable t={t} />
      </section>
      <section className="flex flex-col gap-2">
        <h3 className="font-medium">What happened</h3>
        <Timeline t={t} />
      </section>
    </article>
  );
}

function Requests() {
  const { me, requests, transfers, params, go, setDialog, closeRequest } =
    useStore();
  const [open, setOpen] = React.useState("Open");
  const id = params.get("id");
  const mine = requests.filter((r) => seesRequest(r, me));
  const r = mine.find((each) => each.id === id);
  const canManage = me.staff && !!me.team;
  const item = (each: FileRequest) => (
    <li key={each.id}>
      <button
        className={row(id === each.id)}
        onClick={() => go({ view: "request", id: each.id })}
      >
        <span className="w-full truncate font-medium">{each.title}</span>
        <span className="text-sm text-muted-foreground">
          {me.staff
            ? counterparty(each.counterpartyId).name
            : legalEntity(each.legalEntityId)!.team}
          {each.due && ` · due ${due(each.due)}`}
        </span>
        <RequestBadges r={each} />
      </button>
    </li>
  );
  const answers = transfers.filter((t) => t.requestId === r?.id);
  return (
    <Columns
      selected={!!id}
      list={
        <>
          <Switch
            options={["Open", "Closed"]}
            value={open}
            onChange={setOpen}
          />
          <ul className="flex flex-col gap-1">
            {mine
              .filter((each) => (each.status === "Open") === (open === "Open"))
              .map(item)}
          </ul>
        </>
      }
      record={
        !r ? (
          <p className="text-sm text-muted-foreground">Select a request</p>
        ) : (
          <article className="flex max-w-3xl flex-col gap-5">
            <Back to="requests" />
            <RecordHeader
              title={r.title}
              badges={<RequestBadges r={r} />}
              actions={
                r.status === "Open" ? (
                  canManage ? (
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        onClick={() => closeRequest(r.id, "Completed")}
                      >
                        Complete
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setDialog({ type: "request", id: r.id })}
                      >
                        Edit
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => closeRequest(r.id, "Cancelled")}
                      >
                        Cancel request
                      </Button>
                    </div>
                  ) : !me.staff ? (
                    <Button onClick={() => go({ view: "send", request: r.id })}>
                      Send these files
                    </Button>
                  ) : undefined
                ) : undefined
              }
              details={[
                {
                  label: me.staff ? "Asked of" : "Asked by",
                  value: me.staff
                    ? counterparty(r.counterpartyId).name
                    : legalEntity(r.legalEntityId)!.team,
                },
                { label: "Wanted", value: r.kinds.join(", ") },
                ...(r.due ? [{ label: "Due", value: date(r.due) }] : []),
                {
                  label: "Legal entity",
                  value: legalEntity(r.legalEntityId)!.name,
                },
              ]}
            />
            <section className="flex flex-col gap-2">
              <h3 className="font-medium">Sent in answer</h3>
              {answers.length ? (
                <ul className="divide-y rounded-md border">
                  {answers.map((t) => (
                    <li key={t.id}>
                      <button
                        className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-muted"
                        onClick={() => go({ view: "transfer", id: t.id })}
                      >
                        <span>
                          {look(t, me).title}{" "}
                          <span className="text-muted-foreground">
                            {date(t.sentAt)}
                          </span>
                        </span>
                        <TransferBadges t={t} />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">Nothing yet.</p>
              )}
            </section>
          </article>
        )
      }
    />
  );
}

function SendForm() {
  const { me, params, go, send } = useStore();
  const d = useDraft({
    requestId: params.get("request") ?? undefined,
    counterpartyId: params.get("to") ?? undefined,
  });
  const [review, setReview] = React.useState(false);
  const submit = () => go({ view: "transfer", id: send(d.transfer()) });
  return (
    <div className="flex max-w-2xl flex-col gap-6 pb-24">
      <h2 className="text-xl font-semibold">
        {d.request ? `Send: ${d.request.title}` : "Send files"}
      </h2>
      {(me.staff || d.options.length > 1) && !d.request && (
        <LegalEntityField d={d} />
      )}
      {me.staff ? (
        <CounterpartyPicker d={d} />
      ) : (
        <p className="text-sm">
          To <span className="font-medium">UK Operations</span>
        </p>
      )}
      <FilesField d={d} />
      <WordsFields d={d} />
      <Warnings d={d} />
      <div className="flex gap-2">
        <Button
          disabled={!d.ready}
          onClick={() => (me.staff ? setReview(true) : submit())}
        >
          {me.staff ? "Review" : "Send"}
        </Button>
        <Button variant="ghost" onClick={() => go({ view: "transfers" })}>
          Cancel
        </Button>
      </div>
      <Dialog open={review} onOpenChange={setReview}>
        {d.ready && (
          <DialogContent className="max-h-[90svh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Check before you send</DialogTitle>
              <DialogDescription>
                Once sent, it can only be recalled.
              </DialogDescription>
            </DialogHeader>
            <Review d={d} />
            <DialogFooter>
              <Button variant="outline" onClick={() => setReview(false)}>
                Back
              </Button>
              <Button onClick={submit}>Send to {d.cp!.name}</Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}
