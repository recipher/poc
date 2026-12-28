// The pages of other Apps' records that Files names, which an Administrator
// may open from here.
import {
  accountPage,
  type AppPage,
  legalEntityPage,
  operationsTeamMembersPage,
  workerPage,
} from "@poc/chrome/record-pages";

import type { CounterpartyRef } from "./transfers";

/** A Payroll provider's page, in Entities, until `@poc/chrome` lists it. */
const payrollProviderPage = (id: string): AppPage => ({
  app: "entities",
  to: `/providers/${id}`,
});

/** The page of the record a Counterparty is. */
export const counterpartyPage = ({ type, id }: CounterpartyRef): AppPage =>
  ({
    worker: workerPage,
    account: accountPage,
    payroll_provider: payrollProviderPage,
  })[type](id);

export { legalEntityPage, operationsTeamMembersPage };
