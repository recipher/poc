import { BackLink } from "@poc/ui/patterns/back-link";
import { Link, useLocation } from "react-router";

import { listBehind } from "../lib/everything";

export const BackTo = ({ place, to }: { place: string; to: string }) => (
  <BackLink place={place} renderLink={(props) => <Link to={to} {...props} />} />
);

/** To the list a record was opened from, as it was. */
export const BackToList = () => (
  <BackTo {...listBehind(useLocation().search)} />
);
