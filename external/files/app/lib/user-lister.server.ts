import {
  fgaReader,
  fgaReaderLink,
  fgaUserLister,
  unavailableUserLister,
  type UserLister,
} from "@poc/fga";
import { Resource } from "sst";

/**
 * Who holds a relation, asked of FGA as Files' own read-only client, for
 * what acts on no request's behalf.
 */
export function filesUserLister(): UserLister {
  const link = fgaReaderLink(Resource, "FilesFga");
  return link
    ? fgaUserLister({ client: fgaReader(link) })
    : unavailableUserLister();
}
