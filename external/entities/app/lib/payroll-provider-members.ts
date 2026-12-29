import type { FieldErrors } from "@poc/ui/hooks/use-inline-checks";

import type { Member } from "./members";
import { addDays } from "./schedules/days";
import { monthsAfter } from "./uk-days";

export interface PayrollProviderMember extends Member {
  endsOn: string;
}

const membershipMonths = 6;

const endingSoonDays = 14;

export const membershipEndFrom = (today: string) =>
  monthsAfter(today, membershipMonths);

export const endingSoonUntil = (today: string) =>
  addDays(today, endingSoonDays);

export const domainOf = (email: string) =>
  email.slice(email.lastIndexOf("@") + 1).toLowerCase();

export const domainPattern =
  /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/;

export const toDomain = (typed: string) =>
  typed.trim().toLowerCase().replace(/^@/, "");

/**
 * Domains anyone can get an email at. Not every one there is: a listed one
 * is warned about, and any other is the Administrator's to know.
 */
const publicDomains = new Set([
  "aol.com",
  "aol.co.uk",
  "btinternet.com",
  "duck.com",
  "fastmail.com",
  "free.fr",
  "gmail.com",
  "gmx.at",
  "gmx.com",
  "gmx.de",
  "gmx.net",
  "googlemail.com",
  "hey.com",
  "hotmail.co.uk",
  "hotmail.com",
  "hotmail.de",
  "hotmail.es",
  "hotmail.fr",
  "hotmail.it",
  "icloud.com",
  "laposte.net",
  "libero.it",
  "live.co.uk",
  "live.com",
  "live.fr",
  "live.nl",
  "mac.com",
  "mail.com",
  "mail.ru",
  "me.com",
  "msn.com",
  "naver.com",
  "ntlworld.com",
  "orange.fr",
  "outlook.com",
  "outlook.de",
  "outlook.es",
  "outlook.fr",
  "pm.me",
  "proton.me",
  "protonmail.com",
  "qq.com",
  "rocketmail.com",
  "sky.com",
  "t-online.de",
  "talktalk.net",
  "tutanota.com",
  "virginmedia.com",
  "wanadoo.fr",
  "web.de",
  "yahoo.ca",
  "yahoo.co.in",
  "yahoo.co.uk",
  "yahoo.com",
  "yahoo.com.au",
  "yahoo.de",
  "yahoo.es",
  "yahoo.fr",
  "yahoo.ie",
  "yahoo.it",
  "yandex.com",
  "yandex.ru",
  "ymail.com",
  "zoho.com",
  "163.com",
]);

export const isPublicDomain = (domain: string) => publicDomains.has(domain);

export const domainMessages = {
  domain: "Enter an email domain",
  validDomain: "Enter a domain, such as example.com",
} as const;

export const payrollProviderMemberRefusals = {
  noDomains: "Add one of the payroll provider’s email domains first",
  otherDomain: (domains: readonly string[]) =>
    `Enter an email at one of the payroll provider’s domains: ${domains.join(", ")}`,
  ownDomain: "That’s one of our own domains, so it can’t be an external one",
  ownDomainsUnknown:
    "This stage has no email domains of ours set, so none can be added",
  alreadyListed: "It’s already listed",
} as const;

/** The fields the form to list a domain submits. */
export const domainFields = ["domain"] as const;
export type DomainField = (typeof domainFields)[number];

/** What's wrong with the form to list a domain, as the server says it too. */
export function checkDomain(
  values: Record<string, string>,
): FieldErrors<DomainField> {
  const domain = toDomain(values.domain ?? "");
  if (!domain) return { domain: domainMessages.domain };
  if (!domainPattern.test(domain))
    return { domain: domainMessages.validDomain };
  return {};
}
