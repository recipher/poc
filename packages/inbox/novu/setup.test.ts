// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

import { fakeNovu } from "../testing/novu.ts";
import { setUpNovu } from "./setup.ts";

const apiUrl = "http://novu.test";
const secretKey = "sk_test";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("setUpNovu", () => {
  it("turns HMAC on for the environment's in-app integration", async () => {
    const novu = fakeNovu({ apiUrl, secretKey });

    await setUpNovu({ apiUrl, secretKey });

    expect(novu.inAppIntegration().credentials).toEqual({ hmac: true });
    expect(novu.inAppIntegration().active).toBe(true);
  });

  it("creates record-changed, active, with one in-app step of the payload's subject and body", async () => {
    const novu = fakeNovu({ apiUrl, secretKey });

    await setUpNovu({ apiUrl, secretKey });

    const workflow = novu.workflows.find(
      ({ workflowId }) => workflowId === "record-changed",
    );
    expect(workflow).toMatchObject({
      workflowId: "record-changed",
      active: true,
    });
    expect(workflow?.steps).toEqual([
      expect.objectContaining({
        type: "in_app",
        controlValues: expect.objectContaining({
          subject: "{{payload.subject}}",
          body: "{{payload.body}}",
        }),
      }),
    ]);
  });

  it("creates holidays-sync-finished, active, with one in-app step of the payload's subject and body, mapping its app, path, year and outcome for the browser", async () => {
    const novu = fakeNovu({ apiUrl, secretKey });

    await setUpNovu({ apiUrl, secretKey });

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
    ]);
  });

  // One workflow per App, so a Notification preference can be set per App
  // (ADR 0032).
  it.each(["worker-changed", "account-changed"])(
    "creates %s, active, with record-changed's in-app step, mapping its app, path, kind and recordId for the browser",
    async (workflowId) => {
      const novu = fakeNovu({ apiUrl, secretKey });

      await setUpNovu({ apiUrl, secretKey });

      const workflow = novu.workflows.find(
        (each) => each.workflowId === workflowId,
      );
      expect(workflow).toMatchObject({ workflowId, active: true });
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
              kind: "{{payload.data.kind}}",
              recordId: "{{payload.data.recordId}}",
            },
            disableOutputSanitization: true,
          },
        },
      ]);
    },
  );

  it.each(["worker-changed", "account-changed"])(
    "makes in-app on, and email off, %s's default preference",
    async (workflowId) => {
      const novu = fakeNovu({ apiUrl, secretKey });

      await setUpNovu({ apiUrl, secretKey });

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

  // Novu hands the browser the in-app step's `data`, not the trigger's
  // payload, and only scalars: InboxSubscriber's `payload.data` scalars are
  // mapped through.
  it("maps the trigger's data scalars into the step's data, for the browser", async () => {
    const novu = fakeNovu({ apiUrl, secretKey });

    await setUpNovu({ apiUrl, secretKey });

    const [step] = novu.workflows[0].steps as {
      controlValues: { data: unknown };
    }[];
    expect(step.controlValues.data).toEqual({
      app: "{{payload.data.app}}",
      path: "{{payload.data.path}}",
      kind: "{{payload.data.kind}}",
      recordId: "{{payload.data.recordId}}",
    });
  });

  it("updates every workflow on a second run rather than duplicating them", async () => {
    const novu = fakeNovu({ apiUrl, secretKey });
    await setUpNovu({ apiUrl, secretKey });
    const first = structuredClone(novu.workflows);

    await setUpNovu({ apiUrl, secretKey });

    expect(novu.workflows).toEqual(first);
    expect(novu.workflows.map(({ workflowId }) => workflowId).sort()).toEqual([
      "account-changed",
      "holidays-sync-finished",
      "record-changed",
      "worker-changed",
    ]);
    const secondRun = novu.requests
      .filter((request) => request.includes("/v2/workflows"))
      .slice(8);
    expect(secondRun.sort()).toEqual([
      "PUT /v2/workflows/account-changed",
      "PUT /v2/workflows/holidays-sync-finished",
      "PUT /v2/workflows/record-changed",
      "PUT /v2/workflows/worker-changed",
    ]);
  });

  it.each(["record-changed", "worker-changed", "account-changed"])(
    "puts back a %s someone changed, and HMAC someone turned off",
    async (workflowId) => {
      const novu = fakeNovu({ apiUrl, secretKey });
      await setUpNovu({ apiUrl, secretKey });
      const expected = structuredClone(novu.workflows);
      const index = novu.workflows.findIndex(
        (each) => each.workflowId === workflowId,
      );
      novu.workflows[index] = { workflowId, active: false };
      novu.inAppIntegration().credentials = { hmac: false };

      await setUpNovu({ apiUrl, secretKey });

      expect(novu.workflows).toEqual(expected);
      expect(novu.inAppIntegration().credentials).toEqual({ hmac: true });
    },
  );

  it.each([
    [401, "PUT", "/v1/integrations/integration-in-app"],
    [429, "GET", "/v1/integrations"],
    [400, "PUT", "/v2/workflows/record-changed"],
    [500, "POST", "/v2/workflows"],
    [400, "PUT", "/v2/workflows/holidays-sync-finished"],
    [400, "PUT", "/v2/workflows/worker-changed"],
    [400, "PUT", "/v2/workflows/account-changed"],
  ])(
    "throws, saying so, when Novu answers %s to %s %s",
    async (status, method, path) => {
      const novu = fakeNovu({ apiUrl, secretKey });
      novu.refuseNext(status, method, path);

      await expect(setUpNovu({ apiUrl, secretKey })).rejects.toThrow(
        `Novu answered ${method} ${path} with ${status}`,
      );
    },
  );

  it("throws when the environment's secret key is wrong", async () => {
    fakeNovu({ apiUrl, secretKey });

    await expect(setUpNovu({ apiUrl, secretKey: "sk_wrong" })).rejects.toThrow(
      "with 401",
    );
  });
});
