import { expect, test } from "@playwright/test";
import { undocumented } from "./doc-comments.ts";

test("a component with no doc comment is named, however it’s exported", () => {
  expect(
    undocumented("pager.tsx", "export function Pager() { return null; }"),
  ).toEqual(["Pager"]);
  expect(
    undocumented("pager.tsx", "const Pager = () => null;\nexport { Pager };"),
  ).toEqual(["Pager"]);
  expect(undocumented("use-thing.ts", "export function useThing() {}")).toEqual(
    ["useThing"],
  );
});

test("a doc comment covers the component below it", () => {
  const source = `
    /** Turns a list's pages. */
    function Pager() { return null; }
    export { Pager };
  `;
  expect(undocumented("pager.tsx", source)).toEqual([]);
});

test("an empty comment, a plain comment or one on the props doesn’t count", () => {
  for (const comment of [
    "/** */",
    "// Turns a list's pages.",
    "/** What Pager takes. */ interface Props { page: number }",
  ])
    expect(
      undocumented(
        "pager.tsx",
        `${comment}\nexport function Pager() { return null; }`,
      ),
      comment,
    ).toEqual(["Pager"]);
});

test("a component’s parts are covered by its comment, and others aren’t", () => {
  const source = `
    /** The message box on a page. */
    export function Alert() { return null; }
    export function AlertTitle() { return null; }
    export function Notice() { return null; }
  `;
  expect(undocumented("alert.tsx", source)).toEqual(["Notice"]);
});

test("types, constants and helpers need none", () => {
  const source = `
    export interface PagerLinkProps { href: string }
    export const PAGE_SIZE = Number("20");
    export const pageOf = () => 1;
    export type { Other } from "./other";
  `;
  expect(undocumented("pager.tsx", source)).toEqual([]);
});
