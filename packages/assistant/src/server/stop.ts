import { getUser } from "@poc/auth/react-router.server";
import type { RouterContextProvider } from "react-router";

import { fromOrigin } from "@poc/auth/origin";
import type { ConversationStore } from "./store.ts";

export interface StopOptions {
  store: ConversationStore;
  /** The server's clock. */
  now?: () => Date;
  /** The Shell's public URL, its `SHELL_URL`: the only origin served. */
  shellUrl?: string;
}

type ActionArgs = {
  request: Request;
  context: Readonly<RouterContextProvider>;
};

/**
 * `POST /assistant/replies/stop`'s action: sets the stop flag on the
 * Session's User's in-flight marker. The reply route, wherever it runs,
 * checks the flag about once a second, ends the model call and saves what
 * arrived as `stopped`. With no reply in flight it does nothing: 204
 * either way, since the reply may have just ended.
 */
export function stopAction({
  store,
  now = () => new Date(),
  shellUrl = process.env.SHELL_URL,
}: StopOptions) {
  return async ({ request, context }: ActionArgs): Promise<Response> => {
    if (!fromOrigin(request, shellUrl)) {
      return new Response(null, { status: 403 });
    }
    await store.stopReply(getUser(context).id, now());
    return new Response(null, { status: 204 });
  };
}
