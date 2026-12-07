import { vi } from "vitest";

/**
 * Next's `next/navigation` and `next/link`, for rendering the Inbox's pages
 * without Next, as Access's tests have them: the address is
 * {@link navigateTo}'s, and the router's `push` and `replace` only record
 * what they were asked. Each test file mocks them with this:
 *
 *   vi.mock("next/navigation", () => import("../testing/next"));
 *   vi.mock("next/link", () => import("../testing/next"));
 */

const address = { pathname: "/", search: "" };

export const router = { push: vi.fn(), replace: vi.fn() };

/** Puts the page at `url`, such as `/?page=2`. */
export function navigateTo(url: string) {
  const { pathname, search } = new URL(url, "https://inbox.test");
  address.pathname = pathname;
  address.search = search;
  router.push.mockReset();
  router.replace.mockReset();
}

export function usePathname() {
  return address.pathname;
}

export function useSearchParams() {
  return new URLSearchParams(address.search);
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
