import { vi } from "vitest";

/** An integration the fake environment holds, as Novu stores it. */
export interface FakeIntegration {
  _id: string;
  providerId: string;
  channel: string;
  identifier: string;
  name: string;
  active: boolean;
  /** The one Novu sends a Channel's messages through. */
  primary: boolean;
  credentials: Record<string, unknown>;
}

/** A workflow the fake environment holds: the body it was last given. */
export type FakeWorkflow = Record<string, unknown> & { workflowId: string };

/** A trigger the fake environment was sent: its body, as sent. */
export type FakeTrigger = Record<string, unknown> & {
  name: string;
  to: unknown;
  transactionId?: string;
};

/** A Channel's on or off, by Channel (`in_app`, `email`). */
export type FakeChannels = Record<string, boolean>;

/** A subscriber's Notification preferences, as Novu's API shows them. */
export interface FakePreferences {
  global: { enabled: boolean; channels: FakeChannels };
  workflows: {
    enabled: boolean;
    channels: FakeChannels;
    workflow: { identifier: string; name: string };
  }[];
}

/** The Channels Novu's preferences cover that our workflows use. */
const stepChannels = ["in_app", "email"];

/** The Channels a workflow has a step for. */
function channelsOf(workflow: FakeWorkflow): string[] {
  const steps = (workflow.steps ?? []) as { type?: string }[];
  return stepChannels.filter((channel) =>
    steps.some(({ type }) => type === channel),
  );
}

/** A workflow's own `preferences.user`, if it has any. */
function preferencesIn(workflow: FakeWorkflow) {
  return (
    workflow.preferences as
      | {
          user?: {
            all?: { readOnly?: boolean };
            channels?: Record<string, { enabled?: boolean }>;
          } | null;
        }
      | undefined
  )?.user;
}

/**
 * A fake Novu environment at `apiUrl`, behind `fetch`, answering only to
 * `Authorization: ApiKey <secretKey>` (401 otherwise), with every response
 * wrapped in `{ data }` as Novu's are.
 *
 * - `GET /v1/integrations`: the environment's integrations, credentials
 *   stripped, as Novu strips them for an API key. It starts with Novu's
 *   in-app integration, HMAC off as on a new Development environment, and
 *   Novu Cloud's demo email one, primary.
 * - `POST /v1/integrations`: adds one, not primary (409 for an
 *   `identifier` it holds).
 * - `PUT /v1/integrations/:id`: replaces the credentials with those sent,
 *   and sets `active` and `name` if sent.
 * - `POST /v1/integrations/:id/set-primary`: makes it its Channel's one
 *   primary integration, and active.
 * - `GET`, `PUT`, `DELETE /v2/workflows/:workflowId` (404 when absent;
 *   `PUT` needs `preferences`, 400 without, as Novu's DTO does; `DELETE`
 *   answers 204 with no body, as Novu does) and `POST /v2/workflows` (409
 *   for a `workflowId` it holds).
 * - `POST /v1/events/trigger`: kept in `triggers`, every one, duplicates
 *   too (Novu answers a repeated `transactionId` with 201 as well, and
 *   drops it later, in its worker), answered 201 with `status`
 *   `triggerStatus` (`"processed"` unless set). Its subscriber, by
 *   `to.subscriberId`, joins `subscribers`.
 * - `POST /v2/subscribers`: adds `subscriberId` to `subscribers`, or
 *   leaves it there, as Novu upserts.
 * - `GET /v2/subscribers/:subscriberId/preferences`: its Notification
 *   preferences (`preferencesOf`), 404 for a subscriber it doesn't hold.
 * - `PATCH /v2/subscribers/:subscriberId/preferences`: `{ channels,
 *   workflowId? }`, one workflow's Channels, or with no `workflowId` the
 *   global ones, which, as Novu's do, also replace every workflow's for
 *   the Channels given. 404 for a subscriber or workflow it doesn't hold.
 * - `DELETE /v2/subscribers/:subscriberId`: removes it from `subscribers`,
 *   its preferences with it, 404 when absent.
 *
 * `refuseNext(status, method?, path?, { after? })` answers the next
 * matching call (or the one after `after` more) with that status instead, and `breakNext(method?, path?)` fails it as the
 * network would, `fetch` rejecting. `requests` records each call as
 * `METHOD path`. Vitest restores the stubbed `fetch` before the next test (`unstubGlobals`).
 */
export function fakeNovu({
  apiUrl,
  secretKey,
}: {
  apiUrl: string;
  secretKey: string;
}) {
  const origin = new URL(apiUrl).origin;
  // Each refusal's status, 0 for a network failure, and how many matching
  // calls to let through first.
  const refusals: {
    status: number;
    method?: string;
    path?: string;
    after: number;
  }[] = [];
  const state = {
    integrations: [
      {
        _id: "integration-in-app",
        providerId: "novu",
        channel: "in_app",
        identifier: "novu-inbox",
        name: "Novu Inbox",
        active: true,
        primary: false,
        credentials: {},
      },
      {
        _id: "integration-email",
        providerId: "novu-email",
        channel: "email",
        identifier: "novu-email",
        name: "Novu Email",
        active: true,
        primary: true,
        credentials: { apiKey: "email-key" },
      },
    ] as FakeIntegration[],
    workflows: [] as FakeWorkflow[],
    triggers: [] as FakeTrigger[],
    subscribers: new Set<string>(),
    /**
     * The preferences each subscriber chose, by subscriberId: the global
     * Channels, and each workflow's, by workflowId. What they didn't choose
     * comes from the workflow's own `preferences`.
     */
    chosen: new Map<
      string,
      { global: FakeChannels; workflows: Map<string, FakeChannels> }
    >(),
    /**
     * A subscriber's Notification preferences, as Novu's API shows them:
     * every workflow but the critical (`readOnly`) ones, each Channel it has
     * a step for being what the subscriber chose for the workflow, else
     * their global choice, else the workflow's default (on unless it says
     * otherwise). `undefined` for a subscriber it doesn't hold.
     */
    preferencesOf(subscriberId: string): FakePreferences | undefined {
      if (!state.subscribers.has(subscriberId)) return undefined;
      const chosen = state.chosen.get(subscriberId);
      const global = chosen?.global ?? {};
      return {
        global: {
          enabled: true,
          channels: { in_app: true, email: true, ...global },
        },
        workflows: state.workflows
          .filter((workflow) => !preferencesIn(workflow)?.all?.readOnly)
          .map((workflow) => {
            const own = chosen?.workflows.get(workflow.workflowId) ?? {};
            const defaults = preferencesIn(workflow)?.channels ?? {};
            const channels = Object.fromEntries(
              channelsOf(workflow).map((channel) => [
                channel,
                own[channel] ??
                  global[channel] ??
                  defaults[channel]?.enabled ??
                  true,
              ]),
            );
            return {
              enabled: true,
              channels,
              workflow: {
                identifier: workflow.workflowId,
                name: String(workflow.name ?? workflow.workflowId),
              },
            };
          }),
      };
    },
    /**
     * Chooses `channels` for a subscriber, made if new: for one workflow, or
     * with no `workflowId` globally, as `PATCH .../preferences` does.
     */
    choose(subscriberId: string, channels: FakeChannels, workflowId?: string) {
      state.subscribers.add(subscriberId);
      const chosen = state.chosen.get(subscriberId) ?? {
        global: {},
        workflows: new Map<string, FakeChannels>(),
      };
      state.chosen.set(subscriberId, chosen);
      if (workflowId) {
        chosen.workflows.set(workflowId, {
          ...chosen.workflows.get(workflowId),
          ...channels,
        });
        return;
      }
      Object.assign(chosen.global, channels);
      for (const own of chosen.workflows.values()) {
        for (const channel of Object.keys(channels)) delete own[channel];
      }
    },
    /** The `status` a trigger is answered with. */
    triggerStatus: "processed",
    requests: [] as string[],
    /** The in-app integration, credentials and all. */
    inAppIntegration() {
      return state.integrations.find(
        (integration) =>
          integration.providerId === "novu" && integration.channel === "in_app",
      )!;
    },
    /** The email integrations, credentials and all, oldest first. */
    emailIntegrations() {
      return state.integrations.filter(({ channel }) => channel === "email");
    },
    refuseNext(
      status: number,
      method?: string,
      path?: string,
      { after = 0 }: { after?: number } = {},
    ) {
      refusals.push({ status, method, path, after });
    },
    breakNext(method?: string, path?: string) {
      refusals.push({ status: 0, method, path, after: 0 });
    },
  };

  /** An integration as Novu shows it to an API key: no credentials. */
  function shown(integration: FakeIntegration) {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { credentials, ...rest } = integration;
    return rest;
  }

  function error(status: number, message: string) {
    return Response.json({ statusCode: status, message }, { status });
  }

  function refused(method: string, path: string) {
    const index = refusals.findIndex(
      (refusal) =>
        (!refusal.method || refusal.method === method) &&
        (!refusal.path || refusal.path === path),
    );
    if (index < 0) return undefined;
    if (refusals[index].after > 0) {
      refusals[index].after -= 1;
      return undefined;
    }
    const [{ status }] = refusals.splice(index, 1);
    if (status === 0) throw new TypeError("fetch failed");
    return error(status, `Refused with ${status}`);
  }

  vi.stubGlobal(
    "fetch",
    vi.fn<typeof globalThis.fetch>(async (input, init) => {
      const request = new Request(input, init);
      const url = new URL(request.url);
      if (url.origin !== origin) throw new Error(`Unexpected ${request.url}`);
      const { method } = request;
      const path = url.pathname;
      state.requests.push(`${method} ${path}`);

      if (request.headers.get("Authorization") !== `ApiKey ${secretKey}`) {
        return error(401, "API Key not found");
      }
      const refusal = refused(method, path);
      if (refusal) return refusal;

      if (method === "GET" && path === "/v1/integrations") {
        return Response.json({ data: state.integrations.map(shown) });
      }

      if (method === "POST" && path === "/v1/integrations") {
        const body = (await request.json()) as Omit<
          FakeIntegration,
          "_id" | "primary"
        >;
        if (state.integrations.some((i) => i.identifier === body.identifier)) {
          return error(409, "Integration identifier already exists");
        }
        const created: FakeIntegration = {
          _id: `integration-${state.integrations.length + 1}`,
          providerId: body.providerId,
          channel: body.channel,
          identifier: body.identifier,
          name: body.name,
          active: body.active ?? false,
          primary: false,
          credentials: body.credentials ?? {},
        };
        state.integrations.push(created);
        return Response.json({ data: shown(created) }, { status: 201 });
      }

      const primary = /^\/v1\/integrations\/([^/]+)\/set-primary$/.exec(path);
      if (method === "POST" && primary) {
        const found = state.integrations.find(({ _id }) => _id === primary[1]);
        if (!found) return error(404, "Integration not found");
        for (const each of state.integrations) {
          if (each.channel === found.channel) each.primary = each === found;
        }
        found.active = true;
        return Response.json({ data: shown(found) });
      }

      const integration = /^\/v1\/integrations\/([^/]+)$/.exec(path);
      if (method === "PUT" && integration) {
        const found = state.integrations.find(
          ({ _id }) => _id === integration[1],
        );
        if (!found) return error(404, "Integration not found");
        const body = (await request.json()) as {
          credentials?: Record<string, unknown>;
          active?: boolean;
          name?: string;
        };
        if (body.credentials) found.credentials = body.credentials;
        if (body.active !== undefined) found.active = body.active;
        if (body.name !== undefined) found.name = body.name;
        return Response.json({ data: shown(found) });
      }

      if (method === "POST" && path === "/v2/workflows") {
        const body = (await request.json()) as FakeWorkflow;
        if (state.workflows.some((w) => w.workflowId === body.workflowId)) {
          return error(409, "Workflow already exists");
        }
        state.workflows.push(body);
        return Response.json({ data: body }, { status: 201 });
      }

      const workflow = /^\/v2\/workflows\/([^/]+)$/.exec(path);
      if (workflow) {
        const index = state.workflows.findIndex(
          (w) => w.workflowId === workflow[1],
        );
        if (method === "GET") {
          if (index < 0) return error(404, "Workflow not found");
          return Response.json({ data: state.workflows[index] });
        }
        if (method === "PUT") {
          if (index < 0) return error(404, "Workflow not found");
          const body = (await request.json()) as Record<string, unknown>;
          if (!body.preferences) {
            return error(400, "preferences should not be null or undefined");
          }
          state.workflows[index] = { ...body, workflowId: workflow[1] };
          return Response.json({ data: state.workflows[index] });
        }
        if (method === "DELETE") {
          if (index < 0) return error(404, "Workflow not found");
          state.workflows.splice(index, 1);
          return new Response(null, { status: 204 });
        }
      }

      if (method === "POST" && path === "/v1/events/trigger") {
        const body = (await request.json()) as FakeTrigger;
        state.triggers.push(body);
        const { subscriberId } = (body.to ?? {}) as { subscriberId?: string };
        if (subscriberId) state.subscribers.add(subscriberId);
        return Response.json(
          {
            data: {
              acknowledged: true,
              status: state.triggerStatus,
              transactionId: body.transactionId,
            },
          },
          { status: 201 },
        );
      }

      if (method === "POST" && path === "/v2/subscribers") {
        const body = (await request.json()) as {
          subscriberId: string;
          email?: string;
        };
        state.subscribers.add(body.subscriberId);
        return Response.json({ data: body }, { status: 201 });
      }

      const preferences = /^\/v2\/subscribers\/([^/]+)\/preferences$/.exec(
        path,
      );
      if (preferences) {
        const id = decodeURIComponent(preferences[1]);
        if (!state.subscribers.has(id)) {
          return error(404, `Subscriber with id: ${id} not found`);
        }
        if (method === "PATCH") {
          const body = (await request.json()) as {
            channels: FakeChannels;
            workflowId?: string;
          };
          if (
            body.workflowId &&
            !state.workflows.some((w) => w.workflowId === body.workflowId)
          ) {
            return error(404, `Workflow ${body.workflowId} not found`);
          }
          state.choose(id, body.channels, body.workflowId);
        }
        if (method === "GET" || method === "PATCH") {
          return Response.json({ data: state.preferencesOf(id) });
        }
      }

      const subscriber = /^\/v2\/subscribers\/([^/]+)$/.exec(path);
      if (method === "DELETE" && subscriber) {
        const id = decodeURIComponent(subscriber[1]);
        if (!state.subscribers.delete(id)) {
          return error(404, `Subscriber ${id} not found`);
        }
        state.chosen.delete(id);
        return Response.json({
          data: { acknowledged: true, status: "deleted" },
        });
      }

      return error(404, `Cannot ${method} ${path}`);
    }),
  );

  return state;
}
