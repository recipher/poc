import { type RefObject, useEffect, useEffectEvent, useRef } from "react";

import {
  isLocationMessage,
  isSignInRequired,
  isSignOutRequired,
  type LocationMessage,
  reportRequest,
  type SignInRequired,
  type SignOutRequired,
} from "./message";

/**
 * Calls `handle` for each message `accept` lets through from the app in
 * `frame`: only from the app's `origin`, and only from that frame's window.
 * Every message the shell takes from an app goes through this guard.
 */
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
 * an app still loading gets nothing, and reports itself when it's ready.
 */
export function useFrameLocation(
  frame: RefObject<HTMLIFrameElement | null>,
  origin: string,
  onLocation: (message: LocationMessage) => void,
) {
  useFrameMessage(frame, origin, isLocationMessage, onLocation);

  useEffect(() => {
    frame.current?.contentWindow?.postMessage(reportRequest, origin);
  }, [frame, origin]);
}

/** A message of any `type`, including types added later. */
function isTypedMessage(data: unknown): data is { type: string } {
  return (
    typeof data === "object" &&
    data !== null &&
    typeof (data as Record<string, unknown>).type === "string"
  );
}

/**
 * For the shell: calls `onReady` once, for the first message of any type
 * (a Location report, `poc:sign-in-required`, `poc:sign-out-required`, or any
 * added later) from the app in `frame`, guarded like location messages: the
 * app has loaded and is speaking to the shell. Fires again for a frame that
 * replaces it.
 */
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

/** An app can only ask for its own sign-in, never the shell's. */
function isAppSignInRequired(data: unknown): data is SignInRequired {
  return isSignInRequired(data) && data.client === "app";
}

/**
 * For the shell: calls `onSignInRequired` when the app in `frame` couldn't
 * sign in silently and asks for a top-level sign-in instead (ADR 0004).
 * Guarded like location messages.
 */
export function useSignInRequired(
  frame: RefObject<HTMLIFrameElement | null>,
  origin: string,
  onSignInRequired: (message: SignInRequired) => void,
) {
  useFrameMessage(frame, origin, isAppSignInRequired, onSignInRequired);
}

/**
 * For the shell: calls `onSignOutRequired` when the app in `frame` was signed
 * in to a Session that was signed out, and asks for the sign-out to be
 * finished at Auth0 (ADR 0005). Guarded like location messages.
 */
export function useSignOutRequired(
  frame: RefObject<HTMLIFrameElement | null>,
  origin: string,
  onSignOutRequired: (message: SignOutRequired) => void,
) {
  useFrameMessage(frame, origin, isSignOutRequired, onSignOutRequired);
}
