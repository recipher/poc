import { RecordNotFound } from "@poc/ui/patterns/empty-state";
import type { ComponentProps } from "react";
import { isRouteErrorResponse } from "react-router";

import {
  bulkGenerationNoun,
  legalEntityNoun,
  milestoneSetNoun,
  operationsTeamNoun,
  payGroupNoun,
  payrollProviderNoun,
} from "../lib/nouns";
import {
  BulkGenerationIcon,
  LegalEntityIcon,
  MilestoneSetIcon,
  OperationsTeamIcon,
  PayGroupIcon,
  PayrollProviderIcon,
} from "./record-icons";

interface Thrown {
  error: unknown;
}

/** Passes on any error but a 404, to the root's error boundary. */
function NotFound({
  error,
  ...record
}: Thrown & ComponentProps<typeof RecordNotFound>) {
  if (!isRouteErrorResponse(error) || error.status !== 404) throw error;
  return <RecordNotFound {...record} />;
}

export const LegalEntityNotFound = ({ error }: Thrown) => (
  <NotFound error={error} icon={LegalEntityIcon} noun={legalEntityNoun} />
);

export const PayrollProviderNotFound = ({ error }: Thrown) => (
  <NotFound
    error={error}
    icon={PayrollProviderIcon}
    noun={payrollProviderNoun}
  />
);

export const OperationsTeamNotFound = ({ error }: Thrown) => (
  <NotFound error={error} icon={OperationsTeamIcon} noun={operationsTeamNoun} />
);

export const MilestoneSetNotFound = ({ error }: Thrown) => (
  <NotFound error={error} icon={MilestoneSetIcon} noun={milestoneSetNoun} />
);

export const PayGroupNotFound = ({ error }: Thrown) => (
  <NotFound error={error} icon={PayGroupIcon} noun={payGroupNoun} />
);

export const BulkGenerationNotFound = ({ error }: Thrown) => (
  <NotFound error={error} icon={BulkGenerationIcon} noun={bulkGenerationNoun} />
);
