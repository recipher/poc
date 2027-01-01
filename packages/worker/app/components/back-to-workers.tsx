import { BackLink } from "@poc/ui/patterns/back-link";
import { Link } from "react-router";

import { workerNoun } from "../lib/noun";
import { useListSearch } from "../lib/search";

/** For a full page: beside the list, `ListAndDetail` has its own way back. */
export function BackToWorkers() {
  const search = useListSearch();
  return (
    <BackLink
      place={workerNoun.many}
      renderLink={(props) => <Link to={{ pathname: "/", search }} {...props} />}
    />
  );
}
