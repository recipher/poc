import { type Asker, type AskOptions, platform } from "@poc/fga";

/**
 * Whether `asker`'s User is an Administrator, as FGA says: `mutation`, for
 * whatever writes, so that someone who just stopped being one can't.
 */
export const isAdministrator = (
  asker: Asker,
  options?: AskOptions,
): Promise<boolean> => asker.check(platform, "administrator", options);
