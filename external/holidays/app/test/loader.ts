import { RouterContextProvider } from "react-router";

import {
  type HolidaysData,
  holidaysDataContext,
} from "../data/holidays.server";

/**
 * Runs a route's `loader` for `url` as a client-side navigation does: React
 * Router fetches `<path>.data`, and hands the loader that raw request, with
 * `url` normalized to the page's. Resolves to what it returns, or what it
 * throws (a redirect, say).
 */
export async function loadAsNavigation(
  // The loaders' own types differ by route; each test casts its own.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  loader: (args: any) => unknown,
  url: string,
  params: Record<string, string>,
  data: HolidaysData,
): Promise<unknown> {
  const page = new URL(url, "https://holidays.test");
  const request = new URL(page);
  request.pathname = `${page.pathname}.data`;
  const context = new RouterContextProvider();
  context.set(holidaysDataContext, data);
  try {
    return await loader({
      request: new Request(request),
      url: page,
      params,
      context,
    });
  } catch (thrown) {
    return thrown;
  }
}
