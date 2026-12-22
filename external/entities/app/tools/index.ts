import { findLegalEntities } from "./find-legal-entities.ts";
import { findPaidWorkers } from "./find-paid-workers.ts";
import { findPayDates } from "./find-pay-dates.ts";
import { getLegalEntity } from "./get-legal-entity.ts";

/** The Tools Entities offers the Assistant and External agents, one file each beside this one. */
export const entitiesTools = [
  findLegalEntities,
  getLegalEntity,
  findPaidWorkers,
  findPayDates,
];
