/** PROTOTYPE (#1303), throwaway: the parts every variant draws with. Layout is each variant's own. */
import {
  ArrowDownTrayIcon,
  CheckCircleIcon,
  DocumentIcon,
  ExclamationTriangleIcon,
  XMarkIcon,
} from "@heroicons/react/16/solid";
import { Alert, AlertDescription, AlertTitle } from "@poc/ui/components/alert";
import { Badge } from "@poc/ui/components/badge";
import { Button } from "@poc/ui/components/button";
import { Input } from "@poc/ui/components/input";
import { Label } from "@poc/ui/components/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { Textarea } from "@poc/ui/components/textarea";
import { cn } from "@poc/ui/lib/utils";
import * as React from "react";

import {
  addDays,
  copies,
  counterparties,
  counterparty,
  date,
  daysTo,
  type FileRequest,
  isOverdue,
  type Kind,
  keptDays,
  kinds,
  legalEntities,
  legalEntity,
  look,
  time,
  type Transfer,
} from "./model";
import { useStore } from "./store";

const amber = "bg-amber-500/15 text-amber-700 dark:text-amber-400";
const green = "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400";

export function TransferBadges({ t }: { t: Transfer }) {
  const { me } = useStore();
  const l = look(t, me);
  return (
    <span className="flex flex-wrap items-center gap-1">
      {!(t.status === "Available" && (l.collected || t.reported)) && (
        <Badge
          variant={
            t.status === "Refused"
              ? "destructive"
              : t.status === "Checking"
                ? "outline"
                : "secondary"
          }
          className={cn(t.status === "Available" && green)}
        >
          {t.status}
        </Badge>
      )}
      {t.status === "Available" && l.collected && !t.reported && (
        <Badge className={green}>Collected</Badge>
      )}
      {t.reported && <Badge className={amber}>Reported</Badge>}
      {t.misdelivery && l.sending && (
        <Badge variant="destructive">Misdelivery</Badge>
      )}
      {t.misdelivery && !l.sending && me.administrator && (
        <Badge variant="destructive">Misdelivery</Badge>
      )}
      {!l.team && me.administrator && (
        <Badge className={amber}>Needs a team</Badge>
      )}
    </span>
  );
}

export function RequestBadges({ r }: { r: FileRequest }) {
  return isOverdue(r) ? (
    <Badge variant="destructive">Overdue</Badge>
  ) : (
    <Badge variant="secondary" className={cn(r.status === "Open" && green)}>
      {r.status}
    </Badge>
  );
}

export function due(iso: string) {
  const days = daysTo(iso);
  return days === 0
    ? "today"
    : days === 1
      ? "tomorrow"
      : days === -1
        ? "yesterday"
        : date(iso);
}

/** What the state of a Transfer means for this reader, and the one thing to do about it. */
export function TransferNotice({ t }: { t: Transfer }) {
  const { me, setDialog, confirmDeleted } = useStore();
  const l = look(t, me);
  const box = (
    title: string,
    body: React.ReactNode,
    tone?: "amber" | "red",
    action?: React.ReactNode,
  ) => (
    <Alert
      variant={tone === "red" ? "destructive" : "default"}
      className={cn(tone === "amber" && "border-amber-500/40 bg-amber-500/5")}
    >
      {tone ? (
        <ExclamationTriangleIcon className="size-4" />
      ) : (
        <CheckCircleIcon className="size-4" />
      )}
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>
        <div>{body}</div>
        {action && <div className="mt-3 flex flex-wrap gap-2">{action}</div>}
      </AlertDescription>
    </Alert>
  );
  if (l.mustConfirm) {
    const told = t.unable?.find((c) => c.who === me.name);
    return box(
      told
        ? "You've told us you can't confirm this"
        : "These files weren't meant for you",
      told ? (
        <>
          <p>“{told.note}”</p>
          <p>
            An Administrator will contact you. If you've since deleted every
            copy, tell us here.
          </p>
        </>
      ) : (
        `${l.from} sent them to you by mistake. Please delete every copy you downloaded, then tell us you have.`
      ),
      told ? "amber" : "red",
      <>
        <Button
          size="sm"
          className="h-auto min-h-8 shrink py-1.5 text-left whitespace-normal"
          onClick={() => confirmDeleted(t.id)}
        >
          I've deleted my copies and not passed them on
        </Button>
        {!told && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => setDialog({ type: "unable", id: t.id })}
          >
            I can't confirm this
          </Button>
        )}
      </>,
    );
  }
  if (t.reported)
    return l.canAnswer
      ? box(
          `${t.reported.by} says this isn't for them`,
          <>
            {t.reported.note && <p>“{t.reported.note}”</p>}
            <p>
              Reported {time(t.reported.at)}. They can't download it until you
              answer. If it was a mistake, it may need reporting within 72
              hours.
            </p>
          </>,
          "amber",
          <Button
            size="sm"
            onClick={() => setDialog({ type: "answer", id: t.id })}
          >
            Answer
          </Button>,
        )
      : box(
          `Reported as not for ${me.staff ? "this team" : "you"}`,
          `${t.reported.by} reported it ${time(t.reported.at)}. Downloads are stopped until ${l.from} answers.`,
          "amber",
        );
  if (t.status === "Checking")
    return box(
      "We're checking these files",
      `This takes a few minutes. ${l.other} can't see them yet, so if something's wrong, recall it now and they never will.`,
    );
  if (t.status === "Refused")
    return box(
      "These files weren't accepted",
      <>
        <p>
          {t.ended?.reason}.{" "}
          {l.sending
            ? `Remove it and send them all again: ${l.other} hasn't received any of them.`
            : "None of the files reached you. Ask for them again if you need to."}
        </p>
      </>,
      "red",
    );
  if (t.status === "Erased")
    return box(
      "Erased",
      <>
        An Administrator removed the files, title and file names on{" "}
        {date(t.ended!.at)}.{me.staff && ` Reason: ${t.ended!.reason}.`}
      </>,
    );
  if (t.status === "Recalled" || (t.misdelivery && l.hidden))
    return l.hidden
      ? box(
          "Taken back by the sender",
          `${l.from} took this back on ${date((t.ended ?? t.misdelivery!).at)}, so you can't download it.${t.confirmed.some((c) => c.who === me.name) ? " You've confirmed that you deleted your copies." : ""}`,
        )
      : box(
          `Recalled by ${t.ended!.by}`,
          <>
            {t.ended!.reason}
            {t.ended!.note && `: “${t.ended!.note}”`}.{" "}
            {t.wasAvailable
              ? `${l.other} sees only that it was taken back.`
              : `${l.other} never saw it.`}
          </>,
        );
  if (t.status === "Expired")
    return box(
      "The files have expired",
      `They were deleted after ${date(t.expires)}. ${l.sending ? "Send them again if they're still needed." : `Ask ${l.from} if you still need them.`}`,
    );
  if (l.unopened && daysTo(t.expires) <= 7)
    return box(
      `Expires ${due(t.expires)}`,
      "Nobody can extend this, so download the files before then.",
      "amber",
    );
  return null;
}

/** A Transfer's files, each with its button, or its name hidden. */
export function FileList({ t, big }: { t: Transfer; big?: boolean }) {
  const { me, download } = useStore();
  const l = look(t, me);
  return (
    <ul className="divide-y rounded-md border">
      {t.files.map((file, i) => {
        const first = t.downloads.find(
          (d) => d.file === i && d.side === "receiving",
        );
        return (
          <li
            key={i}
            className={cn(
              "flex items-center gap-3 px-3 text-sm",
              big ? "py-4" : "py-2.5",
            )}
          >
            <DocumentIcon className="size-4 shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">
                {l.hidden ? (
                  <span className="text-muted-foreground">
                    File name hidden
                  </span>
                ) : (
                  file.name
                )}
              </span>
              <span className="text-muted-foreground">
                {file.kind} · {file.size}
                {l.sending &&
                  t.wasAvailable &&
                  (first
                    ? ` · collected ${date(first.at)}`
                    : " · not collected")}
              </span>
              {file.problem && (
                <span className="block text-destructive">{file.problem}</span>
              )}
            </span>
            {l.canDownload && (
              <Button
                size="sm"
                variant={big || (!l.sending && !first) ? "default" : "outline"}
                onClick={() => download(t, i)}
              >
                <ArrowDownTrayIcon className="size-4" />
                Download
              </Button>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** The acts besides downloading, quietest last. */
export function TransferActions({ t }: { t: Transfer }) {
  const { me, setDialog } = useStore();
  const l = look(t, me);
  const open = (type: "recall" | "report" | "mark" | "erase" | "team") => () =>
    setDialog({ type, id: t.id });
  return (
    <div className="flex flex-wrap gap-2">
      {!l.team && me.administrator && (
        <Button size="sm" onClick={open("team")}>
          Give to a team
        </Button>
      )}
      {l.canRecall && (
        <Button size="sm" variant="outline" onClick={open("recall")}>
          Recall
        </Button>
      )}
      {l.canReport && (
        <Button size="sm" variant="outline" onClick={open("report")}>
          This isn't for us
        </Button>
      )}
      {l.canMark && (
        <Button size="sm" variant="outline" onClick={open("mark")}>
          It was a mistake
        </Button>
      )}
      {l.canErase && (
        <Button size="sm" variant="destructive" onClick={open("erase")}>
          Erase
        </Button>
      )}
    </div>
  );
}

export function DownloadsTable({ t }: { t: Transfer }) {
  const { me } = useStore();
  const l = look(t, me);
  const rows = t.downloads.filter(
    (d) => me.staff || (d.side === "receiving") === !l.sending,
  );
  if (!rows.length)
    return (
      <p className="text-sm text-muted-foreground">
        No downloads{me.staff ? "" : " by your people"} yet.
      </p>
    );
  return (
    <ul className="divide-y rounded-md border text-sm">
      {rows.map((d, i) => (
        <li
          key={i}
          className="flex flex-wrap justify-between gap-x-4 px-3 py-2"
        >
          <span>
            {d.who}{" "}
            <span className="text-muted-foreground">
              downloaded {l.hidden ? "a file" : t.files[d.file]!.name}
            </span>
            {d.left && (
              <Badge variant="outline" className="ml-2">
                Has left
              </Badge>
            )}
          </span>
          <span className="text-muted-foreground">{time(d.at)}</span>
        </li>
      ))}
    </ul>
  );
}

/** Who downloaded a Misdelivery, whether they've confirmed, and whom to contact outside Files. */
export function CopiesList({ t }: { t: Transfer }) {
  const { me, setDialog } = useStore();
  const people = copies(t);
  if (!people.length)
    return (
      <p className="text-sm text-muted-foreground">
        Nobody downloaded it. Its title and file names could have been seen.
      </p>
    );
  return (
    <ul className="divide-y rounded-md border text-sm">
      {people.map((p) => (
        <li
          key={p.email}
          className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5"
        >
          <span>
            <span className="font-medium">{p.who}</span>{" "}
            <a
              className="text-muted-foreground underline underline-offset-4"
              href={`mailto:${p.email}`}
            >
              {p.email}
            </a>
            {p.settled && !p.confirmedAt && (
              <span className="block text-muted-foreground">
                Settled by {p.settled.by}: “{p.settled.note}”
              </span>
            )}
            {p.left && !p.confirmedAt && !p.settled && (
              <span className="block text-destructive">
                Has left {counterparty(t.counterpartyId).name}, so can't answer
                in Files. Contact them yourself.
              </span>
            )}
            {p.unable && !p.confirmedAt && !p.settled && (
              <span className="block text-destructive">
                {me.administrator
                  ? `“${p.unable.note}”`
                  : "Administrators have been told why, and will contact them."}
              </span>
            )}
          </span>
          <span className="flex flex-wrap items-center gap-2">
            {p.confirmedAt ? (
              <Badge className={green}>
                Says deleted, {date(p.confirmedAt)}
              </Badge>
            ) : p.settled ? (
              <Badge variant="secondary">Settled outside Files</Badge>
            ) : p.left ? (
              <Badge variant="destructive">Contact outside Files</Badge>
            ) : p.unable ? (
              <Badge variant="destructive">Can't confirm</Badge>
            ) : (
              <Badge className={amber}>Hasn't answered</Badge>
            )}
            {me.administrator && !p.confirmedAt && !p.settled && (
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  setDialog({ type: "settle", id: t.id, who: p.who })
                }
              >
                Mark settled
              </Button>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Everything that happened, in order: History and Downloads for our staff, dates for outsiders. */
export function events(t: Transfer, staff: boolean) {
  const l: { at: string; text: string }[] = [
    {
      at: t.sentAt,
      text: `Sent by ${staff || t.dir === "in" ? t.sentBy : "the operations team"}`,
    },
  ];
  if (t.wasAvailable)
    l.push({
      at:
        t.sentAt.slice(0, 14) +
        String(Math.min(59, Number(t.sentAt.slice(14, 16)) + 3)).padStart(
          2,
          "0",
        ),
      text: "Available",
    });
  if (staff)
    for (const d of t.downloads)
      l.push({
        at: d.at,
        text: `${d.who} downloaded ${t.files[d.file]!.name}`,
      });
  if (t.reported)
    l.push({ at: t.reported.at, text: `Reported by ${t.reported.by}` });
  if (t.ended)
    l.push({
      at: t.ended.at,
      text: `${t.status}${staff ? ` by ${t.ended.by}: ${t.ended.reason}` : ""}`,
    });
  if (t.status === "Expired")
    l.push({ at: t.expires + "T23:59", text: "Expired" });
  for (const c of t.unable ?? [])
    l.push({
      at: c.at,
      text: `${c.who} says they can't confirm they deleted their copies`,
    });
  for (const c of t.settled ?? [])
    l.push({
      at: c.at,
      text: `Copies ${c.who} had were settled outside Files, says ${c.by}: ${c.note}`,
    });
  for (const c of t.confirmed)
    l.push({ at: c.at, text: `${c.who} says they deleted their copies` });
  return l.sort((a, b) => a.at.localeCompare(b.at));
}
export function Timeline({ t }: { t: Transfer }) {
  const { me } = useStore();
  return (
    <ol className="flex flex-col gap-2 border-l pl-4 text-sm">
      {events(t, me.staff).map((e, i) => (
        <li key={i} className="flex flex-wrap gap-x-3">
          <span className="w-40 text-muted-foreground">{time(e.at)}</span>
          {e.text}
        </li>
      ))}
    </ol>
  );
}

/* Sending */

export interface DraftFile {
  name: string;
  size: string;
  kind?: Kind;
  problem?: string;
}
const samples: DraftFile[] = [
  { name: "jan-inputs.xlsx", size: "1.1 MB" },
  { name: "Marcus Bell payslip.pdf", size: "92 KB" },
  {
    name: "locked-report.pdf",
    size: "640 KB",
    problem: "It has a password. Remove it and add the file again.",
  },
];

export function useDraft(start: {
  counterpartyId?: string;
  legalEntityId?: string;
  requestId?: string;
}) {
  const { me, transfers, requests } = useStore();
  const request = requests.find((r) => r.id === start.requestId);
  const fixedCp = me.staff
    ? (request?.counterpartyId ?? start.counterpartyId)
    : me.counterpartyId;
  const options = fixedCp
    ? counterparty(fixedCp).legalEntityIds
    : legalEntities.filter((l) => l.team === me.team).map((l) => l.id);
  const [leId, setLe] = React.useState(
    request?.legalEntityId ??
      start.legalEntityId ??
      (fixedCp && options.length === 1 ? options[0] : undefined),
  );
  const [cpId, setCp] = React.useState(fixedCp);
  const [title, setTitle] = React.useState(request?.title ?? "");
  const [message, setMessage] = React.useState("");
  const [files, setFiles] = React.useState<DraftFile[]>([]);
  const cp = cpId ? counterparty(cpId) : undefined;
  const allowed = request
    ? request.kinds
    : cp?.type === "Worker" && me.staff
      ? kinds.filter((k) => !k.startsWith("payroll"))
      : kinds;
  const add = (more: DraftFile[]) =>
    setFiles((all) => [
      ...all,
      ...more.map((f) => ({
        ...f,
        kind: f.kind ?? (allowed.length === 1 ? allowed[0] : undefined),
      })),
    ]);

  const warnings: string[] = [];
  if (me.staff && cp) {
    if (!transfers.some((t) => t.dir === "out" && t.counterpartyId === cp.id))
      warnings.push(
        `We've never sent ${cp.name} anything before. Check it's who you mean.`,
      );
    if (cp.type === "Worker")
      for (const other of counterparties)
        if (
          other.type === "Worker" &&
          other.name !== cp.name &&
          leId &&
          other.legalEntityIds.includes(leId)
        )
          for (const f of files)
            if (f.name.toLowerCase().includes(other.name.toLowerCase()))
              warnings.push(
                `“${f.name}” names ${other.name}, another worker at ${legalEntity(leId)!.name}.`,
              );
  }
  const blocked =
    me.staff && cp && cp.people.length === 0
      ? `Nobody at ${cp.name} can open files yet. Ask an Administrator to add its people.`
      : undefined;
  const chosen = !!cp && (!!leId || cp.legalEntityIds.length === 0) && !blocked;
  const filesReady =
    files.length > 0 && files.every((f) => f.kind && !f.problem);
  return {
    request,
    fixedCp,
    options,
    leId,
    cpId,
    cp,
    title,
    message,
    files,
    allowed,
    warnings,
    blocked,
    chosen,
    filesReady,
    ready: chosen && filesReady && title.trim() !== "",
    setLe: (id: string) => {
      setLe(id);
      if (!fixedCp) setCp(undefined);
    },
    setCp,
    setTitle,
    setMessage,
    add,
    setKind: (i: number, kind: Kind) =>
      setFiles((all) => all.map((f, at) => (at === i ? { ...f, kind } : f))),
    remove: (i: number) => setFiles((all) => all.filter((_, at) => at !== i)),
    expires: files.some((f) => f.kind) ? addDays(keptDays(files)) : undefined,
    transfer: () => ({
      counterpartyId: cpId!,
      legalEntityId: leId,
      requestId: request?.id,
      title: title.trim(),
      message: message.trim() || undefined,
      files: files.map(({ name, size, kind }) => ({ name, size, kind: kind! })),
    }),
  };
}
export type Draft = ReturnType<typeof useDraft>;

export function LegalEntityField({ d }: { d: Draft }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor="le">Legal entity</Label>
      <Select value={d.leId ?? ""} onValueChange={d.setLe}>
        <SelectTrigger id="le" className="w-full">
          <SelectValue placeholder="Choose which one the files are about" />
        </SelectTrigger>
        <SelectContent>
          {d.options.map((id) => (
            <SelectItem key={id} value={id}>
              {legalEntity(id)!.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/** Only the Counterparties connected to the Legal Entity, each told apart from its namesakes. */
export function CounterpartyPicker({ d }: { d: Draft }) {
  const [q, setQ] = React.useState("");
  if (!d.leId)
    return (
      <p className="text-sm text-muted-foreground">
        Choose a legal entity first, to see who's connected to it.
      </p>
    );
  const found = counterparties.filter(
    (c) =>
      c.legalEntityIds.includes(d.leId!) &&
      `${c.name} ${c.detail}`.toLowerCase().includes(q.toLowerCase()),
  );
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor="cp">Who to</Label>
      <Input
        id="cp"
        placeholder="Search by name or email"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      <div
        role="radiogroup"
        aria-label="Who to"
        className="divide-y rounded-md border"
      >
        {found.map((c) => (
          <label
            key={c.id}
            className="flex cursor-pointer items-start gap-3 px-3 py-2.5 text-sm hover:bg-muted has-checked:bg-muted"
          >
            <input
              type="radio"
              name="cp"
              className="mt-1"
              checked={d.cpId === c.id}
              onChange={() => d.setCp(c.id)}
            />
            <span className="min-w-0 flex-1">
              <span className="font-medium">{c.name}</span>
              <span className="block text-muted-foreground">
                {c.detail} · {c.country}
              </span>
            </span>
            <Badge variant="outline">{c.type}</Badge>
          </label>
        ))}
        {!found.length && (
          <p className="p-3 text-sm text-muted-foreground">
            Nobody connected to {legalEntity(d.leId)!.name} matches.
          </p>
        )}
      </div>
    </div>
  );
}

export function FilesField({ d }: { d: Draft }) {
  const size = (n: number) =>
    n > 1e6
      ? `${(n / 1e6).toFixed(1)} MB`
      : `${Math.max(1, Math.round(n / 1e3))} KB`;
  const input = React.useRef<HTMLInputElement>(null);
  return (
    <div className="flex flex-col gap-2">
      <Label>Files</Label>
      <button
        type="button"
        onClick={() => input.current?.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          d.add(
            [...e.dataTransfer.files].map((f) => ({
              name: f.name,
              size: size(f.size),
            })),
          );
        }}
        className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground hover:bg-muted"
      >
        <span className="font-medium text-foreground">Choose files</span> or
        drop them here
        <span className="block">
          Up to 20, each 100 MB at most, with no passwords
        </span>
      </button>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        onChange={(e) => {
          d.add(
            [...(e.target.files ?? [])].map((f) => ({
              name: f.name,
              size: size(f.size),
            })),
          );
          e.target.value = "";
        }}
      />
      <div className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
        PROTOTYPE, add:
        {samples.map((s) => (
          <button
            type="button"
            key={s.name}
            className="underline"
            onClick={() => d.add([s])}
          >
            {s.name}
          </button>
        ))}
      </div>
      {d.files.length > 0 && (
        <ul className="divide-y rounded-md border">
          {d.files.map((f, i) => (
            <li
              key={i}
              className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm"
            >
              <span className="min-w-40 flex-1">
                <span className="block font-medium break-all">{f.name}</span>
                {f.problem ? (
                  <span className="text-destructive">{f.problem}</span>
                ) : (
                  <span className="text-muted-foreground">{f.size}</span>
                )}
              </span>
              <Select
                value={f.kind ?? ""}
                onValueChange={(kind) => d.setKind(i, kind as Kind)}
              >
                <SelectTrigger
                  size="sm"
                  className="w-44"
                  aria-label={`What ${f.name} is`}
                >
                  <SelectValue placeholder="What is it?" />
                </SelectTrigger>
                <SelectContent>
                  {d.allowed.map((k) => (
                    <SelectItem key={k} value={k}>
                      {k}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label={`Remove ${f.name}`}
                onClick={() => d.remove(i)}
              >
                <XMarkIcon className="size-4" />
              </Button>
            </li>
          ))}
        </ul>
      )}
      {d.expires && (
        <p className="text-xs text-muted-foreground">
          Available until {date(d.expires)}. Nobody can extend it.
        </p>
      )}
    </div>
  );
}

export function WordsFields({ d }: { d: Draft }) {
  return (
    <>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="title">Title</Label>
        <Input
          id="title"
          value={d.title}
          onChange={(e) => d.setTitle(e.target.value)}
        />
        <p className="text-xs text-muted-foreground">
          Leave out personal details, such as someone's name.
        </p>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="message">Message (optional)</Label>
        <Textarea
          id="message"
          value={d.message}
          onChange={(e) => d.setMessage(e.target.value)}
        />
      </div>
    </>
  );
}

export function Warnings({ d }: { d: Draft }) {
  if (!d.warnings.length && !d.blocked) return null;
  return (
    <Alert className="border-amber-500/40 bg-amber-500/5">
      <ExclamationTriangleIcon className="size-4" />
      <AlertTitle>
        {d.blocked ? "You can't send to them yet" : "Check before you send"}
      </AlertTitle>
      <AlertDescription>
        {d.blocked ?? d.warnings.map((w) => <p key={w}>{w}</p>)}
      </AlertDescription>
    </Alert>
  );
}

/** What our staff read before every send: who, who can open it, and each file. */
export function Review({ d }: { d: Draft }) {
  const cp = d.cp!;
  return (
    <div className="flex flex-col gap-4 text-sm">
      <div className="rounded-md bg-muted p-4">
        <p className="text-muted-foreground">Sending to</p>
        <p className="text-xl font-semibold">{cp.name}</p>
        <p className="text-muted-foreground">
          {cp.type} · {cp.detail} · {cp.country}
        </p>
        <p className="mt-2">
          About {legalEntity(d.leId)?.name ?? "no legal entity"}
        </p>
      </div>
      <Warnings d={d} />
      <div>
        <p className="mb-1 font-medium">
          {cp.people.length} {cp.people.length === 1 ? "person" : "people"} can
          open it
        </p>
        <ul>
          {cp.people.map((p) => (
            <li key={p.email}>
              {p.name}{" "}
              <span className="text-muted-foreground">
                {p.email} · {p.role}
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div>
        <p className="mb-1 font-medium">
          {d.files.length} {d.files.length === 1 ? "file" : "files"}, available
          until {date(d.expires!)}
        </p>
        <ul className="divide-y rounded-md border">
          {d.files.map((f, i) => (
            <li key={i} className="flex justify-between gap-4 px-3 py-2">
              <span className="break-all">{f.name}</span>
              <span className="shrink-0 text-muted-foreground">{f.kind}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
