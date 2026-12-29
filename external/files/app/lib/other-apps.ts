import {
  accountPage,
  type AppPage,
  legalEntityPage,
  operationsTeamMembersPage,
  payrollProviderPage,
  workerPage,
} from "@poc/chrome/record-pages";

import type { CounterpartyRef } from "./transfers";

export const counterpartyPage = ({ type, id }: CounterpartyRef): AppPage =>
  ({
    worker: workerPage,
    account: accountPage,
    payroll_provider: payrollProviderPage,
  })[type](id);

export { legalEntityPage, operationsTeamMembersPage };
