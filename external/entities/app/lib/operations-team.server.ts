import { data, type RouterContextProvider } from "react-router";

import { entitiesDataContext } from "../data/legal-entities.server";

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
