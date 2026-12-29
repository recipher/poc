import { findLegalEntities } from "./find-legal-entities.ts";
import { findPaidWorkers } from "./find-paid-workers.ts";
import { findPayDates } from "./find-pay-dates.ts";
import { getLegalEntity } from "./get-legal-entity.ts";

export const entitiesTools = [
  findLegalEntities,
  getLegalEntity,
  findPaidWorkers,
  findPayDates,
];
