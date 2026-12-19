import { AppHeader } from "@poc/chrome/components/app-header";
import { SearchInput } from "@poc/ui/components/search-input";
import { cn } from "@poc/ui/lib/utils";
import { NavLink, Outlet, redirect, useSearchParams } from "react-router";

import {
  type NamedUser,
  type ServiceData,
  type Session,
  serviceDataContext,
} from "../data/service.server";
import { statusLabels } from "../lib/trail";
import { nameOf } from "../lib/trails.server";
import type { Route } from "./+types/trails";

export function meta() {
  return [{ title: "Trails" }];
}

/** A Session in a User's list, with whoever was on its other side. */
interface ListedSession extends Session {
  /** The Impersonator's name, in the Impersonated User's list. */
  impersonatedBy?: string;
  /** The Impersonated User's name, in the Impersonator's list. */
  impersonating?: string;
}

/** A User found, with their Sessions, newest first. */
interface FoundUser extends NamedUser {
  sessions: ListedSession[];
}

export async function loader({ request, params, context }: Route.LoaderArgs) {
  const url = new URL(request.url);
  const q = url.searchParams.get("q")?.trim() ?? "";
  if (!q) return { q, users: [] as FoundUser[] };
  const service = context.get(serviceDataContext);

  // A pasted Session id goes straight to its Trail, beside its User's.
  const pasted = await service.session(q);
  if (pasted && params.sid !== q) {
    throw redirect(`/trails/${encodeURIComponent(q)}${url.search}`);
  }
  const subs = pasted
    ? [{ sub: pasted.userSub }]
    : // A pasted `sub` goes straight to its User's, without a search.
      (await service.sessions(q)).length > 0
      ? [{ sub: q }]
      : await service.searchUsers(q);
  return { q, users: await found(service, subs) };
}

/**
 * Each User in `users` with their Sessions, every User named through the
 * Management API, once each, or by their `sub`.
 */
async function found(
  service: ServiceData,
  users: { sub: string; name?: string }[],
): Promise<FoundUser[]> {
  const names = new Map<string, Promise<string>>();
  for (const { sub, name } of users) {
    if (name !== undefined) names.set(sub, Promise.resolve(name));
  }
  const name = (sub: string) => {
    if (!names.has(sub)) {
      names.set(sub, nameOf(service, sub));
    }
    return names.get(sub)!;
  };
  return Promise.all(
    users.map(async ({ sub }) => ({
      sub,
      name: await name(sub),
      sessions: await Promise.all(
        (await service.sessions(sub)).map(
          async (session): Promise<ListedSession> => {
            if (!session.impersonatorSub) return session;
            return session.impersonatorSub === sub
              ? { ...session, impersonating: await name(session.userSub) }
              : {
                  ...session,
                  impersonatedBy: await name(session.impersonatorSub),
                };
          },
        ),
      ),
    })),
  );
}

/** A Session's start, by the browser's clock, in UTC. */
const started = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

/**
 * Service's Trails (ADR 0037), Variant B of the prototype: on the left, a
 * search for a User by name or email, or a pasted `sub` or Session id, and
 * each User found with their Sessions; on the right, the Session picked's
 * Trail. Service's App header, with just its label, heads both, and the
 * column starts at its line, its divider running from it down.
 */
export default function Trails({ loaderData }: Route.ComponentProps) {
  const { q, users } = loaderData;
  const [, setSearchParams] = useSearchParams();
  const search = q ? `?${new URLSearchParams({ q })}` : "";

  return (
    <div className="flex min-h-svh flex-col">
      <AppHeader label="Service" />
      <main className="grid flex-1 grid-cols-[18rem_1fr]">
        <aside aria-label="Trails" className="flex flex-col gap-4 border-r p-6">
          <SearchInput
            label="Search Users"
            placeholder="Name, email, sub or Session id"
            value={q}
            onSearch={(query) =>
              setSearchParams(query.trim() ? { q: query.trim() } : {}, {
                replace: true,
              })
            }
          />
          {q && users.length === 0 && (
            <p className="text-sm text-muted-foreground">
              No Users match{" "}
              <strong className="font-semibold text-foreground">{q}</strong>.
            </p>
          )}
          {users.map((user) => (
            <section
              key={user.sub}
              aria-label={user.name}
              className="flex flex-col gap-1"
            >
              <h2 className="font-medium">{user.name}</h2>
              {user.sessions.length === 0 ? (
                <p className="text-sm text-muted-foreground">No Sessions.</p>
              ) : (
                <ul className="flex flex-col gap-0.5 text-sm">
                  {user.sessions.map((session) => (
                    <li key={session.sid}>
                      <NavLink
                        to={`/trails/${encodeURIComponent(session.sid)}${search}`}
                        className={({ isActive }) =>
                          cn(
                            "flex flex-wrap gap-x-1 rounded-md px-2 py-1 hover:bg-muted",
                            isActive && "bg-muted font-medium",
                          )
                        }
                      >
                        <SessionSummary session={session} />
                      </NavLink>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ))}
        </aside>
        <section className="min-w-0 overflow-x-auto p-6">
          <Outlet />
        </section>
      </main>
    </div>
  );
}

/** A Session in a list: its start, Page views and status, and Impersonation. */
function SessionSummary({ session }: { session: ListedSession }) {
  const parts = [
    started.format(session.started),
    `${session.pageViews} Page ${session.pageViews === 1 ? "view" : "views"}`,
    statusLabels[session.status],
    session.impersonatedBy && `Impersonated by ${session.impersonatedBy}`,
    session.impersonating && `Impersonating ${session.impersonating}`,
  ].filter(Boolean);
  return parts.map((part, index) => (
    <span key={index}>
      {index > 0 && (
        <span aria-hidden className="text-muted-foreground">
          ·
        </span>
      )}
      {part}
    </span>
  ));
}
