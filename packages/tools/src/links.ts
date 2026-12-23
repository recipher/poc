/** A key a Tool's result holds a link under: `link`, `listLink`, `list_link`. */
const linkKey = /^link$|Link$|_link$/;

/**
 * Whether a Tool's result holds a link under `key`. A link is the App's own
 * field, so text a User typed into a record is never one, whatever it reads
 * like.
 */
export const isLinkKey = (key: string): boolean => linkKey.test(key);

/** Whether `address` is a path on the Shell, and not a protocol-relative URL. */
export const isShellPath = (address: string): boolean =>
  address.startsWith("/") &&
  !address.startsWith("//") &&
  !address.includes("\\");
