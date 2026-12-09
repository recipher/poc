import { platform } from "@poc/fga";
import { fakeAsker } from "@poc/fga/testing";

/**
 * An asker for an Administrator, as route tests set it on the context's
 * `fgaContext`: the list is unfiltered.
 */
export const administrator = () => fakeAsker({ [platform]: ["administrator"] });
