import {
  type SessionEndedEvent,
  shellDetailTypes,
  shellSource,
} from "../index.ts";
import type { Publisher } from "./publisher.ts";

/**
 * What a package hands `@poc/auth` as `onSessionEnded`, to put a `Session
 * ended` on the Bus for the `sid` once a Session is recorded as ended (ADR
 * 0037): the Shell's at sign-out, Settings' when an Email change ends the
 * Session. Best-effort, with no outbox or retry: a Bus that fails or
 * refuses is only logged, and it never rejects, since a lost `Session ended`
 * only shows the Session as expired rather than signed out.
 */
export function announceSessionEnded(
  publisher: Publisher<SessionEndedEvent>,
  { now = () => new Date() }: { now?: () => Date } = {},
): (sid: string) => Promise<void> {
  return async (sid) => {
    const event: SessionEndedEvent = {
      source: shellSource,
      detailType: shellDetailTypes.sessionEnded,
      detail: { id: crypto.randomUUID(), sid, at: now().toISOString() },
    };
    try {
      await publisher.publish([event]);
    } catch (error) {
      console.error("Session ended wasn't put on the Bus:", error);
    }
  };
}
