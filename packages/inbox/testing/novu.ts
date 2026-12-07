import { vi } from "vitest";

/** An integration the fake environment holds, as Novu stores it. */
export interface FakeIntegration {
  _id: string;
  providerId: string;
  channel: string;
  active: boolean;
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
 *   an email one.
 * - `PUT /v1/integrations/:id`: replaces the credentials with those sent,
 *   and sets `active` if sent.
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
        active: true,
        credentials: {},
      },
      {
        _id: "integration-email",
        providerId: "novu-email",
        channel: "email",
        active: true,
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
        return Response.json({
          data: state.integrations.map(
            // eslint-disable-next-line @typescript-eslint/no-unused-vars
            ({ credentials, ...integration }) => integration,
          ),
        });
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
        };
        if (body.credentials) found.credentials = body.credentials;
        if (body.active !== undefined) found.active = body.active;
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        const { credentials, ...shown } = found;
        return Response.json({ data: shown });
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
