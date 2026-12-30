import {
  type RefObject,
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
} from "react";

import {
  isLeaveWarningMessage,
  isLocationMessage,
  isNavigateMessage,
  isSignInRequired,
  isSignOutRequired,
  isTypedMessage,
  type LeaveWarningMessage,
  type LocationMessage,
  type NavigateMessage,
  reportRequest,
  type SignInRequired,
  type SignOutRequired,
  type Theme,
  themeMessage,
} from "./message";

function useFrameMessage<T>(
  frame: RefObject<HTMLIFrameElement | null>,
  origin: string,
  accept: (data: unknown) => data is T,
  onMessage: (message: T) => void,
) {
  const handle = useEffectEvent(onMessage);

  useEffect(() => {
    function listener(event: MessageEvent) {
      if (event.origin !== origin) return;
      if (!frame.current || event.source !== frame.current.contentWindow) {
        return;
      }
      if (accept(event.data)) handle(event.data);
    }

    window.addEventListener("message", listener);
    return () => window.removeEventListener("message", listener);
  }, [frame, origin, accept]);
}

/**
 * For the shell: calls `onLocation` for each location message from the app in
 * `frame`. Messages from any other window or origin are ignored. Once
 * listening, asks the app to report, in case it did so before anyone listened;
 * a frame still blank or loading gets nothing, and the app reports itself
 * when it's ready. Asks once more on each frame's first report, since the
 * request also flags that the Shell carries out Navigation requests, which
 * an App loaded since the Shell mounted hasn't heard.
 */
export function useFrameLocation(
  frame: RefObject<HTMLIFrameElement | null>,
  origin: string,
  onLocation: (message: LocationMessage) => void,
) {
  // The frame that has been asked since it first reported.
  const asked = useRef<HTMLIFrameElement | null>(null);

  useFrameMessage(frame, origin, isLocationMessage, (message) => {
    onLocation(message);
    if (frame.current && asked.current !== frame.current) {
      asked.current = frame.current;
      frame.current.contentWindow?.postMessage(reportRequest, origin);
    }
  });

  useEffect(() => {
    const app = frame.current?.contentWindow;
    if (app && !stillBlank(app)) app.postMessage(reportRequest, origin);
  }, [frame, origin]);
}

/**
 * Whether `frame` is still on the blank page a new frame starts with, which
 * has the Shell's origin: posting to it at the App's would only log a
 * mismatch. Readable only while it's that page: the App's, at another
 * origin, throws.
 */
function stillBlank(frame: Window) {
  try {
    return frame.location.href === "about:blank";
  } catch {
    return false;
  }
}

export function useFrameReady(
  frame: RefObject<HTMLIFrameElement | null>,
  origin: string,
  onReady: () => void,
) {
  const ready = useRef<HTMLIFrameElement | null>(null);

  useFrameMessage(frame, origin, isTypedMessage, () => {
    if (ready.current === frame.current) return;
    ready.current = frame.current;
    onReady();
  });
}

/**
 * Like {@link useFrameMessage}, but calls `onMessage` only for the first
 * message `accept` lets through from each frame, as for a request the Shell
 * carries out by leaving the page. The page asking (`askParentPage` in
 * `@poc/auth`) asks again when the Shell asks it to report, in case the Shell
 * wasn't listening yet, so a slow Shell can hear it twice before the window
 * leaves: a second `location.assign` would start a second top-level sign-in,
 * whose transaction cookie the first's callback can't then find.
 */
function useFrameMessageOnce<T>(
  frame: RefObject<HTMLIFrameElement | null>,
  origin: string,
  accept: (data: unknown) => data is T,
  onMessage: (message: T) => void,
) {
  const handled = useRef<HTMLIFrameElement | null>(null);

  useFrameMessage(frame, origin, accept, (message) => {
    if (handled.current === frame.current) return;
    handled.current = frame.current;
    onMessage(message);
  });
}

/** An app can only ask for its own sign-in, never the shell's. */
function isAppSignInRequired(data: unknown): data is SignInRequired {
  return isSignInRequired(data) && data.client === "app";
}

export function useSignInRequired(
  frame: RefObject<HTMLIFrameElement | null>,
  origin: string,
  onSignInRequired: (message: SignInRequired) => void,
) {
  useFrameMessageOnce(frame, origin, isAppSignInRequired, onSignInRequired);
}

export function useSignOutRequired(
  frame: RefObject<HTMLIFrameElement | null>,
  origin: string,
  onSignOutRequired: (message: SignOutRequired) => void,
) {
  useFrameMessageOnce(frame, origin, isSignOutRequired, onSignOutRequired);
}

export function useNavigateRequest(
  frame: RefObject<HTMLIFrameElement | null>,
  origin: string,
  onNavigate: (message: NavigateMessage) => void,
) {
  useFrameMessage(frame, origin, isNavigateMessage, onNavigate);
}

/**
 * For the Shell: gives a function that says what the App in `frame` last said
 * it has to lose (`poc:leave-warning`), or nothing if it has nothing, never
 * said, or was in a frame since replaced. A function rather than state, so a
 * navigation is judged by what's true as it starts.
 */
export function useFrameLeaveWarning(
  frame: RefObject<HTMLIFrameElement | null>,
  origin: string,
): () => LeaveWarningMessage | undefined {
  const last = useRef<{
    frame: HTMLIFrameElement | null;
    warning: LeaveWarningMessage;
  }>(undefined);

  useFrameMessage(frame, origin, isLeaveWarningMessage, (warning) => {
    last.current = { frame: frame.current, warning };
  });

  return useCallback(() => {
    if (!last.current || last.current.frame !== frame.current) return undefined;
    const { warning } = last.current;
    return warning.active ? warning : undefined;
  }, [frame]);
}

export interface FrameTheme {
  shown: Theme;
  chosen: Theme | undefined;
}

/**
 * For the Shell: tells the App in `frame`, at its `origin`, which theme to
 * show (`poc:theme`, ADR 0007). Sends nothing until the App first speaks
 * (`useFrameReady`): before then it may still be blank, which drops the
 * message, or still hydrating, which would take the Shell's server-rendered
 * theme for its own. Then sends on that first message, which covers anything
 * the App missed while it hydrated, and whenever `theme` changes. A change to
 * the shown theme alone is the system's, which the App follows itself when
 * told `null`.
 */
export function useFrameTheme(
  frame: RefObject<HTMLIFrameElement | null>,
  origin: string,
  { shown, chosen }: FrameTheme,
) {
  // The frame that has spoken: a replacement must speak again.
  const spoken = useRef<HTMLIFrameElement | null>(null);

  const send = useEffectEvent(() => {
    if (!spoken.current || spoken.current !== frame.current) return;
    frame.current.contentWindow?.postMessage(
      themeMessage(chosen ?? null),
      origin,
    );
  });

  useFrameReady(frame, origin, () => {
    spoken.current = frame.current;
    send();
  });

  useEffect(() => {
    send();
  }, [shown, chosen]);
}
