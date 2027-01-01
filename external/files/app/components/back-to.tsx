import { BackLink } from "@poc/ui/patterns/back-link";
import { Link } from "react-router";

import { useListBehind } from "../lib/staff-pages";

export const BackTo = ({ place, to }: { place: string; to: string }) => (
  <BackLink place={place} renderLink={(props) => <Link to={to} {...props} />} />
);

/** To the list a record was opened from, as it was. */
export const BackToList = () => <BackTo {...useListBehind()} />;
