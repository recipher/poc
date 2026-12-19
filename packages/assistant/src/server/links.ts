import { appLabel } from "@poc/chrome/apps";
import { shellPath } from "@poc/frame/shell";
import type { RouterContextProvider } from "react-router";

import type { Where } from "../index.ts";
import type {
  ConversationStore,
  Message,
  StoredProposal,
  StoredToolCall,
} from "./store.ts";

/**
 * The Apps in the request's User's navigation now, by slug: those every
 * User sees and the gated ones FGA says this one may view.
 */
export type Navigation = (
  context: Readonly<RouterContextProvider>,
) => Promise<readonly string[]>;

/**
 * What `navigation` gives for the request, or no Apps where it can't be
 * read, which is logged: the reply or Conversation still goes ahead, with
 * no links.
 */
export function navigationOf(
  navigation: Navigation,
  context: Readonly<RouterContextProvider>,
): Promise<readonly string[]> {
  return navigation(context).catch((error: unknown): readonly string[] => {
    console.error("The Assistant couldn't read the navigation:", error);
    return [];
  });
}

/**
 * A Location's address: its Shell URL's path, with its search, such as
 * `/worker/jobs/42?tab=notes`. It's how the model is told where the User
 * is, and so how it may link there.
 */
export function addressOf({
  app,
  location,
}: Pick<Where, "app" | "location">): string {
  const path = /^[^?#]*/.exec(location)![0];
  return shellPath(app, {
    path,
    search: location.slice(path.length),
    hash: "",
  });
}

/**
 * The addresses a Conversation's replies may show as links, each a Shell
 * path, compared exactly: the root of each App in the User's navigation
 * now (`apps`, by slug), each Location the User sent a message from, and
 * each link a Tool returned: to a lookup, or as what a confirmed Proposal
 * did. Nothing else is ever clickable, so text inside
 * a record can't send the User anywhere nobody offered them, and no other
 * site or `mailto` address is ever among them.
 *
 * A Location or a Tool's link into an App that isn't in the navigation now
 * is left out too, so a link to an App the User has since lost shows as
 * text.
 */
export function allowedLinks({
  apps,
  messages,
  toolCalls,
  proposals,
}: {
  apps: readonly string[];
  messages: readonly Message[];
  toolCalls: readonly StoredToolCall[];
  proposals: readonly StoredProposal[];
}): string[] {
  const offered = [
    ...messages.flatMap((message) =>
      message.role === "user" ? [addressOf(message)] : [],
    ),
    ...toolCalls.flatMap(({ answer }) =>
      "result" in answer
        ? linksIn(answer.result).map(({ address }) => address)
        : [],
    ),
    ...proposals.flatMap(({ outcome }) =>
      outcome?.state === "done"
        ? linksIn(outcome.result).map(({ address }) => address)
        : [],
    ),
  ].filter((address) => isShellPath(address) && apps.includes(appOf(address)));
  return [...new Set([...apps.map((app) => `/${app}`), ...offered])];
}

/**
 * {@link allowedLinks} for the Conversation `conversationId` as it's
 * stored now, its tool calls and Proposals read afresh.
 */
export async function storedLinks(
  store: ConversationStore,
  conversationId: string,
  apps: readonly string[],
  messages: readonly Message[],
): Promise<string[]> {
  return allowedLinks({
    apps,
    messages,
    ...(await returnedIn(store, conversationId)),
  });
}

/**
 * Sends a reply's panel the links the Conversation's replies may show
 * ({@link storedLinks}), each time it's called, unless they're the ones it
 * last sent: the panel starts with none.
 */
export function linksSender({
  store,
  conversationId,
  apps,
  messages,
  send,
}: {
  store: ConversationStore;
  conversationId: string;
  /** The Apps in the User's navigation, as the reply began. */
  apps: Promise<readonly string[]>;
  messages: readonly Message[];
  send: (links: string[]) => void;
}): () => Promise<void> {
  /** The links last sent, as JSON. */
  let lastSent = "[]";
  return async () => {
    const links = await storedLinks(
      store,
      conversationId,
      await apps,
      messages,
    );
    if (JSON.stringify(links) === lastSent) return;
    lastSent = JSON.stringify(links);
    send(links);
  };
}

/**
 * Where the Tools' links of the Conversation `conversationId` are kept,
 * read afresh: its tool calls, and its Proposals for what a confirmed one
 * did.
 */
async function returnedIn(store: ConversationStore, conversationId: string) {
  const [toolCalls, proposals] = await Promise.all([
    store.toolCalls(conversationId),
    store.proposals(conversationId),
  ]);
  return { toolCalls, proposals };
}

/**
 * {@link pageName} for the Conversation `conversationId` as it's stored
 * now, its tool calls and Proposals read afresh.
 */
export async function storedPageName(
  store: ConversationStore,
  conversationId: string,
  apps: readonly string[],
  address: string,
): Promise<string | undefined> {
  return pageName(
    { apps, ...(await returnedIn(store, conversationId)) },
    address,
  );
}

/**
 * What the page at `address` is called, if `open_page` may open it: the
 * `name` beside the link a Tool returned it as, as last returned, or else
 * its App's. Nothing for an address that isn't a link a Tool returned in
 * the Conversation (`toolCalls`, or what a confirmed one of `proposals`
 * did) or the root of an App in the User's navigation (`apps`): unlike a
 * link in a reply, a Location the User wrote from isn't enough.
 *
 * Only a lookup's result is read for the `name`: a link that only a
 * confirmed Proposal returned is called by its App.
 */
function pageName(
  {
    apps,
    toolCalls,
    proposals,
  }: {
    apps: readonly string[];
    toolCalls: readonly StoredToolCall[];
    proposals: readonly StoredProposal[];
  },
  address: string,
): string | undefined {
  const allowed = allowedLinks({ apps, messages: [], toolCalls, proposals });
  if (!allowed.includes(address)) {
    return undefined;
  }
  for (const { answer } of [...toolCalls].reverse()) {
    if (!("result" in answer)) continue;
    const named = linksIn(answer.result).find(
      (link) => link.address === address && link.name,
    );
    if (named?.name) return named.name;
  }
  return appLabel(appOf(address));
}

/** A path on the Shell, and not another site's protocol-relative URL. */
const isShellPath = (address: string) =>
  address.startsWith("/") &&
  !address.startsWith("//") &&
  !address.includes("\\");

/** The slug of the App a Shell path is in. */
const appOf = (address: string) => /^\/([^/?#]*)/.exec(address)![1];

/** A key a Tool's result holds a link under: `link`, `listLink`, `list_link`. */
const linkKey = /^link$|Link$|_link$/;

/** A link in a Tool's result, with the `name` of the record it sits in. */
interface ResultLink {
  address: string;
  name?: string;
}

/**
 * The links in a Tool's result: every string under a key named `link`, or
 * ending in `Link` or `_link`, at any depth, in the order written. A link
 * is the App's own field, so text a User typed into a record is never one,
 * whatever it reads like.
 */
function linksIn(result: unknown): ResultLink[] {
  if (Array.isArray(result)) return result.flatMap(linksIn);
  if (typeof result !== "object" || result === null) return [];
  const { name } = result as { name?: unknown };
  return Object.entries(result).flatMap(([key, value]) =>
    linkKey.test(key) && typeof value === "string"
      ? [{ address: value, ...(typeof name === "string" && { name }) }]
      : linksIn(value),
  );
}
