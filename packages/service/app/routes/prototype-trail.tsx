// PROTOTYPE, throw away (issue #330, "The Trail page in Service"): three
// radically different ways for an Administrator to find a User's Sessions
// and read a Trail, switchable via `?variant=A|B|C`, on fake in-memory data.
// The picked layout gets rewritten properly; this file never merges.
import { ShellLink } from "@poc/frame/react-router";
import { Badge } from "@poc/ui/components/badge";
import { Input } from "@poc/ui/components/input";
import { Fragment, useState } from "react";
import { Link, useSearchParams } from "react-router";

import { PrototypeSwitcher } from "../prototype/switcher";
import {
  appNames,
  clock,
  day,
  findUsers,
  GAP,
  minutes,
  type PageView,
  type Session,
  sessions,
  sessionsFor,
  type User,
  userBySub,
  viaLabel,
} from "../prototype/trail-data";

export function meta() {
  return [{ title: "Trails (prototype)" }];
}

const variants = [
  { key: "A", name: "Drill-down table" },
  { key: "B", name: "Master-detail, tab lanes" },
  { key: "C", name: "App visits story" },
];

export default function PrototypeTrail() {
  const [params] = useSearchParams();
  const variant = params.get("variant") ?? "A";
  return (
    <>
      <div className="bg-amber-100 px-6 py-1 text-xs text-amber-900">
        Prototype on fake data. Names and emails come from somewhere other than
        Page views (which hold only <code>sub</code>): where is an open question.
      </div>
      {variant === "A" && <VariantA />}
      {variant === "B" && <VariantB />}
      {variant === "C" && <VariantC />}
      <PrototypeSwitcher variants={variants} />
    </>
  );
}

/** Keeps the variant, changes the rest. */
function useHref() {
  const [params] = useSearchParams();
  return (set: Record<string, string | undefined>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(set)) {
      if (v === undefined) next.delete(k);
      else next.set(k, v);
    }
    return `?${next.toString()}`;
  };
}

function SearchBox({ placeholder }: { placeholder: string }) {
  const [params, setParams] = useSearchParams();
  return (
    <Input
      autoFocus
      placeholder={placeholder}
      defaultValue={params.get("q") ?? ""}
      onChange={(e) =>
        setParams(
          (p) => {
            p.set("q", e.target.value);
            return p;
          },
          { replace: true },
        )
      }
    />
  );
}

function PageViewLink({ view }: { view: PageView }) {
  if (view.unmigrated)
    return (
      <a href={view.location} className="underline" target="_blank" rel="noreferrer">
        {view.location}
      </a>
    );
  return (
    <ShellLink app={view.app} to={view.location} className="underline">
      {view.location}
    </ShellLink>
  );
}

function SessionEnd({ session }: { session: Session }) {
  if (!session.end) return <Badge>Live</Badge>;
  return (
    <span>
      {clock(session.end)} <span className="text-muted-foreground">({session.ended})</span>
    </span>
  );
}

function ImpersonationNote({ session }: { session: Session }) {
  if (!session.impersonator) return null;
  const by = userBySub(session.impersonator);
  return (
    <Badge variant="destructive">
      Impersonated by {by?.name ?? session.impersonator}
    </Badge>
  );
}

const tabNames = (s: Session) =>
  Object.fromEntries(
    [...new Set(s.pageViews.map((p) => p.tab))].map((t, i) => [t, `Tab ${i + 1}`]),
  );

/* ----------------------------------------------------------------------- */
/* A: three steps, one at a time, ending in a dense table.                  */
/* ----------------------------------------------------------------------- */

function VariantA() {
  const [params] = useSearchParams();
  const href = useHref();
  const sub = params.get("user");
  const sid = params.get("sid");
  const user = sub ? userBySub(sub) : undefined;
  const session = sid ? sessions.find((s) => s.sid === sid) : undefined;

  return (
    <main className="flex flex-col gap-4 p-6">
      <nav className="text-sm text-muted-foreground">
        <Link to={href({ user: undefined, sid: undefined })}>Trails</Link>
        {user && (
          <>
            {" › "}
            <Link to={href({ sid: undefined })}>{user.name}</Link>
          </>
        )}
        {session && <> › Session {session.sid}</>}
      </nav>

      {!user && (
        <>
          <h1 className="text-2xl font-semibold">Trails</h1>
          <p className="text-sm text-muted-foreground">
            Find a User by name, email or <code>sub</code>.
          </p>
          <div className="max-w-md">
            <SearchBox placeholder="Search Users" />
          </div>
          <ul className="max-w-md divide-y">
            {findUsers(params.get("q") ?? "").map((u) => (
              <li key={u.sub}>
                <Link to={href({ user: u.sub })} className="block py-2 hover:bg-muted">
                  {u.name} <span className="text-muted-foreground">{u.email}</span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}

      {user && !session && (
        <>
          <h1 className="text-2xl font-semibold">{user.name}'s Sessions</h1>
          <table className="w-full text-sm">
            <thead className="text-left text-muted-foreground">
              <tr>
                <th className="py-1">Started</th>
                <th>Ended</th>
                <th>Page views</th>
                <th>Apps</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {sessionsFor(user.sub).map((s) => (
                <tr key={s.sid} className="border-t">
                  <td className="py-2">
                    <Link to={href({ sid: s.sid })} className="underline">
                      {day(s.start)} {clock(s.start)}
                    </Link>
                  </td>
                  <td>
                    <SessionEnd session={s} />
                  </td>
                  <td>{s.pageViews.length}</td>
                  <td>
                    {[...new Set(s.pageViews.map((p) => appNames[p.app]))].join(", ")}
                  </td>
                  <td>
                    <ImpersonationNote session={s} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      {session && <TrailTable session={session} />}
    </main>
  );
}

function TrailTable({ session }: { session: Session }) {
  const tabs = tabNames(session);
  const rows = session.pageViews;
  return (
    <>
      <div className="flex items-center gap-3">
        <h1 className="text-2xl font-semibold">Trail</h1>
        <ImpersonationNote session={session} />
      </div>
      <table className="w-full text-sm">
        <thead className="text-left text-muted-foreground">
          <tr>
            <th className="py-1">Time</th>
            <th>Tab</th>
            <th>App</th>
            <th>Location</th>
            <th>Title</th>
            <th>Via</th>
          </tr>
        </thead>
        <tbody>
          <tr className="text-muted-foreground">
            <td className="py-1">{clock(session.start)}</td>
            <td colSpan={5}>Signed in</td>
          </tr>
          {rows.map((p, i) => {
            const gap = i > 0 ? minutes(rows[i - 1].time, p.time) : 0;
            return (
              <Fragment key={p.id}>
                {gap >= GAP && (
                  <tr>
                    <td colSpan={6} className="py-1 text-center text-xs text-muted-foreground">
                      · · · {gap} minutes with no Page view · · ·
                    </td>
                  </tr>
                )}
                <tr className="border-t">
                  <td className="py-1 font-mono">{clock(p.time)}</td>
                  <td>{tabs[p.tab]}</td>
                  <td>{appNames[p.app]}</td>
                  <td className="max-w-72 truncate">
                    <PageViewLink view={p} />
                  </td>
                  <td>{p.title}</td>
                  <td>
                    <Badge variant="outline">{viaLabel[p.via]}</Badge>
                  </td>
                </tr>
              </Fragment>
            );
          })}
          <tr className="border-t text-muted-foreground">
            <td className="py-1">{session.end ? clock(session.end) : "now"}</td>
            <td colSpan={5}>{session.end ? `Session ${session.ended}` : "Still live"}</td>
          </tr>
        </tbody>
      </table>
    </>
  );
}

/* ----------------------------------------------------------------------- */
/* B: everything on one screen; the Trail split into a lane per tab.        */
/* ----------------------------------------------------------------------- */

function VariantB() {
  const [params] = useSearchParams();
  const href = useHref();
  const found = findUsers(params.get("q") ?? "");
  const sid = params.get("sid");
  const session = sid ? sessions.find((s) => s.sid === sid) : undefined;

  return (
    <main className="grid min-h-svh grid-cols-[18rem_1fr]">
      <aside className="flex flex-col gap-3 border-r p-4">
        <SearchBox placeholder="User or Session id" />
        {found.map((u) => (
          <section key={u.sub}>
            <h2 className="text-sm font-semibold">{u.name}</h2>
            <ul className="text-sm">
              {sessionsFor(u.sub).map((s) => (
                <li key={s.sid}>
                  <Link
                    to={href({ sid: s.sid })}
                    className={`block rounded px-2 py-1 hover:bg-muted ${s.sid === sid ? "bg-muted font-medium" : ""}`}
                  >
                    {day(s.start)} {clock(s.start).slice(0, 5)} ·{" "}
                    {s.pageViews.length} views
                    {!s.end && " · live"}
                    {s.impersonator && " · impersonated"}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
        {/* A sid pasted from a support ticket goes straight to its Trail. */}
        {!found.length && sessions.find((s) => s.sid === params.get("q")) && (
          <Link to={href({ sid: params.get("q")! })} className="text-sm underline">
            Open Session {params.get("q")}
          </Link>
        )}
      </aside>
      <section className="overflow-x-auto p-4">
        {session ? <TabLanes session={session} /> : (
          <p className="text-muted-foreground">Pick a Session.</p>
        )}
      </section>
    </main>
  );
}

function TabLanes({ session }: { session: Session }) {
  const tabs = tabNames(session);
  const lanes = Object.keys(tabs);
  const user = userBySub(session.sub);
  const rows = session.pageViews;
  return (
    <div className="flex flex-col gap-3">
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold">{user?.name}</h1>
        <code className="text-xs">{session.sid}</code>
        <span className="text-sm">
          {day(session.start)} {clock(session.start)} → <SessionEnd session={session} />
        </span>
        <ImpersonationNote session={session} />
      </header>
      <div
        className="grid gap-x-3 text-sm"
        style={{ gridTemplateColumns: `5rem repeat(${lanes.length}, minmax(14rem, 1fr))` }}
      >
        <div />
        {lanes.map((t) => (
          <div key={t} className="border-b pb-1 font-semibold">
            {tabs[t]}
          </div>
        ))}
        {rows.map((p, i) => {
          const gap = i > 0 ? minutes(rows[i - 1].time, p.time) : 0;
          return (
            <Fragment key={p.id}>
              {gap >= GAP && (
                <div
                  className="my-2 border-y border-dashed py-1 text-center text-xs text-muted-foreground"
                  style={{ gridColumn: `1 / span ${lanes.length + 1}` }}
                >
                  {gap} min gap
                </div>
              )}
              <div className="py-1 font-mono text-xs text-muted-foreground">
                {clock(p.time)}
              </div>
              {lanes.map((t) => (
                <div key={t} className="border-l py-1 pl-2">
                  {t === p.tab && (
                    <div className="rounded border p-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium">
                          {appNames[p.app]}
                          {p.unmigrated && " ↗ left the Shell"}
                        </span>
                        <Badge variant="secondary">{viaLabel[p.via]}</Badge>
                      </div>
                      <div>{p.title}</div>
                      <div className="truncate text-xs">
                        <PageViewLink view={p} />
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </Fragment>
          );
        })}
      </div>
    </div>
  );
}

/* ----------------------------------------------------------------------- */
/* C: one box for anything; the Trail told as App visits, folded.           */
/* ----------------------------------------------------------------------- */

interface Visit {
  app: string;
  tab: string;
  views: PageView[];
}

function visits(rows: PageView[]): Visit[] {
  const out: Visit[] = [];
  for (const p of rows) {
    const last = out.at(-1);
    if (last && last.app === p.app && last.tab === p.tab) last.views.push(p);
    else out.push({ app: p.app, tab: p.tab, views: [p] });
  }
  return out;
}

function VariantC() {
  const [params] = useSearchParams();
  const href = useHref();
  const q = params.get("q") ?? "";
  const sid = params.get("sid") ?? sessions.find((s) => s.sid === q)?.sid;
  const session = sid ? sessions.find((s) => s.sid === sid) : undefined;
  const found: User[] = session ? [] : findUsers(q);

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-6 p-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold">Trails</h1>
        <SearchBox placeholder="Paste a Session id, or type a name, email or sub" />
      </div>

      {found.map((u) => (
        <section key={u.sub} className="flex flex-col gap-2">
          <h2 className="font-semibold">
            {u.name} <span className="font-normal text-muted-foreground">{u.email}</span>
          </h2>
          {sessionsFor(u.sub).map((s) => (
            <Link
              key={s.sid}
              to={href({ sid: s.sid })}
              className="flex flex-wrap items-center gap-1 rounded border p-2 text-sm hover:bg-muted"
            >
              <span className="mr-2 font-mono text-xs">
                {day(s.start)} {clock(s.start).slice(0, 5)}
              </span>
              {visits(s.pageViews).map((v, i) => (
                <Fragment key={i}>
                  {i > 0 && <span className="text-muted-foreground">→</span>}
                  <Badge variant="secondary">{appNames[v.app]}</Badge>
                </Fragment>
              ))}
              {s.impersonator && <ImpersonationNote session={s} />}
            </Link>
          ))}
        </section>
      ))}

      {session && <VisitStory session={session} />}
    </main>
  );
}

function VisitStory({ session }: { session: Session }) {
  const [open, setOpen] = useState<number | null>(null);
  const tabs = tabNames(session);
  const user = userBySub(session.sub);
  const all = visits(session.pageViews);
  return (
    <section className="flex flex-col gap-3">
      <header className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-lg font-semibold">{user?.name}</span>
        <code className="text-xs">{session.sid}</code>
        <ImpersonationNote session={session} />
      </header>
      <ol className="relative flex flex-col gap-2 border-l pl-4 text-sm">
        <li className="text-muted-foreground">
          {clock(session.start)} Signed in
        </li>
        {all.map((v, i) => {
          const first = v.views[0];
          const last = v.views.at(-1)!;
          const prevEnd = i > 0 ? all[i - 1].views.at(-1)!.time : session.start;
          const gap = minutes(prevEnd, first.time);
          return (
            <Fragment key={i}>
              {gap >= GAP && (
                <li className="text-xs text-muted-foreground italic">
                  …{gap} minutes quiet…
                </li>
              )}
              <li>
                <button
                  type="button"
                  className="flex w-full items-baseline gap-2 text-left"
                  onClick={() => setOpen(open === i ? null : i)}
                >
                  <span className="font-mono text-xs">{clock(first.time).slice(0, 5)}</span>
                  <span className="font-medium">
                    {first.unmigrated ? `Left for ${appNames[v.app]}` : appNames[v.app]}
                  </span>
                  <span className="text-muted-foreground">
                    {viaLabel[first.via].toLowerCase()} · {v.views.length} Page view
                    {v.views.length > 1 ? "s" : ""} ·{" "}
                    {Math.max(1, minutes(first.time, last.time))} min · {tabs[v.tab]}
                  </span>
                </button>
                {open === i && (
                  <ul className="mt-1 ml-12 flex flex-col gap-1">
                    {v.views.map((p) => (
                      <li key={p.id}>
                        <span className="font-mono text-xs">{clock(p.time)}</span>{" "}
                        {p.title} · <PageViewLink view={p} />
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            </Fragment>
          );
        })}
        <li className="text-muted-foreground">
          {session.end ? `${clock(session.end)} Session ${session.ended}` : "Still live"}
        </li>
      </ol>
    </section>
  );
}
