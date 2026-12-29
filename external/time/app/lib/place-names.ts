/**
 * How a Country's or a Region's name reads in a sentence. Pure and
 * client-safe.
 */
import { countries, countryName } from "@poc/ui/lib/countries";
import { regionsOf } from "@poc/ui/lib/regions";

/** What the names said with “the” are, or end with. */
const saidWithThe =
  /^(United (Arab Emirates|Kingdom|States)|(Caribbean )?Netherlands|Bahamas|Comoros|Gambia|Maldives|Philippines|Seychelles|Isle of Man)$| (Islands|Republic|Territory|Territories|District)$/;

/** Every Country's and Region's name said with “the”, so that an Account's never is. */
const placesWithThe = new Set(
  countries
    .flatMap((country) => [
      countryName(country),
      ...regionsOf(country).map(({ name }) => name),
    ])
    .filter((name) => saidWithThe.test(name)),
);

/** A Policy's name inside a sentence: “the United States”, “California”. */
export const inText = (name: string) =>
  placesWithThe.has(name) ? `the ${name}` : name;

/** Whose something is, inside a sentence: “the United States’”, “California’s”. */
export const possessive = (name: string) =>
  `${inText(name)}${name.endsWith("s") ? "’" : "’s"}`;

/** `text`, from `inText` or `possessive`, where a sentence starts with it. */
export const atStart = (text: string) =>
  `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
