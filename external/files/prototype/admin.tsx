/** PROTOTYPE (#1303), throwaway: the Administrators' two pages, Misdeliveries and Downloads. */
import { Badge } from "@poc/ui/components/badge";
import { Button } from "@poc/ui/components/button";
import { Input } from "@poc/ui/components/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@poc/ui/components/table";
import * as React from "react";

import { copies, counterparty, date, kindSummary, time } from "./model";
import { CopiesList, Timeline } from "./shared";
import { useStore } from "./store";

/** Each Misdelivery as a row, opened beneath to its people and timeline. */
export function Misdeliveries() {
  const { transfers, params, go, setToast } = useStore();
  const list = transfers.filter((t) => t.misdelivery);
  const reported = transfers.filter((t) => t.reported);
  const openId = params.get("id");
  return (
    <div className="flex flex-col gap-4">
      {reported.length > 0 && (
        <p className="rounded-md border border-amber-500/40 bg-amber-500/5 px-4 py-3 text-sm">
          {reported.length} reported and waiting for an answer:{" "}
          {reported.map((t) => (
            <button
              key={t.id}
              className="underline underline-offset-4"
              onClick={() => go({ view: "transfer", id: t.id })}
            >
              {t.title}, {counterparty(t.counterpartyId).name}
            </button>
          ))}
        </p>
      )}
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Marked</TableHead>
            <TableHead>Went to</TableHead>
            <TableHead>What</TableHead>
            <TableHead>Reason</TableHead>
            <TableHead>Copies</TableHead>
            <TableHead />
          </TableRow>
        </TableHeader>
        <TableBody>
          {list.map((t) => {
            const people = copies(t);
            const waiting = people.filter((p) => !p.confirmedAt && !p.settled);
            const gone = waiting.filter((p) => p.left || p.unable).length;
            const open = openId === t.id;
            return (
              <React.Fragment key={t.id}>
                <TableRow>
                  <TableCell>{date(t.misdelivery!.at)}</TableCell>
                  <TableCell className="font-medium">
                    {counterparty(t.counterpartyId).name}
                  </TableCell>
                  <TableCell>{kindSummary(t.files)}</TableCell>
                  <TableCell>{t.misdelivery!.reason}</TableCell>
                  <TableCell>
                    {people.length === 0 ? (
                      "Never downloaded"
                    ) : waiting.length === 0 ? (
                      "All settled"
                    ) : (
                      <span className="flex flex-wrap gap-1">
                        <Badge variant="outline">
                          {people.length - waiting.length} of {people.length}{" "}
                          settled
                        </Badge>
                        {gone > 0 && (
                          <Badge variant="destructive">{gone} to contact</Badge>
                        )}
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-expanded={open}
                      onClick={() => go({ id: open ? undefined : t.id }, true)}
                    >
                      {open ? "Close" : "Details"}
                    </Button>
                  </TableCell>
                </TableRow>
                {open && (
                  <TableRow className="hover:bg-transparent">
                    <TableCell colSpan={6} className="whitespace-normal">
                      <div className="grid gap-6 py-3 lg:grid-cols-2">
                        <section className="flex flex-col gap-2">
                          <h3 className="font-medium">Who downloaded it</h3>
                          <CopiesList t={t} />
                          <h3 className="mt-2 font-medium">
                            Who could have opened it
                          </h3>
                          <p className="text-muted-foreground">
                            {[
                              ...new Set([
                                ...counterparty(t.counterpartyId).people.map(
                                  (p) => p.name,
                                ),
                                ...people.map((p) => p.who),
                              ]),
                            ].join(", ")}
                          </p>
                        </section>
                        <section className="flex flex-col gap-2">
                          <h3 className="font-medium">Timeline</h3>
                          <Timeline t={t} />
                          <div className="mt-2 flex gap-2">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                setToast("Downloading the timeline")
                              }
                            >
                              Download timeline
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => go({ view: "transfer", id: t.id })}
                            >
                              Open transfer
                            </Button>
                          </div>
                        </section>
                      </div>
                    </TableCell>
                  </TableRow>
                )}
              </React.Fragment>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

/** Every Download one person made, across every Transfer. */
export function DownloadsLookup() {
  const { transfers, params, go } = useStore();
  const q = params.get("q") ?? "";
  const rows =
    q.length < 3
      ? []
      : transfers
          .flatMap((t) =>
            t.downloads
              .filter((d) =>
                `${d.who} ${d.email}`.toLowerCase().includes(q.toLowerCase()),
              )
              .map((d) => ({ t, d })),
          )
          .sort((a, b) => b.d.at.localeCompare(a.d.at));
  return (
    <div className="flex flex-col gap-4">
      <Input
        className="max-w-sm"
        aria-label="Name or email"
        placeholder="A person's name or email"
        value={q}
        onChange={(e) => go({ q: e.target.value || undefined }, true)}
      />
      {q.length < 3 ? (
        <p className="text-sm text-muted-foreground">
          Look up everything one person has downloaded. Try “Ines” or “Sam”.
        </p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>When</TableHead>
              <TableHead>Who</TableHead>
              <TableHead>File</TableHead>
              <TableHead>Transfer</TableHead>
              <TableHead>Network address</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map(({ t, d }, i) => (
              <TableRow key={i}>
                <TableCell>{time(d.at)}</TableCell>
                <TableCell>
                  {d.who}
                  <span className="block text-muted-foreground">{d.email}</span>
                </TableCell>
                <TableCell>
                  {t.status === "Erased" ? "Erased" : t.files[d.file]!.name}
                </TableCell>
                <TableCell>
                  <button
                    className="underline underline-offset-4"
                    onClick={() => go({ view: "transfer", id: t.id })}
                  >
                    {t.title}
                  </button>
                </TableCell>
                <TableCell className="text-muted-foreground">
                  203.0.113.{10 + i}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
