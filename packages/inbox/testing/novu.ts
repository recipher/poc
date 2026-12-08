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
 * - `GET`, `PUT /v2/workflows/:workflowId` (404 when absent; `PUT` needs
 *   `preferences`, 400 without, as Novu's DTO does) and `POST
 *   /v2/workflows` (409 for a `workflowId` it holds).
 * - `POST /v1/events/trigger`: kept in `triggers`, every one, duplicates
 *   too (Novu answers a repeated `transactionId` with 201 as well, and
 *   drops it later, in its worker), answered 201 with `status`
 *   `triggerStatus` (`"processed"` unless set). Its subscriber, by
 *   `to.subscriberId`, joins `subscribers`.
 * - `DELETE /v2/subscribers/:subscriberId`: removes it from `subscribers`,
 *   404 when absent.
 *
 * `refuseNext(status, method?, path?, { after? })` answers the next
 * matching call (or the one after `after` more) with that status instead, and `breakNext(method?, path?)` fails it as the
 * network would, `fetch` rejecting. `requests` records each call as
 * `METHOD path`. Call `vi.unstubAllGlobals()` after each test.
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

      const subscriber = /^\/v2\/subscribers\/([^/]+)$/.exec(path);
      if (method === "DELETE" && subscriber) {
        const id = decodeURIComponent(subscriber[1]);
        if (!state.subscribers.delete(id)) {
          return error(404, `Subscriber ${id} not found`);
        }
        return Response.json({
          data: { acknowledged: true, status: "deleted" },
        });
      }

      return error(404, `Cannot ${method} ${path}`);
    }),
  );

  return state;
}
