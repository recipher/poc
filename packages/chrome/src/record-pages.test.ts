import { describe, expect, it } from "vitest";

import {
  accountChangesPage,
  accountLegalEntitiesPage,
  accountPage,
  accountsPage,
  bulkGenerationPage,
  fileRequestPage,
  filesToDoPage,
  legalEntityPage,
  newLegalEntityPage,
  newWorkerPage,
  operationsTeamMembersPage,
  pageLink,
  payGroupPage,
  payrollProviderMembersPage,
  payrollProviderOverseasBasisPage,
  payrollProviderPage,
  payRunPage,
  scheduledPayRunPage,
  trackPayGroupPage,
  transferPage,
  workerChangesPage,
  workerPage,
  workersPage,
  yourFilesPage,
} from "./record-pages";

describe("record pages", () => {
  it.each([
    [workerPage("W1"), { app: "worker", to: "/workers/W1" }],
    [
      newWorkerPage({ account: "A1" }),
      { app: "worker", to: "/workers/new?account=A1" },
    ],
    [workerChangesPage("W1"), { app: "worker", to: "/workers/W1/changes" }],
    [accountPage("A1"), { app: "account", to: "/accounts/A1" }],
    [accountChangesPage("A1"), { app: "account", to: "/accounts/A1/changes" }],
    [
      accountLegalEntitiesPage("A1"),
      { app: "account", to: "/accounts/A1/legal-entities" },
    ],
    [legalEntityPage("L1"), { app: "entities", to: "/entities/L1" }],
    [
      legalEntityPage("L1", { belongsTo: "A1" }),
      { app: "entities", to: "/entities/L1?belongs-to=A1" },
    ],
    [
      newLegalEntityPage({ belongsTo: "A1" }),
      { app: "entities", to: "/entities/new?belongs-to=A1" },
    ],
    [payGroupPage("P1"), { app: "entities", to: "/schedules/P1" }],
    [
      bulkGenerationPage("B1"),
      { app: "entities", to: "/schedules/bulk-generations/B1" },
    ],
    [
      operationsTeamMembersPage("T1"),
      { app: "entities", to: "/teams/T1/members" },
    ],
    [payrollProviderPage("P1"), { app: "entities", to: "/providers/P1" }],
    [
      payrollProviderMembersPage("P1"),
      { app: "entities", to: "/providers/P1/members" },
    ],
    [
      payrollProviderOverseasBasisPage("P1"),
      { app: "entities", to: "/providers/P1/overseas-basis" },
    ],
    [payRunPage("R1"), { app: "track", to: "/pay-runs/R1" }],
    [trackPayGroupPage("P1"), { app: "track", to: "/pay-groups/P1" }],
    [scheduledPayRunPage("S1"), { app: "track", to: "/schedules/S1" }],
    [transferPage("F1"), { app: "files", to: "/transfers/F1" }],
    [fileRequestPage("Q1"), { app: "files", to: "/requests/Q1" }],
    [workersPage, { app: "worker", to: "/" }],
    [accountsPage, { app: "account", to: "/" }],
    [filesToDoPage, { app: "files", to: "/" }],
    [yourFilesPage, { app: "files", to: "/your-files" }],
  ])("addresses %o", (page, expected) => {
    expect(page).toEqual(expected);
  });

  it("encodes an id as one path segment", () => {
    expect(workerPage("a/b?c").to).toBe("/workers/a%2Fb%3Fc");
  });

  it("links a page by its Shell path, keeping its search", () => {
    expect(pageLink(workerPage("W1"))).toBe("/worker/workers/W1");
    expect(pageLink(legalEntityPage("L1", { belongsTo: "A1" }))).toBe(
      "/entities/entities/L1?belongs-to=A1",
    );
  });
});
