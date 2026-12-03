import { type RefObject, useEffect, useEffectEvent } from "react";

import {
  isLocationMessage,
  type LocationMessage,
  reportRequest,
} from "./message";

/**
 * For the shell: calls `onLocation` for each location message from the app in
 * `frame`. Messages from any other window or origin are ignored. Once
 * listening, asks the app to report, in case it did so before anyone listened;
 * an app still loading gets nothing, and reports itself when it's ready.
 */
export function useFrameLocation(
  frame: RefObject<HTMLIFrameElement | null>,
  origin: string,
  onLocation: (message: LocationMessage) => void,
) {
  const handle = useEffectEvent(onLocation);

  useEffect(() => {
    function listener(event: MessageEvent) {
      if (event.origin !== origin) return;
      if (!frame.current || event.source !== frame.current.contentWindow) {
        return;
      }
      if (isLocationMessage(event.data)) handle(event.data);
    }

    window.addEventListener("message", listener);
    frame.current?.contentWindow?.postMessage(reportRequest, origin);
    return () => window.removeEventListener("message", listener);
  }, [frame, origin]);
}
