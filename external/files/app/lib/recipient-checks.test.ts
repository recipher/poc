import { expect, it } from "vitest";

import { recipientOf } from "./recipient-address";
import { recipientErrors } from "./recipient-checks";
import { recipientSchema } from "./sending";

const who = "Choose who to ask";
const legalEntityId = "01K0000000000000000000000A";
const operationsTeamId = "01K0000000000000000000000B";
const counterparty = {
  type: "worker",
  id: "01K0000000000000000000000C",
} as const;

it.each([
  ["nothing", undefined, {}, { "legal-entity": "Choose a Legal Entity" }],
  [
    "a Legal Entity",
    legalEntityId,
    { "legal-entity": legalEntityId },
    { counterparty: who },
  ],
  [
    "no Legal Entity",
    null,
    {},
    { "operations-team": "Choose an Operations team", counterparty: who },
  ],
  [
    "a team for no Legal Entity",
    null,
    { "operations-team": operationsTeamId },
    { counterparty: who },
  ],
  [
    "someone with no Legal Entity, and no team",
    null,
    { counterparty: counterparty.id },
    { "operations-team": "Choose an Operations team" },
  ],
  [
    "someone at a Legal Entity",
    legalEntityId,
    { "legal-entity": legalEntityId, counterparty: counterparty.id },
    {},
  ],
  [
    "someone with no Legal Entity",
    null,
    { "operations-team": operationsTeamId, counterparty: counterparty.id },
    {},
  ],
])(
  "says what's missing until the server would take them: %s",
  (_, chosen, values: Record<string, string>, errors) => {
    expect(recipientErrors(values, chosen, who)).toEqual(errors);

    const posted = recipientOf({
      legalEntityId: chosen,
      counterparty: values.counterparty ? counterparty : undefined,
      operationsTeamId: values["operations-team"],
    });
    expect(recipientSchema.safeParse(posted).success).toBe(
      Object.keys(errors).length === 0,
    );
  },
);
