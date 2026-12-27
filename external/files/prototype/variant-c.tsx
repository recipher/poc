/**
 * PROTOTYPE (#1303) C, By Counterparty: staff choose whom they deal with, and
 * see everything exchanged with them as one stream, sending and asking from
 * inside it, so the recipient is settled before a file is chosen. An outsider
 * has one stream, with us, and nothing else.
 */
import { ArrowLeftIcon } from "@heroicons/react/16/solid";
import { AppHeader } from "@poc/chrome/components/app-header";
import { Badge } from "@poc/ui/components/badge";
import { Button } from "@poc/ui/components/button";
import { Input } from "@poc/ui/components/input";
import { cn } from "@poc/ui/lib/utils";
import * as React from "react";

import { DownloadsLookup, Misdeliveries } from "./admin";
import {
  counterparties,
  counterparty,
  date,
  type FileRequest,
  isOverdue,
  legalEntity,
  look,
  type Persona,
  seesRequest,
  type Transfer,
} from "./model";
import {
  CopiesList,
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

const attention = (t: Transfer, me: Persona) => {
  const l = look(t, me);
  return (
    l.unopened || l.canAnswer || l.mustConfirm || (me.administrator && !l.team)
  );
};

export function VariantC() {
  const { me, params, go, transfers, requests } = useStore();
  const view = params.get("view") ?? "people";
  const id = params.get("id");
  const [q, setQ] = React.useState("");
  const admin = view === "misdeliveries" || view === "downloads";
  const record =
    transfers.find((t) => t.id === id) ?? requests.find((r) => r.id === id);
  const cpId = me.counterpartyId ?? params.get("cp") ?? record?.counterpartyId;
  const seen = counterparties.filter(
    (c) =>
      me.administrator ||
      c.legalEntityIds.some((l) => legalEntity(l)!.team === me.team),
  );
  const sections = [
    ["people", "Counterparties"],
    ["misdeliveries", "Misdeliveries"],
    ["downloads", "Downloads"],
  ];
  const stream = cpId ? (
    <Stream key={cpId} cpId={cpId} />
  ) : (
    <p className="py-6 text-sm text-muted-foreground">
      Choose who, to see everything exchanged with them.
    </p>
  );
  return (
    <div className="flex min-h-svh flex-col">
      {me.administrator ? (
        <AppHeader
          label="Files"
          sections={sections.map(([key, label]) => ({
            label: label!,
            href: key!,
            current: admin ? key === view : key === "people",
          }))}
          renderLink={({ href, ...props }) => (
            <button
              type="button"
              {...props}
              onClick={() => go({ view: href })}
            />
          )}
        />
      ) : (
        <AppHeader label="Files" />
      )}
      {admin ? (
        <main className="p-6">
          {view === "misdeliveries" ? <Misdeliveries /> : <DownloadsLookup />}
        </main>
      ) : !me.staff ? (
        <main className="mx-auto w-full max-w-3xl px-6">{stream}</main>
      ) : (
        <main className="flex flex-1 flex-col gap-6 px-6 md:flex-row">
          <section
            className={cn(
              "flex flex-col gap-3 py-6 md:flex md:w-list-column md:shrink-0 md:border-r md:pr-6",
              cpId && "hidden",
            )}
          >
            <Input
              aria-label="Search"
              placeholder="Search by name or email"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            {(["Payroll provider", "Account", "Worker"] as const).map(
              (type) => {
                const list = seen.filter(
                  (c) =>
                    c.type === type &&
                    `${c.name} ${c.detail}`
                      .toLowerCase()
                      .includes(q.toLowerCase()),
                );
                return (
                  list.length > 0 && (
                    <div key={type}>
                      <h2 className="px-3 py-1 text-xs font-medium text-muted-foreground">
                        {type}s
                      </h2>
                      <ul>
                        {list.map((c) => {
                          const n = transfers.filter(
                            (t) =>
                              t.counterpartyId === c.id && attention(t, me),
                          ).length;
                          const late = requests.filter(
                            (r) => r.counterpartyId === c.id && isOverdue(r),
                          ).length;
                          return (
                            <li key={c.id}>
                              <button
                                className={cn(
                                  "flex w-full items-center gap-2 rounded-md px-3 py-2 text-left hover:bg-muted",
                                  c.id === cpId && "bg-muted",
                                )}
                                onClick={() => go({ cp: c.id })}
                              >
                                <span className="min-w-0 flex-1">
                                  <span className="block truncate font-medium">
                                    {c.name}
                                  </span>
                                  <span className="block truncate text-sm text-muted-foreground">
                                    {c.detail}
                                  </span>
                                </span>
                                {late > 0 && (
                                  <Badge variant="destructive">Overdue</Badge>
                                )}
                                {n > 0 && <Badge>{n}</Badge>}
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )
                );
              },
            )}
          </section>
          <section className={cn("min-w-0 flex-1", !cpId && "hidden md:block")}>
            {stream}
          </section>
        </main>
      )}
    </div>
  );
}

export function Stream({
  cpId,
  back,
}: {
  cpId: string;
  /** Where Back goes, at every width: C's own is only for a phone. */
  back?: () => void;
}) {
  const { me, transfers, requests, params, go, setDialog } = useStore();
  const id = params.get("id");
  const answering = params.get("request") ?? undefined;
  const [composing, setComposing] = React.useState(!!answering);
  const cp = counterparty(cpId);
  const items = [
    ...transfers
      .filter((t) => t.counterpartyId === cpId)
      .map((t) => ({ at: t.sentAt, id: t.id, t, r: undefined })),
    ...requests
      .filter((r) => r.counterpartyId === cpId && seesRequest(r, me))
      .map((r) => ({ at: r.madeAt, id: r.id, t: undefined, r })),
  ].sort((a, b) => b.at.localeCompare(a.at));
  const target = React.useRef<HTMLLIElement>(null);
  React.useEffect(() => {
    void target.current?.scrollIntoView({ block: "center" });
  }, [id]);
  const canSend = !me.staff || !!me.team;
  const open = (request?: string) => {
    go({ request, id: undefined, cp: me.staff ? cpId : undefined }, true);
    setComposing(true);
  };
  return (
    <div className="flex max-w-3xl flex-col gap-5 py-6 pb-24">
      {me.staff && (
        <Button
          variant="ghost"
          size="sm"
          className={cn("self-start", !back && "md:hidden")}
          onClick={back ?? (() => go({}))}
        >
          <ArrowLeftIcon className="size-4" />
          {back ? "Back" : "Back to the list"}
        </Button>
      )}
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">
            {me.staff ? cp.name : "You and UK Operations"}
          </h2>
          <p className="text-sm text-muted-foreground">
            {me.staff
              ? `${cp.type} · ${cp.detail} · ${cp.country}`
              : "Files we've exchanged, newest first"}
          </p>
          {me.staff && (
            <p className="text-sm text-muted-foreground">
              {cp.people.length
                ? `Can open files: ${cp.people.map((p) => p.name).join(", ")}`
                : "Nobody there can open files yet"}
            </p>
          )}
        </div>
        {canSend && !composing && (
          <div className="flex gap-2">
            {me.staff && (
              <Button
                variant="outline"
                disabled={!cp.people.length}
                onClick={() =>
                  setDialog({ type: "request", counterpartyId: cpId })
                }
              >
                Ask for files
              </Button>
            )}
            <Button disabled={!cp.people.length} onClick={() => open()}>
              Send files
            </Button>
          </div>
        )}
      </header>
      {composing && (
        <Composer
          key={answering}
          cpId={cpId}
          requestId={answering}
          close={() => {
            setComposing(false);
            go({ request: undefined }, true);
          }}
        />
      )}
      <ol className="flex flex-col gap-4">
        {items.map((i) => {
          const ours = i.r ? true : i.t!.dir === "out";
          const mine = ours === me.staff;
          return (
            <li
              key={i.id}
              ref={i.id === id ? target : undefined}
              className={cn(
                "flex w-full max-w-[34rem] flex-col gap-3 rounded-xl border p-4",
                mine ? "self-end bg-muted/50" : "self-start",
                i.id === id && "ring-2 ring-ring",
              )}
            >
              {i.t ? (
                <TransferItem t={i.t} selected={i.id === id} />
              ) : (
                <RequestItem r={i.r!} answer={() => open(i.r!.id)} />
              )}
            </li>
          );
        })}
      </ol>
      {!items.length && (
        <p className="text-sm text-muted-foreground">Nothing exchanged yet.</p>
      )}
    </div>
  );
}

function TransferItem({ t, selected }: { t: Transfer; selected: boolean }) {
  const { me, requests } = useStore();
  const l = look(t, me);
  const r = requests.find((each) => each.id === t.requestId);
  const [more, setMore] = React.useState(selected);
  return (
    <>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs text-muted-foreground">
            {me.staff || l.sending ? t.sentBy : l.from} · {date(t.sentAt)}
            {t.legalEntityId && ` · ${legalEntity(t.legalEntityId)!.name}`}
          </p>
          <p className={cn("font-medium", l.hidden && "text-muted-foreground")}>
            {l.title}
          </p>
          {r && (
            <p className="text-xs text-muted-foreground">
              In answer to “{r.title}”
            </p>
          )}
        </div>
        <TransferBadges t={t} />
      </div>
      {t.message && t.status === "Available" && !l.adminOnly && !l.hidden && (
        <p className="text-sm">{t.message}</p>
      )}
      <TransferNotice t={t} />
      <FileList t={t} />
      {t.misdelivery && me.staff && l.sending && <CopiesList t={t} />}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <TransferActions t={t} />
        <Button size="sm" variant="ghost" onClick={() => setMore(!more)}>
          {more ? "Less" : "Downloads and dates"}
        </Button>
      </div>
      {more && (
        <>
          <DownloadsTable t={t} />
          <Timeline t={t} />
        </>
      )}
    </>
  );
}

function RequestItem({ r, answer }: { r: FileRequest; answer: () => void }) {
  const { me, closeRequest, setDialog } = useStore();
  return (
    <>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs text-muted-foreground">
            {me.staff ? r.madeBy : legalEntity(r.legalEntityId)!.team} asked ·{" "}
            {date(r.madeAt)} · {legalEntity(r.legalEntityId)!.name}
          </p>
          <p className="font-medium">{r.title}</p>
        </div>
        <RequestBadges r={r} />
      </div>
      <p className="text-sm">
        Please send: {r.kinds.join(", ")}
        {r.due && `, by ${due(r.due)}`}
      </p>
      {r.status === "Open" &&
        (me.staff ? (
          me.team && (
            <div className="flex gap-2">
              <Button size="sm" onClick={() => closeRequest(r.id, "Completed")}>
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
          )
        ) : (
          <Button size="sm" className="self-start" onClick={answer}>
            Send these files
          </Button>
        ))}
    </>
  );
}

function Composer({
  cpId,
  requestId,
  close,
}: {
  cpId: string;
  requestId?: string;
  close: () => void;
}) {
  const { me, send } = useStore();
  const d = useDraft({ counterpartyId: cpId, requestId });
  const [review, setReview] = React.useState(false);
  const submit = () => {
    send(d.transfer());
    close();
  };
  return (
    <section
      aria-label="Send files"
      className="flex flex-col gap-4 rounded-xl border-2 border-primary/40 p-4"
    >
      <h3 className="font-medium">
        {review
          ? "Check before you send"
          : `${d.request ? `Send “${d.request.title}”` : "Send files"} to ${me.staff ? d.cp!.name : "UK Operations"}`}
      </h3>
      {review ? (
        <Review d={d} />
      ) : (
        <>
          {d.options.length > 1 && !d.request ? (
            <LegalEntityField d={d} />
          ) : (
            me.staff && d.leId === undefined && <LegalEntityField d={d} />
          )}
          <FilesField d={d} />
          <WordsFields d={d} />
          <Warnings d={d} />
        </>
      )}
      <div className="flex gap-2">
        {me.staff && !review ? (
          <Button disabled={!d.ready} onClick={() => setReview(true)}>
            Review
          </Button>
        ) : (
          <Button disabled={!d.ready} onClick={submit}>
            {me.staff ? `Send to ${d.cp!.name}` : "Send"}
          </Button>
        )}
        <Button
          variant="ghost"
          onClick={() => (review ? setReview(false) : close())}
        >
          {review ? "Back" : "Cancel"}
        </Button>
      </div>
    </section>
  );
}
