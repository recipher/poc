// A stand-in for Time, an External App the suite doesn't run: its two tool
// endpoints, with one Tool that acts, for the Assistant's Proposals, and one
// that reads and never answers; its `GET /home`, which Home's server reads
// (ADR 0107); and one page, with something to lose (`unsaved.ts`). The tool
// endpoints, the credentials' checks and the tool gate are the real ones
// (`@poc/tools`, `@poc/auth`, the local OpenFGA's `e2e` store), wired as an
// App's root wires them; only the Tools and what Home is told are made up.
// Loaded through Vite (`stand-ins.ts`).

import { getUser, withUser } from "@poc/auth/react-router.server";
import { FgaUnavailable, type ListCache } from "@poc/fga";
import { fgaContext } from "@poc/fga/react-router.server";
import { defineTool } from "@poc/tools";
import { homeEndpoint, toolEndpoints } from "@poc/tools/react-router.server";
import type { MiddlewareFunction, RouterContextProvider } from "react-router";
import { z } from "zod";

import { accounts } from "../../account/db/seeded-accounts.ts";
import {
  coveredBody,
  managerBody,
  quietBody,
  workerBody,
} from "../../home/app/test/time-answer.ts";
import { timeTestUrl, timeUrl } from "./config.ts";
import {
  answering,
  fga,
  homeFailures,
  notFound,
  standInAuth,
} from "./stand-in.ts";
import { withUnsavedPage } from "./unsaved.ts";

const auth = standInAuth("time", timeUrl);

/**
 * What the stand-in has requested, in memory: by a call's key, as an App's
 * keys table holds it, and the days so far under each `ref`, which is all
 * that can change what it would do.
 */
const requested = {
  byKey: new Map<string, { days: number }>(),
  daysByRef: new Map<string, number>(),
  /** How often a `flaky` request has been asked what it would do, by ref. */
  flakyAsked: new Map<string, number>(),
  /** The keys a `lost` request has failed for, once each. */
  lost: new Set<string>(),
};

const days = (count: number) => `${count} ${count === 1 ? "day" : "days"}`;

/**
 * Asks for Leave: it proposes what it would ask for and writes nothing.
 * A request with a `ref` counts towards that ref's days, which its summary
 * and fingerprint then carry, so a journey can put a waiting Proposal out
 * of date by having another request made under the same ref.
 *
 * Two inputs make the first Confirm go wrong, and Try again work:
 *
 * - `flaky`, before anything is done, as an App whose FGA didn't answer:
 *   it fails the second time it's asked what it would do, which is the
 *   first Confirm's fresh look (the first is the card's).
 * - `lost`, once the request is made, as an App whose answer never came
 *   back: the Shell can't tell whether it was done, and Try again finds
 *   that it was.
 */
const requestLeave = defineTool({
  name: "request_leave",
  description: "Asks for Annual leave for the User.",
  kind: "acts",
  action: "Request Leave",
  input: z.object({
    days: z.number().int().min(1),
    ref: z.string().optional(),
    flaky: z.boolean().optional(),
    lost: z.boolean().optional(),
  }),
  output: z.object({ requested: z.boolean(), link: z.string() }),
  async propose({ days: count, ref, flaky }) {
    if (flaky) {
      const asked = (requested.flakyAsked.get(ref ?? "") ?? 0) + 1;
      requested.flakyAsked.set(ref ?? "", asked);
      if (asked === 2) throw new FgaUnavailable();
    }
    const already = ref === undefined ? 0 : (requested.daysByRef.get(ref) ?? 0);
    return {
      summary: `Annual leave, ${days(count)}${already > 0 ? `, with ${days(already)} already requested` : ""}`,
      fingerprint: `annual:${count}:${already}`,
    };
  },
  async done(key) {
    return requested.byKey.has(key) ? made : undefined;
  },
  async do({ days: count, ref, lost }, _context, key) {
    requested.byKey.set(key, { days: count });
    if (ref !== undefined) {
      requested.daysByRef.set(ref, (requested.daysByRef.get(ref) ?? 0) + count);
    }
    if (lost && !requested.lost.has(key)) {
      requested.lost.add(key);
      throw new Error("The stand-in Time lost its answer, as asked.");
    }
    return made;
  },
});

/** What a request answers once it's made: its page doesn't show it. */
const made = { requested: true, link: "/time" };

/**
 * A Tool that reads and never answers: the stand-in lists it and fails
 * each call, as an App that has gone wrong does, so the Shell says Time
 * didn't answer.
 */
const getMyTimeOff = defineTool({
  name: "get_my_time_off",
  description: "The User's own Time off, which the stand-in never gives.",
  kind: "reads",
  input: z.object({}),
  output: z.object({}),
  async run() {
    throw new Error("The stand-in Time doesn't answer this, as asked.");
  },
});

const tools = toolEndpoints({
  slug: "time",
  tools: [requestLeave, getMyTimeOff],
  checkCredential: auth.checkCredential,
  context: () => undefined,
});

/** Nothing's cached: FGA is asked each time. */
const noCache: ListCache = {
  get: async () => undefined,
  put: async () => {},
  clear: async () => {},
};

const failures = homeFailures(timeTestUrl);

/** The seeded Worker Hannah Price, Unallocated in the United Kingdom. */
const hannahId = "01KVEJTS00VGMJK1D4MQF9ZJJ2";

/**
 * What Home is told of its User, with the parts and the `?account=` rule of
 * Time's own `GET /home` (its README, "What Home shows"), as FGA says whom
 * they are and manage: `worker` for a Worker's Owner, `manager` for whoever
 * sees an Account's Workers, and `covered` for whoever's HR teams cover any,
 * when Home asks with `?covered`. The figures are Home's own tests', whose rows
 * are all of one seeded Account, or for `covered` of Workers in the United
 * Kingdom: an Account or a Worker a test made has nothing in Time.
 */
async function homeSummary(
  request: Request,
  context: Readonly<RouterContextProvider>,
) {
  failures.check(getUser(context).email);
  const asker = context.get(fgaContext);
  const { searchParams } = new URL(request.url);
  const [owned, managed, covered] = await Promise.all([
    asker.listViewable("worker", noCache, { relation: "owner" }),
    asker.listViewable("account", noCache, { relation: "can_view_workers" }),
    searchParams.has("covered")
      ? asker.listHeld("worker", "covered_by_hr", noCache)
      : ([] as string[]),
  ]);
  const account = searchParams.get("account");
  const inScope = accounts.find(({ id }) =>
    managed.includes(account ?? "") ? id === account : managed.includes(id),
  );
  return {
    ...(owned.length > 0 && { worker: workerBody }),
    ...(managed.length > 0 && {
      manager: {
        ...(inScope ? managerBody(inScope.id, inScope.name) : quietBody),
        account: managed.includes(account ?? "") ? account : null,
      },
    }),
    ...(covered.length > 0 && {
      covered: covered.includes(hannahId) ? coveredBody : quietBody,
    }),
  };
}

const home = homeEndpoint({
  slug: "time",
  checkHomeCredential: auth.checkHomeCredential,
  read: ({ request, context }) => homeSummary(request, context),
});

const asTime = answering([
  {
    id: "root",
    path: "/",
    middleware: [
      home.signIn(tools.signIn(notFound)),
      // Asks FGA as the credential's User, for the tool gate and Home.
      withUser((user, context) =>
        context.set(fgaContext, fga.asker(user.email)),
      ),
      home.gate(tools.gate(notFound)),
    ] as MiddlewareFunction[],
    children: [
      { id: "tools", path: "tools", loader: tools.list.loader },
      { id: "tool", path: "tools/:name", action: tools.run.action },
      { id: "home", path: "home", loader: home.loader },
    ],
  },
]);

export const answer = withUnsavedPage(failures.setBefore(asTime));
