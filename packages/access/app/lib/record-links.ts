import type { AppPage } from "@poc/chrome/record-pages";

/** "1 Worker", "2 Accounts": how many of `noun` there are. */
export const count = (n: number, noun: string) =>
  `${n} ${noun}${n === 1 ? "" : "s"}`;

/** `pages` as links called "Worker 1", "Worker 2", after `noun`. */
export const numbered = (noun: string, pages: AppPage[]) =>
  pages.map((page, index) => ({ ...page, label: `${noun} ${index + 1}` }));
