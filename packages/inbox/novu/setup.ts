// Sets a Novu environment up for Notifications (ADRs 0020, 0022): HMAC on
// for its in-app integration, and the `record-changed` and
// `holidays-sync-finished` workflows. Idempotent,
// so `novu:dev` runs it on every start and each deploy of a stage with Novu
// runs it too: Novu's API can switch HMAC on but, with an API key, can't
// report it, so setting it every time is the only guarantee.
//
// Plain `fetch` (`api.ts`), free of SST and of `@novu/api`, so `node` runs
// it directly for `novu:dev` and infra runs it on the deploying machine.

import { call, NovuApiError, type NovuEnvironment } from "./api.ts";

export { NovuApiError, type NovuEnvironment };

interface Integration {
  _id: string;
  providerId: string;
  channel: string;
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

/** The workflow a Holidays Sync's finishing is triggered on. */
export const holidaysSyncFinished = "holidays-sync-finished";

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
 * `holidays-sync-finished`: one in-app step showing the subject and body
 * `InboxSubscriber` composes for a finished Sync, told to the Administrator
 * who started it. As `record-changed`, the step maps the payload's `data`
 * scalars through for the browser: `app` and `path` open the Sync page for
 * the year.
 */
const syncFinishedWorkflow = {
  workflowId: holidaysSyncFinished,
  name: "Holidays Sync finished",
  active: true,
  validatePayload: false,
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
          year: "{{payload.data.year}}",
          outcome: "{{payload.data.outcome}}",
        },
        disableOutputSanitization: true,
      },
    },
  ],
};

/**
 * Updates a workflow to `definition`, or creates it when the environment
 * has none: Novu's own idempotent pattern, keyed by `workflowId`.
 */
async function putWorkflow(
  environment: NovuEnvironment,
  definition: { workflowId: string },
): Promise<void> {
  try {
    await call(
      environment,
      "PUT",
      `/v2/workflows/${definition.workflowId}`,
      definition,
    );
  } catch (error) {
    if (!(error instanceof NovuApiError && error.status === 404)) throw error;
    await call(environment, "POST", "/v2/workflows", definition);
  }
}

/** Sets the environment up: HMAC on, and every workflow as it should be. */
export async function setUpNovu(environment: NovuEnvironment): Promise<void> {
  await turnHmacOn(environment);
  await putWorkflow(environment, workflow);
  await putWorkflow(environment, syncFinishedWorkflow);
}
