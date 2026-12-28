// Sets a Novu environment up for Notifications (ADRs 0020, 0022, 0032): HMAC
// on for its in-app integration, its email integration (SES on a stage
// that sends email, SMTP to Mailpit locally), the
// `holidays-sync-finished`, `worker-changed`, `account-changed`,
// `time-off`, `files-changed` and `entities-changed` workflows, and the critical `email-changed`
// and `email-change-confirmation` (ADR 0031), `email-change-started` and
// `email-change-refused` (ADR 0042), and `files-critical` and
// `access-given` (ADR 0116). It deletes `record-changed`,
// which they replaced (ADR 0032). Idempotent,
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
  identifier?: string;
}

/**
 * Where a Novu environment's email goes (ADRs 0032, 0046): Amazon SES, on a
 * stage, by the access key infra makes for Novu; Novu Cloud's demo email
 * integration, on a stage that sends email without SES (`qa`), from Novu's
 * own sender and only to the Novu account's address; or an SMTP server,
 * Mailpit for the local Novu. `from` is the sending address, and
 * `senderName` its name.
 */
export type EmailIntegration =
  | { provider: "novu-demo" }
  | {
      provider: "ses";
      region: string;
      accessKeyId: string;
      secretAccessKey: string;
      from: string;
      senderName: string;
    }
  | {
      provider: "smtp";
      host: string;
      port: number;
      from: string;
      senderName: string;
    };

/**
 * Novu Cloud's demo email integration's provider, which every Novu Cloud
 * environment starts with, active and primary (ADR 0046).
 */
const demoEmailProvider = "novu-email";

/**
 * What `setUpNovu` sets up: the environment, and where its email goes.
 * Without `email` (a stage that doesn't send email yet, infra/novu.ts),
 * its email integrations are left as they are.
 */
export interface NovuSetup extends NovuEnvironment {
  email?: EmailIntegration;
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
 * The email integration Novu is given for `email`: its provider, our own
 * identifier (one per provider, so a second run finds it), and its
 * credentials as Novu names them. SES's access key goes in as `apiKey` and
 * `secretKey`; Novu stores SMTP's port as a string.
 */
function emailIntegration(
  email: Exclude<EmailIntegration, { provider: "novu-demo" }>,
) {
  if (email.provider === "ses") {
    return {
      providerId: "ses",
      identifier: "poc-email-ses",
      name: "Pock email (SES)",
      credentials: {
        apiKey: email.accessKeyId,
        secretKey: email.secretAccessKey,
        region: email.region,
        from: email.from,
        senderName: email.senderName,
      },
    };
  }
  return {
    providerId: "nodemailer",
    identifier: "poc-email-smtp",
    name: "Pock email (SMTP)",
    credentials: {
      host: email.host,
      port: String(email.port),
      secure: false,
      from: email.from,
      senderName: email.senderName,
    },
  };
}

/**
 * Makes the environment's email go where `email` says: our integration,
 * updated (credentials, name, active) or created, then made the email
 * Channel's primary one, which Novu sends every email step through. Any
 * other email integration (Novu Cloud's demo one) is left, no longer
 * primary. For `novu-demo`, Novu Cloud's demo integration is the one made
 * active and primary instead, and ours, if any, are left, no longer
 * primary.
 */
async function setUpEmail(
  environment: NovuEnvironment,
  email: EmailIntegration,
): Promise<void> {
  const integrations = await call<Integration[]>(
    environment,
    "GET",
    "/v1/integrations",
  );
  if (email.provider === "novu-demo") {
    const demo = integrations.find(
      ({ providerId, channel }) =>
        providerId === demoEmailProvider && channel === "email",
    );
    if (!demo) {
      throw new Error(
        `The Novu environment has no demo email integration (${demoEmailProvider}).`,
      );
    }
    await call(environment, "PUT", `/v1/integrations/${demo._id}`, {
      active: true,
    });
    await call(
      environment,
      "POST",
      `/v1/integrations/${demo._id}/set-primary`,
      {},
    );
    return;
  }
  const { providerId, identifier, name, credentials } = emailIntegration(email);
  const existing = integrations.find(
    (integration) => integration.identifier === identifier,
  );
  const { _id } = existing
    ? await call<Integration>(
        environment,
        "PUT",
        `/v1/integrations/${existing._id}`,
        { name, active: true, check: false, credentials },
      )
    : await call<Integration>(environment, "POST", "/v1/integrations", {
        providerId,
        channel: "email",
        identifier,
        name,
        active: true,
        check: false,
        credentials,
      });
  await call(environment, "POST", `/v1/integrations/${_id}/set-primary`, {});
}

/**
 * The workflow every Change to a Worker or Account was triggered on, before
 * each App had its own (ADR 0032). Nothing triggers it now, so `setUpNovu`
 * deletes it: the contract step of the split (ADR 0024's expand and
 * contract). The Notifications it made keep their `data.app`.
 */
const recordChanged = "record-changed";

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
 * Every App's email step (ADR 0032): the in-app step's subject and body, and
 * a link to the record's Shell URL, `payload.url`, which `InboxSubscriber`
 * composes. The body is HTML, so the payload's plain text is escaped into
 * it; the subject is plain text already. Novu sends it to the address the
 * trigger gives (`to.email`), and only when the User's Notification
 * preference for the workflow has Email on.
 */
const emailStep = {
  stepId: "email",
  name: "Email",
  type: "email",
  controlValues: {
    subject: "{{payload.subject}}",
    editorType: "html",
    body: '<p>{{payload.body | escape}}</p><p><a href="{{payload.url | escape}}">Open in Pock</a></p>',
  },
};

/**
 * A User's Notification preferences for a workflow until they choose (ADR
 * 0032): In-app on and Email off, for every App but Files. Novu stores every Channel left out as on,
 * and `readOnly: false` lets a User change them.
 */
const defaultPreferences = {
  user: {
    all: { enabled: true, readOnly: false },
    channels: { in_app: { enabled: true }, email: { enabled: false } },
  },
};

/**
 * `worker-changed`: the record Event's in-app step, and the email step, for
 * Worker's Events.
 */
const workerChangedWorkflow = {
  workflowId: workerChanged,
  name: "Worker changed",
  active: true,
  validatePayload: false,
  preferences: defaultPreferences,
  steps: [recordInAppStep, emailStep],
};

/**
 * `account-changed`: the record Event's in-app step, and the email step, for
 * Account's Events.
 */
const accountChangedWorkflow = {
  workflowId: accountChanged,
  name: "Account changed",
  active: true,
  validatePayload: false,
  preferences: defaultPreferences,
  steps: [recordInAppStep, emailStep],
};

/**
 * `holidays-sync-finished`: an in-app step showing the subject and body
 * `InboxSubscriber` composes for a finished Sync, told to the Administrator
 * who started it, and the email step. As a record Event's, the in-app step
 * maps the payload's `data` scalars through for the browser: `app` and
 * `path` open the Sync page for the year.
 */
const syncFinishedWorkflow = {
  workflowId: holidaysSyncFinished,
  name: "Holidays Sync finished",
  active: true,
  validatePayload: false,
  preferences: defaultPreferences,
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
    emailStep,
  ],
};

/**
 * The workflow Files' Events are triggered on (ADR 0116), but for those about
 * a possible breach.
 */
export const filesChanged = "files-changed";

/**
 * The workflow Files' Events about a possible breach are triggered on: a
 * Transfer Reported, a Misdelivery, copies to delete, and what follows from
 * them (ADR 0116). The browser is given a Notification's workflow, so its
 * name says nothing of a Misdelivery, which a receiving side is never told.
 */
export const filesCritical = "files-critical";

/**
 * The workflow Entities' Events are triggered on (ADR 0116), but for "You now
 * have access".
 */
export const entitiesChanged = "entities-changed";

/**
 * The workflow someone is told on that they've been added to an Operations
 * team or Payroll provider (ADR 0116).
 */
export const accessGiven = "access-given";

/**
 * Files' and Entities' in-app step: as a record Event's, but its `data` is only `app` and
 * `path`, where it opens.
 */
const pageInAppStep = {
  stepId: "in-app",
  name: "In-app",
  type: "in_app",
  controlValues: {
    subject: "{{payload.subject}}",
    body: "{{payload.body}}",
    data: {
      app: "{{payload.data.app}}",
      path: "{{payload.data.path}}",
    },
    disableOutputSanitization: true,
  },
};

/**
 * `files-changed`: In-app and Email both on until a User chooses, unlike
 * every other App's, as a Counterparty may rarely open the Shell (ADR 0116).
 */
const filesChangedWorkflow = {
  workflowId: filesChanged,
  name: "Files",
  active: true,
  validatePayload: false,
  preferences: {
    user: {
      all: { enabled: true, readOnly: false },
      channels: { in_app: { enabled: true }, email: { enabled: true } },
    },
  },
  steps: [pageInAppStep, emailStep],
};

/** `entities-changed`: Email off until a User chooses, as most Apps' is. */
const entitiesChangedWorkflow = {
  workflowId: entitiesChanged,
  name: "Legal Entities",
  active: true,
  validatePayload: false,
  preferences: defaultPreferences,
  steps: [pageInAppStep, emailStep],
};

/** The workflow Time's Time off Events are triggered on (ADR 0072). */
export const timeOff = "time-off";

/**
 * `time-off`: an in-app step showing the subject and body `InboxSubscriber`
 * composes for an Approver told of a request or a Worker told of what
 * someone else did to their Time off, and the email step. As a record
 * Event's, the in-app step maps the payload's `data` scalars through for
 * the browser: `app` and `path` open the Time off in Time.
 */
const timeOffWorkflow = {
  workflowId: timeOff,
  name: "Time off",
  active: true,
  validatePayload: false,
  preferences: defaultPreferences,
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
          timeOffId: "{{payload.data.timeOffId}}",
        },
        disableOutputSanitization: true,
      },
    },
    emailStep,
  ],
};

/**
 * The workflow an Email change's confirmation triggers to the User's old
 * address (ADR 0031), telling them their email changed.
 */
export const emailChanged = "email-changed";

/**
 * The workflow Settings triggers when a User starts an Email change (ADR
 * 0031), to the new address: the link to confirm it, `payload.link` (the
 * confirmation page's Shell URL), and when it expires, `payload.expiresAt`,
 * in words. For a change someone else asked for from a Worker or Account
 * (ADR 0042), `payload.askedBy` names them.
 */
export const emailChangeConfirmation = "email-change-confirmation";

/**
 * The workflow Settings triggers to the old address when it starts an
 * Email change someone else asked for (ADR 0042): who asked,
 * `payload.askedBy`, the email asked for, `payload.newEmail`, and when the
 * link expires, `payload.expiresAt`, in words.
 */
export const emailChangeStarted = "email-change-started";

/**
 * A workflow no Notification preference can turn off (ADRs 0031, 0032):
 * `readOnly`, so Novu never lists it among a subscriber's preferences, and
 * it sends whatever a User chose.
 */
const criticalPreferences = {
  user: {
    all: { enabled: true, readOnly: true },
    channels: { email: { enabled: true } },
  },
};

/** `criticalPreferences`, for a workflow that goes In-app as well. */
const alwaysInAppAndEmail = {
  user: {
    all: { enabled: true, readOnly: true },
    channels: { in_app: { enabled: true }, email: { enabled: true } },
  },
};

/**
 * `email-changed`: email only, and critical, to the old address: what
 * changed and when, and what to do if it wasn't them. The payload's `from`,
 * `to` and `when` (the time, already worded) are plain text, so escaped
 * into the HTML.
 */
const emailChangedWorkflow = {
  workflowId: emailChanged,
  name: "Email changed",
  active: true,
  validatePayload: false,
  preferences: criticalPreferences,
  steps: [
    {
      stepId: "email",
      name: "Email",
      type: "email",
      controlValues: {
        subject: "Your Pock email changed",
        editorType: "html",
        body:
          "<p>The email you sign in to Pock with changed from {{payload.from | escape}} to {{payload.to | escape}} on {{payload.when | escape}}. Pock writes to the new one from now on.</p>" +
          "<p>If you didn't change it, someone else may have signed in as you: tell your Administrator straight away.</p>",
      },
    },
  ],
};

/**
 * `email-change-confirmation`: email only, and critical, to the new
 * address. The body is HTML, so the payload is escaped into it.
 */
const emailChangeConfirmationWorkflow = {
  workflowId: emailChangeConfirmation,
  name: "Email change confirmation",
  active: true,
  validatePayload: false,
  preferences: criticalPreferences,
  steps: [
    {
      stepId: "email",
      name: "Email",
      type: "email",
      controlValues: {
        subject: "Confirm your new email for Pock",
        editorType: "html",
        body: [
          // Liquid: `askedBy` is absent from a change the User started.
          "{% if payload.askedBy %}<p>{{payload.askedBy | escape}} asked to change your Pock email to this address.</p>{% else %}",
          "<p>You asked to sign in to Pock with this email address from now on.</p>",
          "{% endif %}",
          "<p>To confirm, open this link while you're signed in to Pock. It works until {{payload.expiresAt | escape}}.</p>",
          '<p><a href="{{payload.link | escape}}">Confirm your new email</a></p>',
          "<p>If it wasn't you, ignore this email: nothing changes unless the link is followed.</p>",
        ].join(""),
      },
    },
  ],
};

/**
 * `email-change-started`: email only, and critical, to the old address, so
 * a User hears of a change asked for in their name before anything moves.
 * The payload is plain text, so escaped into the HTML.
 */
const emailChangeStartedWorkflow = {
  workflowId: emailChangeStarted,
  name: "Email change started",
  active: true,
  validatePayload: false,
  preferences: criticalPreferences,
  steps: [
    {
      stepId: "email",
      name: "Email",
      type: "email",
      controlValues: {
        subject: "Someone asked to change your Pock email",
        editorType: "html",
        body:
          "<p>{{payload.askedBy | escape}} asked to change the email you sign in to Pock with to {{payload.newEmail | escape}}.</p>" +
          "<p>Nothing changes unless you open the link we sent to {{payload.newEmail | escape}} while you’re signed in to Pock, before {{payload.expiresAt | escape}}.</p>" +
          "<p>If that isn’t your address, ignore the link and tell {{payload.askedBy | escape}} or your Administrator.</p>",
      },
    },
  ],
};

/**
 * The workflow the Inbox triggers, from Settings' `Email change refused`,
 * for whoever asked for an Email change from a Worker or Account (ADR
 * 0042): the subject and body `InboxSubscriber` composes, saying why, and
 * the record it was asked from, `payload.data`'s `app` and `path`.
 */
export const emailChangeRefused = "email-change-refused";

/**
 * `email-change-refused`: an in-app step, mapping the payload's `data`
 * scalars through as a record Event's does, and the email step, linking to
 * the record. Critical, so in-app and email both: the asker hears what
 * became of what they asked for, whatever they chose for the App's own
 * Notifications.
 */
const emailChangeRefusedWorkflow = {
  workflowId: emailChangeRefused,
  name: "Email change refused",
  active: true,
  validatePayload: false,
  preferences: alwaysInAppAndEmail,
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
          reason: "{{payload.data.reason}}",
        },
        disableOutputSanitization: true,
      },
    },
    emailStep,
  ],
};

/** `files-critical`: always on both Channels, whatever a User chose. */
const filesCriticalWorkflow = {
  workflowId: filesCritical,
  name: "Files, always sent",
  active: true,
  validatePayload: false,
  preferences: alwaysInAppAndEmail,
  steps: [pageInAppStep, emailStep],
};

/**
 * `access-given`: always on both Channels, as someone new may never have
 * opened the Shell.
 */
const accessGivenWorkflow = {
  workflowId: accessGiven,
  name: "Access given",
  active: true,
  validatePayload: false,
  preferences: alwaysInAppAndEmail,
  steps: [pageInAppStep, emailStep],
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

/**
 * Deletes a workflow, if the environment has it: a 404 is already done.
 */
export async function deleteWorkflow(
  environment: NovuEnvironment,
  workflowId: string,
): Promise<void> {
  try {
    await call(environment, "DELETE", `/v2/workflows/${workflowId}`);
  } catch (error) {
    if (!(error instanceof NovuApiError && error.status === 404)) throw error;
  }
}

/**
 * Sets the environment up: HMAC on, its email going where `email` says (or
 * its email integrations left alone without one), every workflow as it
 * should be, and `record-changed` gone.
 */
export async function setUpNovu({
  email,
  ...environment
}: NovuSetup): Promise<void> {
  await turnHmacOn(environment);
  if (email) await setUpEmail(environment, email);
  await putWorkflow(environment, syncFinishedWorkflow);
  await putWorkflow(environment, workerChangedWorkflow);
  await putWorkflow(environment, accountChangedWorkflow);
  await putWorkflow(environment, timeOffWorkflow);
  await putWorkflow(environment, filesChangedWorkflow);
  await putWorkflow(environment, filesCriticalWorkflow);
  await putWorkflow(environment, entitiesChangedWorkflow);
  await putWorkflow(environment, accessGivenWorkflow);
  await putWorkflow(environment, emailChangedWorkflow);
  await putWorkflow(environment, emailChangeConfirmationWorkflow);
  await putWorkflow(environment, emailChangeStartedWorkflow);
  await putWorkflow(environment, emailChangeRefusedWorkflow);
  await deleteWorkflow(environment, recordChanged);
}
