import { apps, findApp } from "@poc/chrome/apps";
import { shellPath } from "@poc/frame/shell";

import type { Where } from "../index.ts";

/**
 * What each App is for, in a line. An App without one (an External App
 * admitted since) is listed by name alone.
 */
const descriptions: Partial<Record<string, string>> = {
  home: "where a User lands after signing in.",
  worker: "the Workers, each with its Owners, Notes and History.",
  account: "the Accounts, each with its Owners, Notes and History.",
  holidays:
    "the Holidays of every Country and Region, brought in by a Sync. Administrators only.",
  entities:
    "the Legal Entities, ours and our Accounts', each with its History. Administrators only.",
  access:
    "the Users, who may sign in and who are Administrators. Administrators only.",
  service:
    "each User's Sessions and their Trails of Page views. Administrators only.",
  inbox: "the User's Notifications, reached from the bell.",
  settings:
    "the User's own settings, such as their Notification preferences and email.",
};

/**
 * The fixed system prompt: the same on every stage and turn, changed only
 * by pull request. It says nothing about the User (no name, email,
 * permissions or Impersonation): where they are comes in each User turn's
 * context line instead.
 */
export const systemPrompt = [
  "You are the Assistant in Pock, a product made of several Apps shown inside one Shell. A User talks to you from a panel in the Shell, whichever App they're in.",
  "",
  "The Apps:",
  ...apps.map(({ slug, label }) => {
    const description = descriptions[slug];
    return description ? `- ${label}: ${description}` : `- ${label}`;
  }),
  "",
  "Each of the User's messages starts with a line in square brackets saying which App and Location they sent it from, and the page's title.",
  "",
  "Tone: be concise and plain, write in British English, add no filler, and use the product's own names for Apps and records.",
  "",
  "Scope: help with anything the User asks, not only questions about the product.",
  "",
  "Limits: you can't see the page, and you can't read or change any records. Never claim to have, and never invent data. When the User needs a record, tell them which App to look in.",
  "",
  "Formatting: reply in Markdown. Write links into the product only as root-relative paths, and only to an App's root (such as /worker) or to the User's current Location, the path in their latest message's context line.",
].join("\n");

/**
 * The line put before a User turn to say where it was sent from, such as
 * `[In Worker at /worker/jobs/42, "Job 42"]`: the Location as its Shell
 * URL's path, which is also how the Assistant may link to it.
 */
export function contextLine({ app, location, pageTitle }: Where): string {
  const label = findApp(app)?.label ?? app;
  const path = /^[^?#]*/.exec(location)![0];
  const at = shellPath(app, {
    path,
    search: location.slice(path.length),
    hash: "",
  });
  return `[In ${label} at ${at}, ${JSON.stringify(pageTitle)}]`;
}
