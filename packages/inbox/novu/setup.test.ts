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

    expect(novu.workflows.map(({ workflowId }) => workflowId)).toEqual([
      "record-changed",
      "holidays-sync-finished",
    ]);
    const workflow = novu.workflows[1];
    expect(workflow).toMatchObject({ active: true });
    expect(workflow.steps).toEqual([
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

  it("updates both workflows on a second run rather than duplicating them", async () => {
    const novu = fakeNovu({ apiUrl, secretKey });
    await setUpNovu({ apiUrl, secretKey });
    const first = structuredClone(novu.workflows);

    await setUpNovu({ apiUrl, secretKey });

    expect(novu.workflows).toEqual(first);
    expect(
      novu.requests.filter((request) => request.includes("/v2/workflows")),
    ).toEqual([
      "PUT /v2/workflows/record-changed",
      "POST /v2/workflows",
      "PUT /v2/workflows/holidays-sync-finished",
      "POST /v2/workflows",
      "PUT /v2/workflows/record-changed",
      "PUT /v2/workflows/holidays-sync-finished",
    ]);
  });

  it("puts back a record-changed someone changed, and HMAC someone turned off", async () => {
    const novu = fakeNovu({ apiUrl, secretKey });
    await setUpNovu({ apiUrl, secretKey });
    const expected = structuredClone(novu.workflows);
    novu.workflows[0] = { workflowId: "record-changed", active: false };
    novu.inAppIntegration().credentials = { hmac: false };

    await setUpNovu({ apiUrl, secretKey });

    expect(novu.workflows).toEqual(expected);
    expect(novu.inAppIntegration().credentials).toEqual({ hmac: true });
  });

  it.each([
    [401, "PUT", "/v1/integrations/integration-in-app"],
    [429, "GET", "/v1/integrations"],
    [400, "PUT", "/v2/workflows/record-changed"],
    [500, "POST", "/v2/workflows"],
    [400, "PUT", "/v2/workflows/holidays-sync-finished"],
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
