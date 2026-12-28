// Shows Files, in the local OpenFGA's `dev` store, to the Counterparties'
// people it doesn't show it to by itself: every Worker and Account Owner, and
// the seeded Payroll manager (ADR 0111). `npm run dev:isolated` runs it, since
// neither the platform nor Account writes these on any stage. Whose files each
// may exchange, their own Apps' tuples say already. Running it again changes
// nothing.
//
//   tsx scripts/let-outsiders-in.ts
import { type FgaWriterLink, userObject } from "@poc/fga";
import { fgaWriter } from "@poc/fga/server";
import { Resource } from "sst";

const link = Resource.FilesFga;
if (link.credentials) {
  throw new Error("Only the local OpenFGA is written to by hand");
}

await fgaWriter(() => link as unknown as FgaWriterLink).write({
  writes: [
    { user: "app:worker", relation: "viewer_app", object: "app:files" },
    {
      user: userObject("paulagrant@recipher.co.uk"),
      relation: "payroll_manager",
      object: "app:files",
    },
  ],
  deletes: [],
});
console.log("FGA dev: Files shown to Workers, Account Owners and paulagrant");
