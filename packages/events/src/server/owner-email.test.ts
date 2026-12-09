import { describe, expect, it } from "vitest";

import { emailChangeRequestedDetail } from "../index.ts";
import { ownerEmailSave } from "./owner-email.ts";

const by = { id: "auth0|alice", name: "Alice Martin", email: "alice@x.test" };
const record = { kind: "account", id: "01KH00000000000000000000A1" } as const;

describe("a record's Owner email, as saved", () => {
  it("saves a New Owner's email, asking nothing", () => {
    expect(
      ownerEmailSave({
        record,
        current: "old@x.test",
        submitted: "new@x.test",
        samePerson: false,
        by,
      }),
    ).toEqual({ email: "new@x.test", requests: [] });
  });

  it("keeps the email for the Same person, asking Settings from the record's App to change it", () => {
    const { email, requests } = ownerEmailSave({
      record: { kind: "worker", id: "01KH00000000000000000000W1" },
      current: "old@x.test",
      submitted: "new@x.test",
      samePerson: true,
      by,
    });

    expect(email).toBe("old@x.test");
    expect(requests).toMatchObject([
      {
        source: "poc.worker",
        detailType: "Email change requested",
        detail: {
          record: { kind: "worker", id: "01KH00000000000000000000W1" },
          oldEmail: "old@x.test",
          newEmail: "new@x.test",
          by,
        },
      },
    ]);
    expect(
      emailChangeRequestedDetail.safeParse(requests[0].detail).success,
    ).toBe(true);
  });

  it("asks nothing for the Same person's email unchanged but for case and spaces", () => {
    expect(
      ownerEmailSave({
        record,
        current: "old@x.test",
        submitted: " OLD@x.test ",
        samePerson: true,
        by,
      }),
    ).toEqual({ email: "old@x.test", requests: [] });
  });
});
