import { testDb } from "@poc/db/testing";
import { administratorGrants } from "@poc/fga/testing";
import { waitFor } from "@testing-library/react";
import { expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import {
  asked,
  counterparty,
  filesDataOf,
  legalEntityId,
  ownGrants,
  person,
} from "../test/data";
import { renderAt } from "../test/render";
import { testStorage } from "../test/storage";

const db = await testDb<DB>();
const storage = await testStorage();
const staff = { db, storage };
const administrator = { ...staff, grants: administratorGrants() };
const oliver = {
  ...staff,
  user: person("Sam"),
  grants: ownGrants("Oliver Bennett"),
};

// Sent before the page's scripts load, a form with no method puts what was
// typed in the address, and the Shell hears it (ADR 0117). See also
// e2e/tests/before-scripts.spec.ts.
it.each([
  ["asking for files", "/requests/new", staff],
  ["sending files", "/transfers/new", staff],
  ["sending us files", "/your-files/send", oliver],
  ["searching everything", "/everything", staff],
  ["looking up someone’s Downloads", "/downloads", administrator],
])("%s posts, with or without scripts", async (_, url, options) => {
  renderAt(url, options);
  await waitFor(() => expect(document.forms).not.toHaveLength(0));
  for (const form of document.forms) expect(form.method).toBe("post");
});

it("editing a File request posts, with or without scripts", async () => {
  const id = await asked(filesDataOf(db, storage), {
    legalEntityId: legalEntityId("Acme Construction Ltd"),
    counterparty: counterparty("Oliver Bennett"),
    title: "November hours",
    kinds: ["payroll_input"],
    dueOn: null,
  });
  renderAt(`/requests/${id}/edit`, staff);
  await waitFor(() => expect(document.forms).toHaveLength(1));
  expect(document.forms[0]!.method).toBe("post");
});
