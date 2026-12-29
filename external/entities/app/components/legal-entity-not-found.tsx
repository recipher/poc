import { legalEntitiesPath, useListSearch } from "../lib/search";
import { BackToList, NotFoundBesideList } from "./beside-list";

/** Back to the Legal Entities list, keeping its search. */
export function BackToLegalEntities() {
  const search = useListSearch();
  return (
    <BackToList
      to={{ pathname: legalEntitiesPath, search }}
      label="All legal entities"
    />
  );
}

/** A route's error boundary for an unknown Legal Entity. */
export function LegalEntityNotFound({ error }: { error: unknown }) {
  return (
    <NotFoundBesideList
      error={error}
      back={<BackToLegalEntities />}
      heading="Legal entity not found"
      hint="Pick a legal entity from the list."
    />
  );
}
