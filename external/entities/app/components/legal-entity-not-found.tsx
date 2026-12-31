import { legalEntitiesPath, useListSearch } from "../lib/search";
import { BackToList, NotFoundBesideList } from "./beside-list";

export function BackToLegalEntities() {
  const search = useListSearch();
  return (
    <BackToList
      to={{ pathname: legalEntitiesPath, search }}
      label="All Legal Entities"
    />
  );
}

export function LegalEntityNotFound({ error }: { error: unknown }) {
  return (
    <NotFoundBesideList
      error={error}
      back={<BackToLegalEntities />}
      heading="Legal Entity not found"
      hint="Pick a Legal Entity from the list."
    />
  );
}
