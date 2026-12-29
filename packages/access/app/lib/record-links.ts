import type { AppPage } from "@poc/chrome/record-pages";

export const count = (n: number, noun: string) =>
  `${n} ${noun}${n === 1 ? "" : "s"}`;

export const numbered = (noun: string, pages: AppPage[]) =>
  pages.map((page, index) => ({ ...page, label: `${noun} ${index + 1}` }));
