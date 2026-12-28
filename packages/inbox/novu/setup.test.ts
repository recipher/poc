// @vitest-environment node
import { notificationWorkflows } from "@poc/chrome/apps";
import { describe, expect, it } from "vitest";

import { fakeNovu } from "../testing/novu.ts";
import {
  accountChanged,
  type EmailIntegration,
  entitiesChanged,
  filesChanged,
  holidaysSyncFinished,
  setUpNovu,
  timeOff,
  workerChanged,
} from "./setup.ts";

const apiUrl = "http://novu.test";
const secretKey = "sk_test";

/** The local Novu's email: SMTP to Mailpit. */
const mailpit: EmailIntegration = {
  provider: "smtp",
  host: "mailpit",
  port: 1025,
  from: "notifications@poc.localhost",
  senderName: "Pock",
};

/** A stage's email: SES in eu-west-2. */
const ses: EmailIntegration = {
  provider: "ses",
  region: "eu-west-2",
  accessKeyId: "AKIAEXAMPLE",
  secretAccessKey: "ses-secret",
  from: "notifications@poc.qa.testglobal.net",
  senderName: "Pock",
};

/** Sets the fake environment up, its email by Mailpit unless given. */
function setUp(email: EmailIntegration = mailpit, key = secretKey) {
  return setUpNovu({ apiUrl, secretKey: key, email });
}

/** A record Event's in-app step, as `worker-changed` and `account-changed` have it. */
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
 * The email step every App's workflow has (ADR 0032): the in-app step's
 * subject and body, and a link to the record's Shell URL. The body is HTML,
 * so the payload's plain text is escaped into it.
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

describe("setUpNovu", () => {
  it("turns HMAC on for the environment's in-app integration", async () => {
    const novu = fakeNovu({ apiUrl, secretKey });

    await setUp();

    expect(novu.inAppIntegration().credentials).toEqual({ hmac: true });
    expect(novu.inAppIntegration().active).toBe(true);
  });

  // The contract step of splitting record-changed into a workflow per App
  // (ADR 0032): nothing triggers it any more, so it goes.
  it("deletes record-changed, the workflow both Apps' Events went to before the split", async () => {
    const novu = fakeNovu({ apiUrl, secretKey });
    novu.workflows.push({
      workflowId: "record-changed",
      name: "Record changed",
      active: true,
      steps: [recordInAppStep],
    });

    await setUp();

    expect(novu.workflows.map(({ workflowId }) => workflowId)).not.toContain(
      "record-changed",
    );
    expect(novu.requests).toContain("DELETE /v2/workflows/record-changed");
  });

  it("makes no record-changed where there's none", async () => {
    const novu = fakeNovu({ apiUrl, secretKey });

    await setUp();

    expect(novu.workflows.map(({ workflowId }) => workflowId)).not.toContain(
      "record-changed",
    );
  });

  it("creates holidays-sync-finished, active, with an in-app step of the payload's subject and body, mapping its app, path, year and outcome for the browser, and an email step", async () => {
    const novu = fakeNovu({ apiUrl, secretKey });

    await setUp();

    const workflow = novu.workflows.find(
      ({ workflowId }) => workflowId === "holidays-sync-finished",
    );
    expect(workflow).toMatchObject({ active: true });
    expect(workflow?.steps).toEqual([
      expect.objectContaining({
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
      }),
      emailStep,
    ]);
  });

  // One workflow per App, so a Notification preference can be set per App
  // (ADR 0032).
  it.each(["worker-changed", "account-changed"])(
    "creates %s, active, with a record Event's in-app step, mapping its app, path, kind and recordId for the browser, and an email step",
    async (workflowId) => {
      const novu = fakeNovu({ apiUrl, secretKey });

      await setUp();

      const workflow = novu.workflows.find(
        (each) => each.workflowId === workflowId,
      );
      expect(workflow).toMatchObject({ workflowId, active: true });
      expect(workflow?.steps).toEqual([recordInAppStep, emailStep]);
    },
  );

  it("creates time-off, active, with an in-app step of the payload's subject and body, mapping its app, path and timeOffId for the browser, and an email step", async () => {
    const novu = fakeNovu({ apiUrl, secretKey });

    await setUp();

    const workflow = novu.workflows.find(
      ({ workflowId }) => workflowId === "time-off",
    );
    expect(workflow).toMatchObject({ active: true });
    expect(workflow?.steps).toEqual([
      expect.objectContaining({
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
      }),
      emailStep,
    ]);
  });

  it.each([
    "worker-changed",
    "account-changed",
    "holidays-sync-finished",
    "time-off",
    "entities-changed",
  ])(
    "makes in-app on, and email off, %s's default preference",
    async (workflowId) => {
      const novu = fakeNovu({ apiUrl, secretKey });

      await setUp();

      const workflow = novu.workflows.find(
        (each) => each.workflowId === workflowId,
      );
      expect(workflow?.preferences).toEqual({
        user: {
          all: { enabled: true, readOnly: false },
          channels: { in_app: { enabled: true }, email: { enabled: false } },
        },
      });
    },
  );

  // Files' two workflows (ADR 0116): both Channels on until a User chooses,
  // and, for a possible breach, whatever they choose.
  it.each([
    ["files-changed", false],
    ["files-critical", true],
  ])(
    "creates %s, active, on both Channels by default, readOnly %s, handing the browser only where it opens",
    async (workflowId, readOnly) => {
      const novu = fakeNovu({ apiUrl, secretKey });

      await setUp();

      const workflow = novu.workflows.find(
        (each) => each.workflowId === workflowId,
      );
      expect(workflow).toMatchObject({ active: true });
      expect(workflow?.preferences).toEqual({
        user: {
          all: { enabled: true, readOnly },
          channels: { in_app: { enabled: true }, email: { enabled: true } },
        },
      });
      expect(workflow?.steps).toEqual([
        expect.objectContaining({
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
        }),
        emailStep,
      ]);
    },
  );

  // Entities' two workflows (ADR 0116): its own preference, with Email off
  // until chosen, and "You now have access", which nobody can turn off.
  it.each([
    ["entities-changed", false, false],
    ["access-given", true, true],
  ])(
    "creates %s, active, readOnly %s, with Email on %s, handing the browser only where it opens",
    async (workflowId, readOnly, email) => {
      const novu = fakeNovu({ apiUrl, secretKey });

      await setUp();

      const workflow = novu.workflows.find(
        (each) => each.workflowId === workflowId,
      );
      expect(workflow).toMatchObject({
        active: true,
        preferences: {
          user: {
            all: { enabled: true, readOnly },
            channels: { in_app: { enabled: true }, email: { enabled: email } },
          },
        },
        steps: [
          {
            type: "in_app",
            controlValues: {
              data: {
                app: "{{payload.data.app}}",
                path: "{{payload.data.path}}",
              },
            },
          },
          emailStep,
        ],
      });
    },
  );

  it("names nothing of a Misdelivery in files-critical, which a receiving side's browser is given", async () => {
    const novu = fakeNovu({ apiUrl, secretKey });

    await setUp();

    const workflow = novu.workflows.find(
      (each) => each.workflowId === "files-critical",
    );
    expect(JSON.stringify(workflow)).not.toMatch(/misdeliver|mistake|breach/i);
  });

  // An Email change's security email to the old address (ADR 0031): no
  // Notification preference may turn it off, so Novu never offers it as one.
  it("creates email-changed, active, email only and critical, saying what changed, when, and what to do if it wasn't them", async () => {
    const novu = fakeNovu({ apiUrl, secretKey });

    await setUp();

    const workflow = novu.workflows.find(
      (each) => each.workflowId === "email-changed",
    );
    expect(workflow).toMatchObject({ active: true });
    expect(workflow?.preferences).toEqual({
      user: {
        all: { enabled: true, readOnly: true },
        channels: { email: { enabled: true } },
      },
    });
    expect(workflow?.steps).toEqual([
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
    ]);
  });

  // Settings' Email change (ADR 0031): emailed to the new address, whatever
  // the User's Notification preferences.
  it("creates email-change-confirmation, active, email only, with the confirmation link and its expiry", async () => {
    const novu = fakeNovu({ apiUrl, secretKey });

    await setUp();

    const workflow = novu.workflows.find(
      (each) => each.workflowId === "email-change-confirmation",
    );
    expect(workflow).toMatchObject({ active: true });
    expect(workflow?.steps).toEqual([
      {
        stepId: "email",
        name: "Email",
        type: "email",
        controlValues: {
          subject: "Confirm your new email for Pock",
          editorType: "html",
          body: expect.stringContaining(
            '<a href="{{payload.link | escape}}">Confirm your new email</a>',
          ),
        },
      },
    ]);
    const { body } = (
      workflow?.steps as { controlValues: { body: string } }[]
    )[0].controlValues;
    expect(body).toContain("{{payload.expiresAt | escape}}");
  });

  // Asked for from a Worker or Account (ADR 0042), the link names who asked.
  it("has email-change-confirmation name who asked, when someone else did", async () => {
    const novu = fakeNovu({ apiUrl, secretKey });

    await setUp();

    const workflow = novu.workflows.find(
      (each) => each.workflowId === "email-change-confirmation",
    );
    const { body } = (
      workflow?.steps as { controlValues: { body: string } }[]
    )[0].controlValues;
    expect(body).toContain(
      "{% if payload.askedBy %}<p>{{payload.askedBy | escape}} asked to change your Pock email to this address.</p>{% else %}",
    );
  });

  // The old address is told who asked, when the change is started for them.
  it("creates email-change-started, active, email only and critical, saying who asked, for which email, until when", async () => {
    const novu = fakeNovu({ apiUrl, secretKey });

    await setUp();

    const workflow = novu.workflows.find(
      (each) => each.workflowId === "email-change-started",
    );
    expect(workflow).toMatchObject({ active: true });
    expect(workflow?.preferences).toEqual({
      user: {
        all: { enabled: true, readOnly: true },
        channels: { email: { enabled: true } },
      },
    });
    expect(workflow?.steps).toEqual([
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
    ]);
  });

  // Whoever asked is told why Settings couldn't start it (ADR 0042).
  it("creates email-change-refused, active and critical, in-app showing the subject and body and opening the record, and by email", async () => {
    const novu = fakeNovu({ apiUrl, secretKey });

    await setUp();

    const workflow = novu.workflows.find(
      (each) => each.workflowId === "email-change-refused",
    );
    expect(workflow).toMatchObject({ active: true });
    expect(workflow?.preferences).toEqual({
      user: {
        all: { enabled: true, readOnly: true },
        channels: { in_app: { enabled: true }, email: { enabled: true } },
      },
    });
    expect(workflow?.steps).toEqual([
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
      {
        stepId: "email",
        name: "Email",
        type: "email",
        controlValues: {
          subject: "{{payload.subject}}",
          editorType: "html",
          body: '<p>{{payload.body | escape}}</p><p><a href="{{payload.url | escape}}">Open in Pock</a></p>',
        },
      },
    ]);
  });

  it("makes email-change-confirmation critical: email on, and no preference can turn it off", async () => {
    const novu = fakeNovu({ apiUrl, secretKey });

    await setUp();

    const workflow = novu.workflows.find(
      (each) => each.workflowId === "email-change-confirmation",
    );
    expect(workflow?.preferences).toEqual({
      user: {
        all: { enabled: true, readOnly: true },
        channels: { email: { enabled: true } },
      },
    });
  });

  // Novu hands the browser the in-app step's `data`, not the trigger's
  // payload, and only scalars: InboxSubscriber's `payload.data` scalars are
  // mapped through.
  it("maps the trigger's data scalars into the step's data, for the browser", async () => {
    const novu = fakeNovu({ apiUrl, secretKey });

    await setUp();

    const workflow = novu.workflows.find(
      (each) => each.workflowId === "worker-changed",
    );
    const [step] = workflow?.steps as { controlValues: { data: unknown } }[];
    expect(step.controlValues.data).toEqual({
      app: "{{payload.data.app}}",
      path: "{{payload.data.path}}",
      kind: "{{payload.data.kind}}",
      recordId: "{{payload.data.recordId}}",
    });
  });

  // Locally and in e2e, Novu's email goes to Mailpit, over SMTP (Novu's
  // `nodemailer` provider).
  it("makes an active, primary SMTP email integration from the email given", async () => {
    const novu = fakeNovu({ apiUrl, secretKey });

    await setUp(mailpit);

    expect(novu.emailIntegrations()).toEqual([
      expect.objectContaining({ providerId: "novu-email", primary: false }),
      {
        _id: expect.any(String),
        providerId: "nodemailer",
        channel: "email",
        identifier: "poc-email-smtp",
        name: "Pock email (SMTP)",
        active: true,
        primary: true,
        credentials: {
          host: "mailpit",
          port: "1025",
          secure: false,
          from: "notifications@poc.localhost",
          senderName: "Pock",
        },
      },
    ]);
  });

  // On a stage, Novu's email goes through Amazon SES in eu-west-2.
  it("makes an active, primary SES email integration from the email given", async () => {
    const novu = fakeNovu({ apiUrl, secretKey });

    await setUp(ses);

    expect(novu.emailIntegrations()).toEqual([
      expect.objectContaining({ providerId: "novu-email", primary: false }),
      {
        _id: expect.any(String),
        providerId: "ses",
        channel: "email",
        identifier: "poc-email-ses",
        name: "Pock email (SES)",
        active: true,
        primary: true,
        credentials: {
          apiKey: "AKIAEXAMPLE",
          secretKey: "ses-secret",
          region: "eu-west-2",
          from: "notifications@poc.qa.testglobal.net",
          senderName: "Pock",
        },
      },
    ]);
  });

  // On `qa`, Novu's email goes through Novu Cloud's demo email integration
  // (ADR 0046), which reaches only the Novu account's own address.
  it("makes Novu Cloud's demo email integration active and primary, making none of its own", async () => {
    const novu = fakeNovu({ apiUrl, secretKey });
    await setUp(ses);
    novu.emailIntegrations()[0].active = false;

    await setUp({ provider: "novu-demo" });

    expect(novu.emailIntegrations()).toEqual([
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
      expect.objectContaining({ providerId: "ses", primary: false }),
    ]);
  });

  it("fails, saying why, when the environment has no demo email integration", async () => {
    const novu = fakeNovu({ apiUrl, secretKey });
    novu.integrations = novu.integrations.filter(
      ({ providerId }) => providerId !== "novu-email",
    );

    await expect(setUp({ provider: "novu-demo" })).rejects.toThrow(
      "The Novu environment has no demo email integration (novu-email).",
    );
  });

  // A stage that doesn't send email yet (infra/novu.ts' `emailStages`).
  it("leaves the email integrations alone without an email, still setting up every workflow", async () => {
    const novu = fakeNovu({ apiUrl, secretKey });
    const before = structuredClone(novu.emailIntegrations());

    await setUpNovu({ apiUrl, secretKey });

    expect(novu.emailIntegrations()).toEqual(before);
    // Only HMAC, on the in-app integration.
    expect(
      novu.requests.filter((request) => request.includes("/v1/integrations")),
    ).toEqual(["GET /v1/integrations", expect.stringMatching(/^PUT /)]);
    expect(novu.workflows.map(({ workflowId }) => workflowId).sort()).toEqual([
      "access-given",
      "account-changed",
      "email-change-confirmation",
      "email-change-refused",
      "email-change-started",
      "email-changed",
      "entities-changed",
      "files-changed",
      "files-critical",
      "holidays-sync-finished",
      "time-off",
      "worker-changed",
    ]);
  });

  it("puts back an email integration someone changed or turned off, rather than making another", async () => {
    const novu = fakeNovu({ apiUrl, secretKey });
    await setUp(ses);
    const expected = structuredClone(novu.emailIntegrations());
    const ours = novu.emailIntegrations()[1];
    ours.active = false;
    ours.primary = false;
    ours.credentials = { apiKey: "old" };
    novu.emailIntegrations()[0].primary = true;

    await setUp(ses);

    expect(novu.emailIntegrations()).toEqual(expected);
  });

  it("updates every workflow on a second run rather than duplicating them", async () => {
    const novu = fakeNovu({ apiUrl, secretKey });
    await setUp();
    const first = structuredClone(novu.workflows);

    await setUp();

    expect(novu.workflows).toEqual(first);
    expect(novu.workflows.map(({ workflowId }) => workflowId).sort()).toEqual([
      "access-given",
      "account-changed",
      "email-change-confirmation",
      "email-change-refused",
      "email-change-started",
      "email-changed",
      "entities-changed",
      "files-changed",
      "files-critical",
      "holidays-sync-finished",
      "time-off",
      "worker-changed",
    ]);
    // The first run makes each of the twelve (PUT, a 404, then POST), and
    // finds no record-changed to delete.
    const secondRun = novu.requests
      .filter((request) => request.includes("/v2/workflows"))
      .slice(25);
    expect(secondRun.sort()).toEqual([
      "DELETE /v2/workflows/record-changed",
      "PUT /v2/workflows/access-given",
      "PUT /v2/workflows/account-changed",
      "PUT /v2/workflows/email-change-confirmation",
      "PUT /v2/workflows/email-change-refused",
      "PUT /v2/workflows/email-change-started",
      "PUT /v2/workflows/email-changed",
      "PUT /v2/workflows/entities-changed",
      "PUT /v2/workflows/files-changed",
      "PUT /v2/workflows/files-critical",
      "PUT /v2/workflows/holidays-sync-finished",
      "PUT /v2/workflows/time-off",
      "PUT /v2/workflows/worker-changed",
    ]);
  });

  it.each(["worker-changed", "account-changed"])(
    "puts back a %s someone changed, and HMAC someone turned off",
    async (workflowId) => {
      const novu = fakeNovu({ apiUrl, secretKey });
      await setUp();
      const expected = structuredClone(novu.workflows);
      const index = novu.workflows.findIndex(
        (each) => each.workflowId === workflowId,
      );
      novu.workflows[index] = { workflowId, active: false };
      novu.inAppIntegration().credentials = { hmac: false };

      await setUp();

      expect(novu.workflows).toEqual(expected);
      expect(novu.inAppIntegration().credentials).toEqual({ hmac: true });
    },
  );

  it.each([
    [401, "PUT", "/v1/integrations/integration-in-app"],
    [429, "GET", "/v1/integrations"],
    [400, "POST", "/v1/integrations"],
    [500, "DELETE", "/v2/workflows/record-changed"],
    [500, "POST", "/v2/workflows"],
    [400, "PUT", "/v2/workflows/holidays-sync-finished"],
    [400, "PUT", "/v2/workflows/worker-changed"],
    [400, "PUT", "/v2/workflows/account-changed"],
    [400, "PUT", "/v2/workflows/email-change-confirmation"],
    [400, "PUT", "/v2/workflows/email-changed"],
    [400, "PUT", "/v2/workflows/email-change-started"],
    [400, "PUT", "/v2/workflows/email-change-refused"],
  ])(
    "throws, saying so, when Novu answers %s to %s %s",
    async (status, method, path) => {
      const novu = fakeNovu({ apiUrl, secretKey });
      novu.refuseNext(status, method, path);

      await expect(setUp()).rejects.toThrow(
        `Novu answered ${method} ${path} with ${status}`,
      );
    },
  );

  it("throws when the environment's secret key is wrong", async () => {
    fakeNovu({ apiUrl, secretKey });

    await expect(setUp(mailpit, "sk_wrong")).rejects.toThrow("with 401");
  });
});

// Settings' Notifications tab reads and saves each App's preferences on
// `@poc/chrome`'s `notificationWorkflows`, which these can't be built from:
// infra runs `setUpNovu` on the deploying machine, free of `@poc/chrome`.
describe("the workflows, one per App", () => {
  it("are the ones @poc/chrome's notificationWorkflows names", () => {
    expect(notificationWorkflows).toEqual({
      worker: workerChanged,
      account: accountChanged,
      holidays: holidaysSyncFinished,
      time: timeOff,
      files: filesChanged,
      entities: entitiesChanged,
    });
  });
});
