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

const keyOf = (userSub: string) => `${prefix}${userSub}`;

const shownValues: readonly Shown[] = ["open", "minimised", "closed"];

/**
 * The panel as User `userSub` (the Impersonated User's, during an
 * Impersonation) left it in this tab, if they did. Storage that's blocked
 * (as it may be in a Bridge's frame) or holds something else reads as none.
 */
export function readStoredPanel(userSub: string): StoredPanel | undefined {
  try {
    const raw = sessionStorage.getItem(keyOf(userSub));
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

/** Keeps the panel as User `userSub` has it, for the next page load. */
export function storePanel(userSub: string, panel: StoredPanel): void {
  try {
    sessionStorage.setItem(keyOf(userSub), JSON.stringify(panel));
  } catch {
    // Storage is blocked or full: the next page load starts closed.
  }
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
