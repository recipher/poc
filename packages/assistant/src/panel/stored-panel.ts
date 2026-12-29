export type Shown = "open" | "minimised" | "closed";

export interface StoredPanel {
  shown: Shown;
  conversationId?: string;
  draft: string;
}

const prefix = "poc:assistant:";

const keyOf = (userSub: string) => `${prefix}${userSub}`;

const shownValues: readonly Shown[] = ["open", "minimised", "closed"];

/** Returns undefined if storage is blocked (e.g. inside a Bridge frame) or invalid. */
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

export function storePanel(userSub: string, panel: StoredPanel): void {
  try {
    sessionStorage.setItem(keyOf(userSub), JSON.stringify(panel));
  } catch {
    // Storage is blocked or full: the next page load starts closed.
  }
}

export function forgetAssistant(): void {
  try {
    for (const key of Object.keys(sessionStorage)) {
      if (key.startsWith(prefix)) sessionStorage.removeItem(key);
    }
  } catch {
    // Storage is blocked: there's nothing in it to forget.
  }
}
