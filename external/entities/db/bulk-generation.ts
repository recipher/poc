// `EntitiesBulkGeneration`'s Lambda handler, as `entities_app`
// (`infra/bulk-generation.ts`): runs the Bulk generation the site launched.
import { runBulkGeneration } from "../app/data/bulk-generation-run.server.ts";
import type { LaunchedBulkGeneration } from "../app/data/bulk-generation-run.server.ts";
import { entitiesDb } from "../app/lib/db.server.ts";

export const handler = (launched: LaunchedBulkGeneration) =>
  runBulkGeneration(entitiesDb(), launched);
