import { type Asker, fgaReader, fgaReaderLink } from "@poc/fga";
import { routerFga } from "@poc/fga/react-router.server";
import { createContext } from "react-router";
import { Resource } from "sst";

const reader = fgaReaderLink(Resource);

/**
 * Account's FGA (ADR 0036), through its `Fga` link: the root's middleware
 * puts `fga.asker(email)`, for the request's User, on the router context as
 * `@poc/fga/react-router.server`'s `fgaContext`. Without the link, on a
 * stage without FGA, every question throws `FgaUnavailable`.
 */
export const fga = routerFga(reader && fgaReader(reader));

/**
 * An asker for someone other than the request's User, by email, which a
 * write to an Account's members asks about whom it adds (ADR 0123).
 */
export const askerForContext = createContext<(email: string) => Asker>();
