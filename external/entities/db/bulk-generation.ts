// `EntitiesBulkGeneration`'s Lambda handler, as `entities_app`
// (`infra/bulk-generation.ts`): runs the Bulk generation the site launched,
// then publishes that it ended.
import {
  runBulkGeneration,
  type LaunchedBulkGeneration,
} from "../app/data/bulk-generation-run.server.ts";
import { entitiesDb } from "../app/lib/db.server.ts";
import { publisher } from "../app/lib/publisher.server.ts";

export const handler = (launched: LaunchedBulkGeneration) =>
  runBulkGeneration(entitiesDb(), launched, { publisher });
