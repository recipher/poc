/**
 * What chrome needs of a browser that jsdom lacks, for an App's tests: a
 * test setup file imports it. jsdom has no `matchMedia`, which the sidebar
 * uses to detect mobile, so rendering chrome (the Isolation chrome in an
 * error boundary, say) would throw. Here it matches nothing. A test that
 * runs in node gets nothing.
 */
if (typeof window !== "undefined") {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }),
  });
}
