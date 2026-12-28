// Announcing an External App's Event on the stub's Bus, for an App that
// doesn't run in this suite.
import { randomBytes } from "node:crypto";

import type { APIRequestContext } from "@playwright/test";

import { stubUrl } from "../stub/config.ts";
import { expect } from "./test";

/** A ULID no other test's Event has. */
export function ulid() {
  const crockford = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
  const random = [...randomBytes(22)].map((byte) => crockford[byte % 32]);
  return `01KH${random.join("")}`;
}

/** Puts one Event on the stub's Bus, as `source` announces it. */
export async function announceEvent(
  request: APIRequestContext,
  source: string,
  detailType: string,
  detail: Record<string, unknown>,
) {
  const response = await request.post(stubUrl, {
    headers: {
      "X-Amz-Target": "AWSEvents.PutEvents",
      "Content-Type": "application/x-amz-json-1.1",
    },
    data: JSON.stringify({
      Entries: [
        {
          EventBusName: "poc-e2e-Bus",
          Source: source,
          DetailType: detailType,
          Detail: JSON.stringify(detail),
        },
      ],
    }),
  });
  expect(response.ok()).toBe(true);
}
