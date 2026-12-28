// The pages of other Apps' records that Files names, which an Administrator
// may open from here.
import {
  accountPage,
  type AppPage,
  legalEntityPage,
  operationsTeamMembersPage,
  payrollProviderPage,
  workerPage,
} from "@poc/chrome/record-pages";

import type { CounterpartyRef } from "./transfers";

/** The page of the record a Counterparty is. */
export const counterpartyPage = ({ type, id }: CounterpartyRef): AppPage =>
  ({
    worker: workerPage,
    account: accountPage,
    payroll_provider: payrollProviderPage,
  })[type](id);

export { legalEntityPage, operationsTeamMembersPage };
