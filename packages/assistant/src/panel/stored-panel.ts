/** The panel open, minimised to its pill, or closed. */
export type Shown = "open" | "minimised" | "closed";

/**
 * What a full page load gives back to the panel, per tab and per User: how
 * it was shown, the Conversation on screen, and the unsent draft.
 */
export interface StoredPanel {
  shown: Shown;
  conversationId?: string;
  draft: string;
}

/** Every Assistant entry's key starts with this. */
const prefix = "poc:assistant:";

const keyOf = (userId: string) => `${prefix}${userId}`;

const shownValues: readonly Shown[] = ["open", "minimised", "closed"];

/**
 * The panel as User `userId` (the Impersonated User's, during an
 * Impersonation) left it in this tab, if they did. Storage that's blocked
 * (as it may be in a Bridge's frame) or holds something else reads as none.
 */
export function readStoredPanel(userId: string): StoredPanel | undefined {
  try {
    const raw = sessionStorage.getItem(keyOf(userId));
    if (!raw) return undefined;
    const { shown, conversationId, draft } = JSON.parse(raw) as Partial<
      Record<keyof StoredPanel, unknown>
    >;
    if (!shownValues.includes(shown as Shown)) return undefined;
    return {
      shown: shown as Shown,
      ...(typeof conversationId === "string" && { conversationId }),
      draft: typeof draft === "string" ? draft : "",
    };
  } catch {
    return undefined;
  }
}

/** Keeps the panel as User `userId` has it, for the next page load. */
export function storePanel(userId: string, panel: StoredPanel): void {
  try {
    sessionStorage.setItem(keyOf(userId), JSON.stringify(panel));
  } catch {
    // Storage is blocked or full: the next page load starts closed.
  }
}

/**
 * Drops Conversation `conversationId` from User `userId`'s stored panel, so
 * the next page load opens on the empty state instead: for a Conversation
 * deleted while the panel isn't showing it. (The panel stores the
 * Conversation it shows, so clearing the panel is enough for that one.)
 */
export function forgetConversation(
  userId: string,
  conversationId: string,
): void {
  const stored = readStoredPanel(userId);
  if (stored?.conversationId !== conversationId) return;
  storePanel(userId, { shown: stored.shown, draft: stored.draft });
}

/** Forgets every User's stored panel in this tab: at sign-out. */
export function forgetAssistant(): void {
  try {
    for (const key of Object.keys(sessionStorage)) {
      if (key.startsWith(prefix)) sessionStorage.removeItem(key);
    }
  } catch {
    // Storage is blocked: there's nothing in it to forget.
  }
}
