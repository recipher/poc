import {
  operationsTeamsPath,
  useOperationsTeamSearch,
} from "../lib/operations-team-search";
import { BackToList, NotFoundBesideList } from "./beside-list";

export function BackToOperationsTeams() {
  const search = useOperationsTeamSearch();
  return (
    <BackToList
      to={{ pathname: operationsTeamsPath, search }}
      label="All Operations teams"
    />
  );
}

export function OperationsTeamNotFound({ error }: { error: unknown }) {
  return (
    <NotFoundBesideList
      error={error}
      back={<BackToOperationsTeams />}
      heading="Operations team not found"
      hint="Pick an Operations team from the list."
    />
  );
}
