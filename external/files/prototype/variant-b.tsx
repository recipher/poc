/**
 * PROTOTYPE (#1303) B, Worklist: opens on what needs doing, with everything
 * else in one searchable table and a record in a side panel. Sending is
 * three steps with the review as the last. An outsider gets one page, in the
 * order they need it: what we want, what's for them, what they've sent.
 */
import {
  ArrowLeftIcon,
  ChevronRightIcon,
  FunnelIcon,
} from "@heroicons/react/16/solid";
import { AppHeader } from "@poc/chrome/components/app-header";
import { Badge } from "@poc/ui/components/badge";
import { Button } from "@poc/ui/components/button";
import { Checkbox } from "@poc/ui/components/checkbox";
import { Input } from "@poc/ui/components/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@poc/ui/components/popover";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@poc/ui/components/sheet";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@poc/ui/components/table";
import { cn } from "@poc/ui/lib/utils";
import * as React from "react";

import { DownloadsLookup, Misdeliveries } from "./admin";
import {
  copies,
  counterparty,
  date,
  daysTo,
  type FileRequest,
  isOverdue,
  kindSummary,
  legalEntity,
  look,
  seesRequest,
  type Transfer,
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
import { Stream } from "./variant-c";

/**
 * D, B with C's page for each Counterparty: wherever staff see one's name, it
 * opens everything exchanged with them, with sending and asking from there.
 * A record opens as a page of its own too, in place of B's side panel.
 */
const NamesOpen = React.createContext(false);
export function VariantD() {
  return (
    <NamesOpen value={true}>
      <VariantB />
    </NamesOpen>
  );
}

/** A Counterparty's name, opening its page in D. */
function Who({ id }: { id: string }) {
  const { go, params } = useStore();
  const { name } = counterparty(id);
  if (!React.use(NamesOpen)) return name;
  const view = params.get("view") ?? "todo";
  const from =
    params.get("under") ??
    (view === "transfer" || view === "request" ? "todo" : view);
  return (
    <button
      type="button"
      className="text-left font-medium text-foreground underline decoration-muted-foreground/40 underline-offset-4 hover:decoration-current"
      onClick={() =>
        go({
          view: "person",
          cp: id,
          from,
          // Back returns to the record it was opened from.
          ...((view === "transfer" || view === "request") && {
            kind: view,
            record: params.get("id") ?? undefined,
          }),
        })
      }
    >
      {name}
    </button>
  );
}

export function VariantB() {
  const { me, params } = useStore();
  const view = params.get("view");
  if (view === "send")
    return (
      <Page>
        <Steps key={params.toString()} />
      </Page>
    );
  return me.staff ? (
    <Staff />
  ) : (
    <Page>
      <Outsider />
    </Page>
  );
}

function Page({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-svh flex-col">
      <AppHeader label="Files" />
      <main className="mx-auto w-full max-w-3xl p-6 pb-24">{children}</main>
    </div>
  );
}

/* Staff */

interface Todo {
  key: string;
  what: string;
  /** The Counterparty's id. */
  who: string;
  when: string;
  urgent?: boolean;
  open: () => void;
  action: string;
}

function Staff() {
  const { me, transfers, requests, params, go, setDialog } = useStore();
  const view = params.get("view") ?? "todo";
  const id = params.get("id");
  const t =
    view !== "misdeliveries"
      ? transfers.find((each) => each.id === id)
      : undefined;
  const r = requests.find((each) => each.id === id && seesRequest(each, me));
  const under =
    params.get("under") ??
    (view === "transfer" || view === "request" ? "todo" : view);
  const tabs = [
    ["todo", "To do"],
    ["everything", "Everything"],
    ...(me.administrator
      ? [
          ["misdeliveries", "Misdeliveries"],
          ["downloads", "Downloads"],
        ]
      : []),
  ] as [string, string][];
  const open = (kind: "transfer" | "request", at: string) => () =>
    go({ view: kind, id: at, under });
  const close = () => go({ view: under });
  const person = view === "person" ? params.get("cp") : null;
  const from = params.get("from") ?? "todo";
  // D opens a record as a page, where B slides it in over the section.
  const paged = React.use(NamesOpen);
  const record = paged ? (t ?? r) : undefined;

  const groups: { title: string; items: Todo[] }[] = [
    {
      title: "Possible mistakes",
      items: transfers.flatMap((each): Todo[] => {
        const l = look(each, me);
        if (each.reported && l.canAnswer)
          return [
            {
              key: each.id,
              what: "Says this isn't for them",
              who: l.cp.id,
              when: `reported ${due(each.reported.at)}`,
              urgent: true,
              action: "Answer",
              open: open("transfer", each.id),
            },
          ];
        const left =
          each.misdelivery && (l.sending || me.administrator)
            ? copies(each).filter((c) => !c.confirmedAt && !c.settled)
            : [];
        if (left.length)
          return [
            {
              key: each.id,
              what: left.some((c) => c.unable)
                ? "Can't confirm that copies were deleted"
                : `${left.length} ${left.length === 1 ? "person hasn't" : "people haven't"} confirmed they deleted copies`,
              urgent: left.some((c) => c.unable),
              who: l.cp.id,
              when: `recalled ${due(each.misdelivery!.at)}`,
              action: "See who",
              open: open("transfer", each.id),
            },
          ];
        return [];
      }),
    },
    {
      title: "Needs a team",
      items: me.administrator
        ? transfers
            .filter((each) => !look(each, me).team)
            .map((each) => ({
              key: each.id,
              what: each.title,
              who: each.counterpartyId,
              when: `sent ${due(each.sentAt)}`,
              action: "Give to a team",
              open: () => setDialog({ type: "team", id: each.id }),
            }))
        : [],
    },
    {
      title: "New for you",
      items: transfers
        .filter((each) => look(each, me).unopened)
        .map((each) => ({
          key: each.id,
          what: `${each.title} (${kindSummary(each.files)})`,
          who: each.counterpartyId,
          when: `sent ${due(each.sentAt)}`,
          action: "Open",
          open: open("transfer", each.id),
        })),
    },
    {
      title: "Requests to close or chase",
      items: me.team
        ? requests
            .filter((each) => each.status === "Open" && seesRequest(each, me))
            .flatMap((each): Todo[] => {
              const answered = transfers.some(
                (x) => x.requestId === each.id && x.status === "Available",
              );
              if (!answered && !isOverdue(each)) return [];
              return [
                {
                  key: each.id,
                  what: each.title,
                  who: each.counterpartyId,
                  when: answered
                    ? "files received"
                    : `was due ${due(each.due!)}`,
                  urgent: !answered,
                  action: answered ? "Check and complete" : "Chase",
                  open: open("request", each.id),
                },
              ];
            })
        : [],
    },
    {
      title: "Expiring before anyone has collected them",
      items: transfers
        .filter((each) => {
          const l = look(each, me);
          return (
            // An Administrator outside the team sees only mistakes, and what needs a team.
            !l.adminOnly &&
            l.sending &&
            each.status === "Available" &&
            !l.collected &&
            daysTo(each.expires) <= 7
          );
        })
        .map((each) => ({
          key: each.id,
          what: each.title,
          who: each.counterpartyId,
          when: `expires ${due(each.expires)}`,
          action: "Open",
          open: open("transfer", each.id),
        })),
    },
  ].filter((g) => g.items.length);

  return (
    <div className="flex min-h-svh flex-col">
      <AppHeader
        label="Files"
        action={
          // A Counterparty's page has its own, which know who it is.
          me.team && !person && !record ? (
            <div className="flex gap-2">
              <Button
                variant="outline"
                onClick={() => setDialog({ type: "request" })}
              >
                Ask
              </Button>
              <Button onClick={() => go({ view: "send" })}>Send</Button>
            </div>
          ) : undefined
        }
        sections={tabs.map(([key, label]) => ({
          label,
          href: key,
          current: key === (person ? from : under),
        }))}
        renderLink={({ href, ...props }) => (
          <button type="button" {...props} onClick={() => go({ view: href })} />
        )}
      />
      <main className="p-6 pb-24">
        {person ? (
          <div className="-mt-6">
            <Stream
              key={person}
              cpId={person}
              back={() => {
                const record = params.get("record");
                go(
                  record
                    ? {
                        view: params.get("kind") ?? "transfer",
                        id: record,
                        under: from,
                      }
                    : { view: from },
                );
              }}
            />
          </div>
        ) : record ? (
          <div className="flex max-w-5xl flex-col gap-5">
            <Button
              variant="ghost"
              size="sm"
              className="self-start"
              onClick={close}
            >
              <ArrowLeftIcon className="size-4" />
              Back
            </Button>
            {t ? <TransferPage t={t} /> : r && <RequestPage r={r} />}
          </div>
        ) : under === "misdeliveries" ? (
          <Misdeliveries />
        ) : under === "downloads" ? (
          <DownloadsLookup />
        ) : under === "everything" ? (
          <Everything open={open} />
        ) : (
          <div className="flex max-w-5xl flex-col gap-8">
            {!groups.length && (
              <p className="text-muted-foreground">Nothing needs you now.</p>
            )}
            {groups.map((g) => (
              <section key={g.title}>
                <h2 className="mb-2 font-medium">
                  {g.title}{" "}
                  <span className="text-muted-foreground">
                    {g.items.length}
                  </span>
                </h2>
                <ul className="divide-y rounded-md border">
                  {g.items.map((i) => (
                    <li
                      key={i.key}
                      className="grid items-center gap-x-4 gap-y-1 px-4 py-3 text-sm sm:grid-cols-[12rem_1fr_auto_10rem]"
                    >
                      <span className="font-medium">
                        <Who id={i.who} />
                      </span>
                      <span>{i.what}</span>
                      <span
                        className={cn(
                          "text-muted-foreground",
                          i.urgent && "font-medium text-destructive",
                        )}
                      >
                        {i.when}
                      </span>
                      <Button
                        size="sm"
                        variant={i.urgent ? "default" : "outline"}
                        onClick={i.open}
                      >
                        {i.action}
                      </Button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
      </main>
      <Sheet
        open={!paged && (!!t || !!r)}
        onOpenChange={(on) => !on && close()}
      >
        <SheetContent className="overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-2xl">
          {t ? <TransferPanel t={t} /> : r ? <RequestPanel r={r} /> : null}
        </SheetContent>
      </Sheet>
    </div>
  );
}

/** What a Transfer's badges say, for the Status filter: as `TransferBadges`. */
function transferStatuses(
  t: Transfer,
  l: ReturnType<typeof look>,
  admin: boolean,
) {
  return [
    t.reported
      ? "Reported"
      : t.status === "Available" && l.collected
        ? "Collected"
        : t.status,
    ...(t.misdelivery && (l.sending || admin) ? ["Misdelivery"] : []),
    ...(!l.team && admin ? ["Needs a team"] : []),
  ];
}

interface FilterOption {
  value: string;
  label: string;
  detail?: string;
  count: number;
}

/** D's column heading that filters its column, by any of what's ticked. */
function FilterHead({
  label,
  options,
  chosen,
  onChange,
  search,
}: {
  label: string;
  options: FilterOption[];
  chosen: string[];
  onChange: (chosen: string[]) => void;
  search?: string;
}) {
  const [q, setQ] = React.useState("");
  const on = chosen.length > 0;
  const shown = options.filter((o) =>
    `${o.label} ${o.detail ?? ""}`.toLowerCase().includes(q.toLowerCase()),
  );
  return (
    <TableHead>
      <Popover onOpenChange={() => setQ("")}>
        <PopoverTrigger asChild>
          <Button
            size="sm"
            variant={on ? "secondary" : "ghost"}
            className="-ml-2.5"
            aria-label={`Filter by ${label.toLowerCase()}${on ? `, ${chosen.length} chosen` : ""}`}
          >
            {label}
            <FunnelIcon
              className={cn("size-3", !on && "text-muted-foreground/60")}
            />
            {on && <span className="tabular-nums">{chosen.length}</span>}
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-72 gap-1 p-2">
          {search && (
            <Input
              aria-label={search}
              placeholder={search}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              className="mb-1"
            />
          )}
          <div
            role="group"
            aria-label={label}
            className="flex max-h-72 flex-col overflow-y-auto"
          >
            {shown.map((o) => (
              <label
                key={o.value}
                className="flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-sm font-normal hover:bg-muted"
              >
                <Checkbox
                  checked={chosen.includes(o.value)}
                  onCheckedChange={(ticked) =>
                    onChange(
                      ticked
                        ? [...chosen, o.value]
                        : chosen.filter((each) => each !== o.value),
                    )
                  }
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{o.label}</span>
                  {o.detail && (
                    <span className="block truncate text-xs text-muted-foreground">
                      {o.detail}
                    </span>
                  )}
                </span>
                <span className="text-muted-foreground tabular-nums">
                  {o.count}
                </span>
              </label>
            ))}
            {!shown.length && (
              <p className="px-2 py-1.5 text-sm text-muted-foreground">
                Nothing matches.
              </p>
            )}
          </div>
          {on && (
            <Button
              size="sm"
              variant="ghost"
              className="justify-start"
              onClick={() => onChange([])}
            >
              Clear
            </Button>
          )}
        </PopoverContent>
      </Popover>
    </TableHead>
  );
}

function Everything({
  open,
}: {
  open: (kind: "transfer" | "request", id: string) => () => void;
}) {
  const { me, transfers, requests, params, go } = useStore();
  const filterable = React.use(NamesOpen);
  const q = params.get("f-q") ?? "";
  const chosen = (key: string) =>
    filterable ? (params.get(key)?.split(",") ?? []) : [];
  const ways = chosen("f-way");
  const people = chosen("f-who");
  const entities = chosen("f-le");
  const statuses = chosen("f-status");
  const set = (key: string) => (values: string[]) =>
    go({ [key]: values.join(",") || undefined }, true);
  const clear = () =>
    go(
      {
        "f-q": undefined,
        "f-way": undefined,
        "f-who": undefined,
        "f-le": undefined,
        "f-status": undefined,
      },
      true,
    );
  const all = [
    ...transfers.map((t) => {
      const l = look(t, me);
      return {
        id: t.id,
        kind: "transfer" as const,
        at: t.sentAt,
        way: l.sending ? "Sent" : t.dir === "out" ? "Sent" : "Received",
        title: l.title,
        who: l.cp.name,
        cp: l.cp.id,
        le: legalEntity(t.legalEntityId)?.name ?? "None",
        statuses: transferStatuses(t, l, me.administrator),
        badges: <TransferBadges t={t} />,
      };
    }),
    ...requests
      .filter((r) => seesRequest(r, me))
      .map((r) => ({
        id: r.id,
        kind: "request" as const,
        at: r.madeAt,
        way: "Asked",
        title: r.title,
        who: counterparty(r.counterpartyId).name,
        cp: r.counterpartyId,
        le: legalEntity(r.legalEntityId)!.name,
        statuses: [isOverdue(r) ? "Overdue" : r.status] as string[],
        badges: <RequestBadges r={r} />,
      })),
  ]
    .filter((x) =>
      `${x.title} ${x.who} ${x.le} ${x.way}`
        .toLowerCase()
        .includes(q.toLowerCase()),
    )
    .sort((a, b) => b.at.localeCompare(a.at));
  type Row = (typeof all)[number];
  const passes = {
    way: (x: Row) => !ways.length || ways.includes(x.way),
    who: (x: Row) => !people.length || people.includes(x.cp),
    le: (x: Row) => !entities.length || entities.includes(x.le),
    status: (x: Row) =>
      !statuses.length || x.statuses.some((s) => statuses.includes(s)),
  };
  const rows = all.filter(
    (x) => passes.way(x) && passes.who(x) && passes.le(x) && passes.status(x),
  );
  /** A column's options, each with how many rows the other filters leave it. */
  const options = (
    values: (x: Row) => string[],
    others: ((x: Row) => boolean)[],
    ticked: string[],
    order?: string[],
  ) => {
    const left = all.filter((x) => others.every((pass) => pass(x)));
    const found = [...new Set([...all.flatMap(values), ...ticked])];
    if (order) found.sort((a, b) => order.indexOf(a) - order.indexOf(b));
    return found.map((value) => ({
      value,
      label: value,
      count: left.filter((x) => values(x).includes(value)).length,
    }));
  };
  const filtered = !!(
    ways.length ||
    people.length ||
    entities.length ||
    statuses.length
  );
  return (
    <div className="flex flex-col gap-4">
      <Input
        className="max-w-sm"
        aria-label="Search"
        placeholder="Search by title, person or legal entity"
        value={q}
        onChange={(e) => go({ "f-q": e.target.value || undefined }, true)}
      />
      {filterable && (filtered || q) && (
        <p className="text-sm text-muted-foreground" aria-live="polite">
          {rows.length} found.{" "}
          <button
            type="button"
            className="text-foreground underline underline-offset-4"
            onClick={clear}
          >
            Clear filters
          </button>
        </p>
      )}
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Date</TableHead>
            {filterable ? (
              <FilterHead
                label="Type"
                chosen={ways}
                onChange={set("f-way")}
                options={options(
                  (x) => [x.way],
                  [passes.who, passes.le, passes.status],
                  ways,
                  ["Received", "Sent", "Asked"],
                )}
              />
            ) : (
              <TableHead />
            )}
            <TableHead>Title</TableHead>
            {filterable ? (
              <FilterHead
                label="Who"
                search="Search by name or email"
                chosen={people}
                onChange={set("f-who")}
                options={options(
                  (x) => [x.cp],
                  [passes.way, passes.le, passes.status],
                  people,
                )
                  .map((o) => ({
                    ...o,
                    label: counterparty(o.value).name,
                    detail: counterparty(o.value).detail,
                  }))
                  .sort((a, b) => a.label.localeCompare(b.label))}
              />
            ) : (
              <TableHead>Who</TableHead>
            )}
            {filterable ? (
              <FilterHead
                label="Legal entity"
                search="Search by name"
                chosen={entities}
                onChange={set("f-le")}
                options={options(
                  (x) => [x.le],
                  [passes.way, passes.who, passes.status],
                  entities,
                ).sort((a, b) => a.label.localeCompare(b.label))}
              />
            ) : (
              <TableHead>Legal entity</TableHead>
            )}
            {filterable ? (
              <FilterHead
                label="Status"
                chosen={statuses}
                onChange={set("f-status")}
                options={options(
                  (x) => x.statuses,
                  [passes.way, passes.who, passes.le],
                  statuses,
                  [
                    "Checking",
                    "Available",
                    "Collected",
                    "Reported",
                    "Refused",
                    "Recalled",
                    "Misdelivery",
                    "Expired",
                    "Erased",
                    "Needs a team",
                    "Open",
                    "Overdue",
                    "Completed",
                    "Cancelled",
                  ],
                )}
              />
            ) : (
              <TableHead>Status</TableHead>
            )}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((x) => (
            <TableRow key={x.id}>
              <TableCell>{date(x.at)}</TableCell>
              <TableCell className="text-muted-foreground">{x.way}</TableCell>
              <TableCell>
                <button
                  className="font-medium underline-offset-4 hover:underline"
                  onClick={open(x.kind, x.id)}
                >
                  {x.title}
                </button>
              </TableCell>
              <TableCell>
                <Who id={x.cp} />
              </TableCell>
              <TableCell>{x.le}</TableCell>
              <TableCell>{x.badges}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function TransferPanel({ t }: { t: Transfer }) {
  const { me } = useStore();
  const l = look(t, me);
  return (
    <>
      <SheetHeader>
        <SheetTitle className="text-xl">{l.title}</SheetTitle>
        <SheetDescription>
          {l.sending ? "To" : t.dir === "out" ? `${l.from} to` : "From"}{" "}
          <Who id={l.cp.id} /> ({l.cp.detail}).{" "}
          {legalEntity(t.legalEntityId)?.name ?? "No legal entity"}. Sent{" "}
          {date(t.sentAt)} by {t.sentBy}
          {t.status === "Available" && `, expires ${date(t.expires)}`}.
        </SheetDescription>
        <TransferBadges t={t} />
      </SheetHeader>
      <div className="flex flex-col gap-5 px-4 pb-24">
        <TransferNotice t={t} />
        {t.message && t.status === "Available" && !l.adminOnly && (
          <blockquote className="border-l-2 pl-3 text-sm">
            {t.message}
          </blockquote>
        )}
        <FileList t={t} />
        {t.misdelivery && (
          <section className="flex flex-col gap-2">
            <h3 className="font-medium">Copies to be deleted</h3>
            <CopiesList t={t} />
          </section>
        )}
        <TransferActions t={t} />
        <details className="text-sm">
          <summary className="cursor-pointer font-medium">
            Downloads and what happened
          </summary>
          <div className="mt-3 flex flex-col gap-4">
            <DownloadsTable t={t} />
            <Timeline t={t} />
          </div>
        </details>
      </div>
    </>
  );
}

function RequestPanel({ r }: { r: FileRequest }) {
  const { me, transfers, closeRequest, setDialog, go } = useStore();
  const answers = transfers.filter((t) => t.requestId === r.id);
  return (
    <>
      <SheetHeader>
        <SheetTitle className="text-xl">{r.title}</SheetTitle>
        <SheetDescription>
          Asked of <Who id={r.counterpartyId} /> on {date(r.madeAt)} by{" "}
          {r.madeBy}, for {r.kinds.join(" and ")}
          {r.due && `. Due ${date(r.due)}`}.
        </SheetDescription>
        <RequestBadges r={r} />
      </SheetHeader>
      <div className="flex flex-col gap-5 px-4 pb-24">
        <h3 className="font-medium">Received</h3>
        {answers.map((t) => (
          <section key={t.id} className="flex flex-col gap-2">
            <button
              className="flex items-center gap-2 text-sm font-medium"
              onClick={() => go({ view: "transfer", id: t.id, under: "todo" })}
            >
              {t.title}, {date(t.sentAt)} <TransferBadges t={t} />
              <ChevronRightIcon className="size-4" />
            </button>
            <FileList t={t} />
          </section>
        ))}
        {!answers.length && (
          <p className="text-sm text-muted-foreground">Nothing yet.</p>
        )}
        {r.status === "Open" && me.team && (
          <div className="flex gap-2">
            <Button onClick={() => closeRequest(r.id, "Completed")}>
              Complete
            </Button>
            <Button
              variant="outline"
              onClick={() => setDialog({ type: "request", id: r.id })}
            >
              Edit
            </Button>
            <Button
              variant="ghost"
              onClick={() => closeRequest(r.id, "Cancelled")}
            >
              Cancel request
            </Button>
          </div>
        )}
      </div>
    </>
  );
}

/* D's pages for a record: what to do about it on the left, about it on the right */

function RecordColumns({
  main,
  aside,
}: {
  main: React.ReactNode;
  aside: React.ReactNode;
}) {
  return (
    <div className="grid items-start gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <div className="flex min-w-0 flex-col gap-6">{main}</div>
      <aside className="flex flex-col gap-4 text-sm lg:border-l lg:pl-6">
        {aside}
      </aside>
    </div>
  );
}
function Fact({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <p className="text-muted-foreground">{label}</p>
      <div>{children}</div>
    </div>
  );
}

function TransferPage({ t }: { t: Transfer }) {
  const { me, requests, params, go } = useStore();
  const l = look(t, me);
  const r = requests.find((each) => each.id === t.requestId);
  return (
    <>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-xl font-semibold">{l.title}</h2>
          <TransferBadges t={t} />
        </div>
        <TransferActions t={t} />
      </header>
      <RecordColumns
        main={
          <>
            <TransferNotice t={t} />
            {t.message &&
              t.status === "Available" &&
              !l.adminOnly &&
              !l.hidden && (
                <blockquote className="border-l-2 pl-3 text-sm">
                  {t.message}
                </blockquote>
              )}
            <section className="flex flex-col gap-2">
              <h3 className="font-medium">Files</h3>
              <FileList t={t} />
              {l.adminOnly && (
                <p className="text-sm text-muted-foreground">
                  Only members of {l.team ?? "its operations team"} can read the
                  message or download the files.
                </p>
              )}
            </section>
            {t.misdelivery && (l.sending || me.administrator) && (
              <section className="flex flex-col gap-2">
                <h3 className="font-medium">Copies to be deleted</h3>
                <CopiesList t={t} />
              </section>
            )}
            <section className="flex flex-col gap-2">
              <h3 className="font-medium">What happened</h3>
              <Timeline t={t} />
            </section>
          </>
        }
        aside={
          <>
            <Fact label={t.dir === "out" ? "To" : "From"}>
              <Who id={l.cp.id} />
              <p className="text-muted-foreground">{l.cp.type}</p>
              <p className="break-words text-muted-foreground">{l.cp.detail}</p>
            </Fact>
            <Fact label="Sent">
              {date(t.sentAt)} by {t.sentBy}
            </Fact>
            <Fact label="Legal entity">
              {legalEntity(t.legalEntityId)?.name ?? "None"}
            </Fact>
            <Fact label="Operations team">{l.team ?? "None yet"}</Fact>
            {t.status === "Available" && (
              <Fact label="Expires">{date(t.expires)}</Fact>
            )}
            {r && (
              <Fact label="Answers">
                <button
                  type="button"
                  className="text-left underline underline-offset-4"
                  onClick={() =>
                    go({
                      view: "request",
                      id: r.id,
                      under: params.get("under") ?? undefined,
                    })
                  }
                >
                  {r.title}
                </button>
              </Fact>
            )}
          </>
        }
      />
    </>
  );
}

function RequestPage({ r }: { r: FileRequest }) {
  const { me, transfers, closeRequest, setDialog, go, params } = useStore();
  const answers = transfers.filter((t) => t.requestId === r.id);
  return (
    <>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-xl font-semibold">{r.title}</h2>
          <RequestBadges r={r} />
        </div>
        {r.status === "Open" && me.team && (
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="ghost"
              onClick={() => closeRequest(r.id, "Cancelled")}
            >
              Cancel request
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setDialog({ type: "request", id: r.id })}
            >
              Edit
            </Button>
            <Button size="sm" onClick={() => closeRequest(r.id, "Completed")}>
              Complete
            </Button>
          </div>
        )}
      </header>
      <RecordColumns
        main={
          <>
            <h3 className="font-medium">Received</h3>
            {!answers.length && (
              <p className="text-sm text-muted-foreground">Nothing yet.</p>
            )}
            {answers.map((t) => (
              <section key={t.id} className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <button
                    type="button"
                    className="font-medium underline underline-offset-4"
                    onClick={() =>
                      go({
                        view: "transfer",
                        id: t.id,
                        under: params.get("under") ?? undefined,
                      })
                    }
                  >
                    {look(t, me).title}
                  </button>
                  <span className="text-muted-foreground">
                    {date(t.sentAt)}
                  </span>
                  <TransferBadges t={t} />
                </div>
                <FileList t={t} />
              </section>
            ))}
          </>
        }
        aside={
          <>
            <Fact label="Asked of">
              <Who id={r.counterpartyId} />
              <p className="break-words text-muted-foreground">
                {counterparty(r.counterpartyId).detail}
              </p>
            </Fact>
            <Fact label="Asked">
              {date(r.madeAt)} by {r.madeBy}
            </Fact>
            <Fact label="Wanted">{r.kinds.join(", ")}</Fact>
            {r.due && <Fact label="Due">{date(r.due)}</Fact>}
            <Fact label="Legal entity">
              {legalEntity(r.legalEntityId)!.name}
            </Fact>
          </>
        }
      />
    </>
  );
}

/* Outsiders: one page, nothing to navigate */

function Outsider() {
  const { me, transfers, requests, params, go } = useStore();
  const id = params.get("id");
  const wanted = requests.filter(
    (r) => seesRequest(r, me) && r.status === "Open",
  );
  const received = transfers.filter((t) => !look(t, me).sending);
  const sent = transfers.filter((t) => look(t, me).sending);
  const urgent = received.filter((t) => look(t, me).mustConfirm);
  const target = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    void target.current?.scrollIntoView({ block: "center" });
  }, [id]);
  const card = (t: Transfer) => {
    const l = look(t, me);
    const open = id === t.id || (l.canDownload && !l.sending) || l.mustConfirm;
    return (
      <div
        key={t.id}
        ref={id === t.id ? target : undefined}
        className={cn(
          "flex flex-col gap-3 rounded-lg border p-4",
          id === t.id && "ring-2 ring-ring",
        )}
      >
        <button
          className="flex items-start justify-between gap-3 text-left"
          onClick={() => go({ id: id === t.id ? undefined : t.id }, true)}
        >
          <span>
            <span
              className={cn(
                "block font-medium",
                l.hidden && "text-muted-foreground",
              )}
            >
              {l.title}
            </span>
            <span className="text-sm text-muted-foreground">
              {l.sending ? `Sent by ${t.sentBy}` : `From ${l.from}`} ·{" "}
              {date(t.sentAt)}
              {t.status === "Available" && ` · expires ${due(t.expires)}`}
            </span>
          </span>
          <TransferBadges t={t} />
        </button>
        {(open || t.status === "Checking" || t.status === "Refused") && (
          <TransferNotice t={t} />
        )}
        {open && t.message && t.status === "Available" && (
          <p className="text-sm">{t.message}</p>
        )}
        {open && <FileList t={t} big={!l.sending} />}
        {open && <TransferActions t={t} />}
      </div>
    );
  };
  return (
    <div className="flex flex-col gap-10">
      {urgent.map(card)}
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">We need from you</h2>
        {!wanted.length && (
          <p className="text-sm text-muted-foreground">
            Nothing at the moment.
          </p>
        )}
        {wanted.map((r) => {
          const answers = sent.filter((t) => t.requestId === r.id);
          const ok = answers.some(
            (t) => t.status === "Available" || t.status === "Checking",
          );
          return (
            <div
              key={r.id}
              ref={id === r.id ? target : undefined}
              className={cn(
                "flex flex-wrap items-center justify-between gap-4 rounded-lg border p-4",
                id === r.id && "ring-2 ring-ring",
                !ok && "bg-muted/40",
              )}
            >
              <div>
                <p className="font-medium">{r.title}</p>
                <p className="text-sm text-muted-foreground">
                  {r.kinds.join(" and ")}
                  {r.due && (
                    <span
                      className={cn(
                        isOverdue(r) && !ok && "font-medium text-destructive",
                      )}
                    >
                      {" "}
                      · {isOverdue(r) ? "was due" : "due"} {due(r.due)}
                    </span>
                  )}
                </p>
                {ok ? (
                  <Badge className="mt-1" variant="secondary">
                    You've sent something. We'll check it.
                  </Badge>
                ) : (
                  answers.length > 0 && (
                    <p className="mt-1 text-sm text-destructive">
                      What you sent wasn't accepted. Please send it again.
                    </p>
                  )
                )}
              </div>
              <Button
                variant={ok ? "outline" : "default"}
                onClick={() => go({ view: "send", request: r.id })}
              >
                {ok ? "Send more" : "Send files"}
              </Button>
            </div>
          );
        })}
      </section>
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">For you</h2>
        {received.filter((t) => !urgent.includes(t)).map(card)}
        {!received.length && (
          <p className="text-sm text-muted-foreground">Nothing yet.</p>
        )}
      </section>
      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">You sent</h2>
          <Button
            size="sm"
            variant="outline"
            onClick={() => go({ view: "send" })}
          >
            Send something else
          </Button>
        </div>
        {sent.map(card)}
        {!sent.length && (
          <p className="text-sm text-muted-foreground">Nothing yet.</p>
        )}
      </section>
    </div>
  );
}

/* Sending, in steps */

function Steps() {
  const { me, params, go, send } = useStore();
  const d = useDraft({
    requestId: params.get("request") ?? undefined,
    counterpartyId: params.get("to") ?? undefined,
  });
  const names = me.staff
    ? ["Who", "Files", "Check and send"]
    : d.options.length > 1 && !d.request
      ? ["About", "Files"]
      : ["Files"];
  const [step, setStep] = React.useState(d.request && me.staff ? 1 : 0);
  const name = names[step]!;
  const last = step === names.length - 1;
  const ok = name === "Who" || name === "About" ? d.chosen : d.ready;
  return (
    <div className="flex flex-col gap-6">
      <div>
        <p className="text-sm text-muted-foreground">
          {names.length > 1 && `Step ${step + 1} of ${names.length}`}
        </p>
        <h2 className="text-xl font-semibold">
          {name === "Who"
            ? "Who are you sending to?"
            : name === "About"
              ? "What's it about?"
              : name === "Files"
                ? d.request
                  ? d.request.title
                  : "What are you sending?"
                : "Is this right?"}
        </h2>
        {name === "Files" && (
          <p className="mt-1 text-sm">
            To{" "}
            <span className="font-medium">
              {me.staff ? `${d.cp!.name}, ${d.cp!.detail}` : "UK Operations"}
            </span>
          </p>
        )}
      </div>
      {name === "Who" && (
        <>
          <LegalEntityField d={d} />
          <CounterpartyPicker d={d} />
          <Warnings d={d} />
        </>
      )}
      {name === "About" && <LegalEntityField d={d} />}
      {name === "Files" && (
        <>
          <FilesField d={d} />
          <WordsFields d={d} />
        </>
      )}
      {name === "Check and send" && d.ready && <Review d={d} />}
      <div className="flex justify-between border-t pt-4">
        <Button
          variant="ghost"
          onClick={() => (step ? setStep(step - 1) : go({}))}
        >
          {step ? "Back" : "Cancel"}
        </Button>
        <Button
          disabled={!ok}
          onClick={() =>
            last
              ? go({
                  view: "transfer",
                  id: send(d.transfer()),
                  under: "everything",
                })
              : setStep(step + 1)
          }
        >
          {last ? (me.staff ? `Send to ${d.cp?.name}` : "Send") : "Next"}
        </Button>
      </div>
    </div>
  );
}
