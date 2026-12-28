// What Files' two Tools share: the filters both take, and how a result says
// a name, a File kind and a link.
import { shellPath } from "@poc/frame/shell";
import { pageNumber, searchText } from "@poc/tools";
import { z } from "zod";

import { fileKinds, ukDateOf } from "../lib/file-kinds.ts";
import { slug } from "../lib/slug.ts";

/** Each result's `today`, by which what has ended or is overdue is worked out. */
export const today = z
  .string()
  .describe("Today's date in the UK, by which every date here goes.");

export const todayInTheUk = () => ukDateOf(new Date());

/** A File kind, as Files' Tools take and return it. */
export const fileKind = z.enum(fileKinds);

/** An ISO date to filter by, which the Tool describes. */
export const date = z.iso.date().optional();

/** The filters both Tools take. */
export const sharedInput = {
  counterparty: searchText.describe(
    "Words in the name of the Counterparty: the Payroll provider, Account or Worker on the other side from our Operations team. Never an Operations team's name.",
  ),
  legalEntity: searchText.describe(
    "Words in the legal name of the Legal Entity it's about.",
  ),
  page: pageNumber.describe("The page of matches, from 1."),
};

/** What neither Tool gives, for its description. */
export const neverGiven =
  "No title, message or file name is ever given, nor which person sent, asked for or downloaded anything: say that the page at its `link` is where to look.";

/** `href`, an address in Files, as the Shell's path to it. */
export function linkTo(href: string): string {
  const { pathname, search } = new URL(href, "http://files.invalid");
  return shellPath(slug, { path: pathname, search, hash: "" });
}

/**
 * The most a name takes in a result, in bytes as JSON. A legal name may be
 * 200 characters of several bytes each, so a page of them could otherwise
 * pass the Shell's limit on a result, which the model can't narrow its way
 * out of.
 */
const nameBytes = 120;

const encoder = new TextEncoder();
/** What `text` takes inside a JSON string, in bytes. */
const jsonBytes = (text: string) =>
  encoder.encode(JSON.stringify(text)).length - 2;

/**
 * `name` as a result carries it: whole where it fits in `nameBytes`, and
 * otherwise as many of its first characters as fit, then "…".
 */
export function shortName<Name extends string | null>(
  name: Name,
): Name | string {
  if (name === null || jsonBytes(name) <= nameBytes) return name;
  const room = nameBytes - jsonBytes("…");
  let kept = "";
  let used = 0;
  for (const character of name as string) {
    used += jsonBytes(character);
    if (used > room) break;
    kept += character;
  }
  return `${kept}…`;
}
