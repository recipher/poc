// Sets a Novu environment up for Notifications (ADRs 0020, 0022, 0032): HMAC
// on for its in-app integration, and the `record-changed`,
// `holidays-sync-finished`, `worker-changed` and `account-changed`
// workflows. Idempotent,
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

/**
 * The workflow every Change to a Worker or Account was triggered on, before
 * each App had its own (ADR 0032). Kept up to date until a later deploy
 * deletes it (expand and contract, ADR 0024): an `InboxSubscriber` one
 * deploy behind still triggers it.
 */
export const recordChanged = "record-changed";

/** The workflow a Change to a Worker is triggered on. */
export const workerChanged = "worker-changed";

/** The workflow a Change to an Account is triggered on. */
export const accountChanged = "account-changed";

/** The workflow a Holidays Sync's finishing is triggered on. */
export const holidaysSyncFinished = "holidays-sync-finished";

/**
 * A record Event's in-app step, showing the subject and body
 * `InboxSubscriber` composes. Novu hands the browser the step's rendered
 * `data`, not the trigger's payload, and only scalars (at most 10, each at
 * most 256 characters), so the step maps the payload's `data` scalars
 * through; `fields` and `author` stay in the payload. Output sanitising is
 * off because the subject and body are plain text, which the Inbox renders
 * as text: sanitised, an `&` in a name would show as `&amp;`.
 */
const recordInAppStep = {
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
};

/**
 * A User's Notification preferences for a workflow until they choose (ADR
 * 0032): In-app on and Email off. Novu stores every Channel left out as on,
 * and `readOnly: false` lets a User change them.
 */
const defaultPreferences = {
  user: {
    all: { enabled: true, readOnly: false },
    channels: { in_app: { enabled: true }, email: { enabled: false } },
  },
};

/** `record-changed`: the record Event's in-app step, for either App. */
const workflow = {
  workflowId: recordChanged,
  name: "Record changed",
  active: true,
  validatePayload: false,
  // Required on update. `null`: no preferences of our own.
  preferences: { user: null },
  steps: [recordInAppStep],
};

/** `worker-changed`: `record-changed`'s in-app step, for Worker's Events. */
const workerChangedWorkflow = {
  workflowId: workerChanged,
  name: "Worker changed",
  active: true,
  validatePayload: false,
  preferences: defaultPreferences,
  steps: [recordInAppStep],
};

/** `account-changed`: `record-changed`'s in-app step, for Account's Events. */
const accountChangedWorkflow = {
  workflowId: accountChanged,
  name: "Account changed",
  active: true,
  validatePayload: false,
  preferences: defaultPreferences,
  steps: [recordInAppStep],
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
  await putWorkflow(environment, workerChangedWorkflow);
  await putWorkflow(environment, accountChangedWorkflow);
}
