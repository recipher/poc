import { data, type RouterContextProvider } from "react-router";

import { entitiesDataContext } from "../data/legal-entities.server";

/**
 * The Operations team with `id`, Archived or not, for a page about it: Not
 * found, a 404, for an unknown or malformed id.
 */
export async function operationsTeamOf(
  context: Readonly<RouterContextProvider>,
  id: string,
) {
  const operationsTeam = await context
    .get(entitiesDataContext)
    .findOperationsTeam(id);
  if (!operationsTeam) throw data(null, { status: 404 });
  return operationsTeam;
}

/**
 * `operationsTeamOf`, and how many Legal Entities the team operates, which
 * its Archive needs to be none and its Edit warns of.
 */
export async function operationsTeamInUseOf(
  context: Readonly<RouterContextProvider>,
  id: string,
) {
  const [operationsTeam, usedBy] = await Promise.all([
    operationsTeamOf(context, id),
    context.get(entitiesDataContext).listOperationsTeamUsedBy(id),
  ]);
  return { operationsTeam, legalEntities: usedBy.length };
}
