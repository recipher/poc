import { MagnifyingGlassIcon } from "@heroicons/react/20/solid";
import { AppHeader } from "@poc/chrome/components/app-header";
import { Moment } from "@poc/ui/components/moment";
import { EmptyState, NoMatch } from "@poc/ui/patterns/empty-state";
import { ListAndDetail, type ListRow } from "@poc/ui/patterns/list-and-detail";
import { useAddressFilters } from "@poc/ui/react-router";
import { Link, Outlet, redirect, useParams } from "react-router";

import { SessionStatusBadge } from "../components/session-status-badge";
import {
  type NamedUser,
  type ServiceData,
  type Session,
  serviceDataContext,
} from "../data/service.server";
import { trailNoun } from "../lib/noun";
import { nameOf } from "../lib/trails.server";
import type { Route } from "./+types/trails";

export function meta() {
  return [{ title: "Trails" }];
}

interface ListedSession extends Session {
  impersonatedBy?: string;
  impersonating?: string;
}

interface FoundUser extends NamedUser {
  sessions: ListedSession[];
}

const searchOf = (address: string) =>
  new URLSearchParams(address).get("q")?.trim() ?? "";

const addressOf = (q: string) => (q ? `?${new URLSearchParams({ q })}` : "");

const trailPath = (sid: string) => `/trails/${encodeURIComponent(sid)}`;

export async function loader({ request, context }: Route.LoaderArgs) {
  const q = searchOf(new URL(request.url).search);
  if (!q) return { q, users: [] as FoundUser[] };
  const service = context.get(serviceDataContext);

  // A pasted Session id goes straight to its Trail, beside its User's. The
  // search becomes its User, or it would bring every other Trail back here.
  const pasted = await service.session(q);
  if (pasted) {
    throw redirect(`${trailPath(q)}${addressOf(pasted.userSub)}`);
  }
  // A pasted `sub` goes straight to its User's, without a search.
  const subs =
    (await service.sessions(q)).length > 0
      ? [{ sub: q }]
      : await service.searchUsers(q);
  return { q, users: await found(service, subs) };
}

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

/**
 * Each User's Sessions under their name. One that an Impersonation puts under two
 * of them is listed once, under the first: twice, a phone's Next would never pass
 * it, and its row names the other User.
 */
function rowsOf(users: FoundUser[], search: string): ListRow[] {
  const listed = new Set<string>();
  return users.flatMap(({ sub, name, sessions }): ListRow[] => {
    const shared = users.some((user) => user.name === name && user.sub !== sub);
    const group = shared ? `${name} (${sub})` : name;
    const unlisted = sessions.filter(({ sid }) => !listed.has(sid));
    if (unlisted.length === 0) {
      const title = sessions.length > 0 ? "No other Trails" : "No Trails";
      return [{ id: sub, group, title }];
    }
    return unlisted.map((session) => {
      listed.add(session.sid);
      return {
        id: session.sid,
        href: `${trailPath(session.sid)}${search}`,
        group,
        title: <Moment at={session.started} />,
        details: detailsOf(session),
        badges: <SessionStatusBadge status={session.status} />,
      };
    });
  });
}

const detailsOf = ({
  pageViews,
  impersonatedBy,
  impersonating,
}: ListedSession) => [
  `${pageViews} Page ${pageViews === 1 ? "view" : "views"}`,
  ...(impersonatedBy ? [`Impersonated by ${impersonatedBy}`] : []),
  ...(impersonating ? [`Impersonating ${impersonating}`] : []),
];

/** Service's Trails (ADR 0037). */
export default function Trails({ loaderData }: Route.ComponentProps) {
  const { q, users } = loaderData;
  const { sid } = useParams();
  const address = useAddressFilters();
  // Ahead of the rows while they load.
  const asked = searchOf(address.search);
  const search = addressOf(asked);

  return (
    <div className="flex min-h-svh flex-col">
      <AppHeader label="Service" />
      <ListAndDetail
        noun={trailNoun}
        shows={sid === undefined ? "list" : "record"}
        selected={sid}
        backHref={`/trails${search}`}
        search={{
          query: asked,
          onSearch: (typed) => address.change({ q: typed.trim() }),
          placeholder: "Name, email, sub or Session id",
        }}
        rows={rowsOf(users, search)}
        loading={asked !== q}
        empty={
          q ? (
            <NoMatch
              noun={trailNoun}
              query={q}
              onClear={() => address.change({ q: "" })}
            />
          ) : (
            <EmptyState icon={MagnifyingGlassIcon} className="px-4 text-sm">
              Search for a User to see their Trails.
            </EmptyState>
          )
        }
        renderLink={({ href, ...props }, { keepScroll }) => (
          <Link {...props} to={href} preventScrollReset={keepScroll} />
        )}
      >
        <Outlet />
      </ListAndDetail>
    </div>
  );
}
