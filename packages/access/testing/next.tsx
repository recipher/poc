import { vi } from "vitest";

/**
 * Next's `next/navigation` and `next/link`, for rendering Access's pages
 * without Next: the address is {@link navigateTo}'s, and the router's
 * `push` and `replace` only record what they were asked. Each test file
 * mocks them with this:
 *
 *   vi.mock("next/navigation", () => import("../testing/next"));
 *   vi.mock("next/link", () => import("../testing/next"));
 */

const address = {
  pathname: "/",
  search: "",
  params: {} as Record<string, string>,
};

export const router = { push: vi.fn(), replace: vi.fn() };

/**
 * Puts the page at `url`, such as `/users/auth0%7Calice?q=al`, or a tab of
 * theirs, such as `/users/auth0%7Calice/sign-ins`. Like Next's, `useParams`
 * gives the User's id as the address has it, encoded, and none at
 * `/users/new`, the Invite page's fixed segment.
 */
export function navigateTo(url: string) {
  const { pathname, search } = new URL(url, "https://access.test");
  const id = /^\/users\/([^/]+)(?:\/[^/]+)?$/.exec(pathname)?.[1];
  address.pathname = pathname;
  address.search = search;
  address.params = id === undefined || id === "new" ? {} : { id };
  router.push.mockReset();
  router.replace.mockReset();
}

export function usePathname() {
  return address.pathname;
}

export function useSearchParams() {
  return new URLSearchParams(address.search);
}

export function useParams() {
  return address.params;
}

export function useRouter() {
  return router;
}

/** `next/link`'s Link, as the anchor it renders. */
export default function Link({
  href,
  ...props
}: React.ComponentProps<"a"> & { href: string; scroll?: boolean }) {
  const anchor = { ...props };
  delete anchor.scroll;
  return <a href={href} {...anchor} />;
}
