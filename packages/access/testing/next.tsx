import { vi } from "vitest";

const address = {
  pathname: "/",
  search: "",
  params: {} as Record<string, string>,
};

export const router = { push: vi.fn(), replace: vi.fn() };

/** Matches Next's `useParams`, which returns encoded segments (e.g. `auth0%7Calice`) and none for static `/users/new`. */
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

export default function Link({
  href,
  ...props
}: React.ComponentProps<"a"> & { href: string; scroll?: boolean }) {
  const anchor = { ...props };
  delete anchor.scroll;
  return <a href={href} {...anchor} />;
}
