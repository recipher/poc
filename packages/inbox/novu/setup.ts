// Sets a Novu environment up for Notifications (ADRs 0020, 0022): HMAC on
// for its in-app integration, and the `record-changed` workflow. Idempotent,
// so `novu:dev` runs it on every start and each deploy of a stage with Novu
// runs it too: Novu's API can switch HMAC on but, with an API key, can't
// report it, so setting it every time is the only guarantee.
//
// Plain `fetch`, free of SST and of `@novu/api`, so `node` runs it directly
// for `novu:dev` and infra runs it on the deploying machine.

/** A Novu environment, by its API's URL and its secret key. */
export interface NovuEnvironment {
  apiUrl: string;
  secretKey: string;
}

interface Integration {
  _id: string;
  providerId: string;
  channel: string;
}

/** A failed call to Novu's API, with its status. */
export class NovuApiError extends Error {
  readonly status: number;
  constructor(method: string, path: string, status: number, body: string) {
    super(`Novu answered ${method} ${path} with ${status}: ${body}`);
    this.name = "NovuApiError";
    this.status = status;
  }
}

/** Calls Novu's API as the environment, unwrapping its `{ data }`. */
async function call<T>(
  { apiUrl, secretKey }: NovuEnvironment,
  method: string,
  path: string,
  body?: unknown,
): Promise<T> {
  const response = await fetch(new URL(path, apiUrl), {
    method,
    headers: {
      Authorization: `ApiKey ${secretKey}`,
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    throw new NovuApiError(
      method,
      path,
      response.status,
      await response.text(),
    );
  }
  return ((await response.json()) as { data: T }).data;
}

/**
 * Switches HMAC on for the environment's Novu in-app integration, so Novu
 * checks the `subscriberHash` the browser opens a session with.
 */
async function turnHmacOn(environment: NovuEnvironment): Promise<void> {
  const integrations = await call<Integration[]>(
    environment,
    "GET",
    "/v1/integrations",
  );
  const inApp = integrations.find(
    ({ providerId, channel }) => providerId === "novu" && channel === "in_app",
  );
  if (!inApp) {
    throw new Error("The Novu environment has no Novu in-app integration.");
  }
  await call(environment, "PUT", `/v1/integrations/${inApp._id}`, {
    active: true,
    credentials: { hmac: true },
  });
}

/** The workflow every Change to a Worker or Account is triggered on. */
export const recordChanged = "record-changed";

/**
 * `record-changed`: one in-app step showing the subject and body
 * `InboxSubscriber` composes. Novu hands the browser the step's rendered
 * `data`, not the trigger's payload, and only scalars (at most 10, each at
 * most 256 characters), so the step maps the payload's `data` scalars
 * through; `fields` and `author` stay in the payload. Output sanitising is
 * off because the subject and body are plain text, which the Inbox renders
 * as text: sanitised, an `&` in a name would show as `&amp;`.
 */
const workflow = {
  workflowId: recordChanged,
  name: "Record changed",
  active: true,
  validatePayload: false,
  // Required on update. `null`: no preferences of our own.
  preferences: { user: null },
  steps: [
    {
      stepId: "in-app",
      name: "In-app",
      type: "in_app",
      controlValues: {
        subject: "{{payload.subject}}",
        body: "{{payload.body}}",
        data: {
          app: "{{payload.data.app}}",
          path: "{{payload.data.path}}",
          kind: "{{payload.data.kind}}",
          recordId: "{{payload.data.recordId}}",
        },
        disableOutputSanitization: true,
      },
    },
  ],
};

/**
 * Updates `record-changed` to `workflow`, or creates it when the
 * environment has none: Novu's own idempotent pattern, keyed by
 * `workflowId`.
 */
async function putRecordChanged(environment: NovuEnvironment): Promise<void> {
  try {
    await call(environment, "PUT", `/v2/workflows/${recordChanged}`, workflow);
  } catch (error) {
    if (!(error instanceof NovuApiError && error.status === 404)) throw error;
    await call(environment, "POST", "/v2/workflows", workflow);
  }
}

/** Sets the environment up: HMAC on, and `record-changed` as it should be. */
export async function setUpNovu(environment: NovuEnvironment): Promise<void> {
  await turnHmacOn(environment);
  await putRecordChanged(environment);
}
