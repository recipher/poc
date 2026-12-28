import { useEffect, useRef, useState } from "react";
import { useRevalidator } from "react-router";

import type { Result } from "@poc/db";

import {
  type DownloadOutcome,
  downloadPath,
  type DownloadRefusal,
} from "./downloads";
import type { TransferSide } from "./transfers";

/**
 * Asks Files for the file `fileId`: its link, or why there's none. A Session
 * that has ended answers by sending the page to sign in, which isn't
 * followed, so that the page can say so.
 */
async function askFor(
  fileId: string,
  side: TransferSide,
  signal: AbortSignal,
): Promise<Result<string, Exclude<DownloadOutcome, "started">>> {
  const response = await fetch(downloadPath(fileId), {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ side }),
    redirect: "manual",
    signal,
  });
  if (response.type === "opaqueredirect") {
    return { ok: false, failure: "signedOut" };
  }
  // The App gate's: they may use none of Files now.
  if (response.status === 403) return { ok: false, failure: "notPermitted" };
  if (!response.ok) return { ok: false, failure: "failed" };
  return (await response.json()) as Result<string, DownloadRefusal>;
}

/**
 * Opens `link` in a hidden frame, which saves the file. A file never loads as
 * a page, so a frame that loads one holds storage's error: `onError` hears.
 */
function openHidden(link: string, onError: () => void): HTMLIFrameElement {
  const frame = document.createElement("iframe");
  frame.hidden = true;
  frame.src = link;
  frame.onload = () => {
    frame.remove();
    onError();
  };
  document.body.append(frame);
  return frame;
}

/**
 * Downloads one file, as `side` (ADR 0112): asks Files for a link, opens it
 * in a hidden frame and forgets it. `outcome` is how the last try went.
 */
export function useDownload(fileId: string, side: TransferSide) {
  const [asking, setAsking] = useState(false);
  const [outcome, setOutcome] = useState<DownloadOutcome>();
  const stop = useRef<AbortController>(undefined);
  const frame = useRef<HTMLIFrameElement>(undefined);
  const { revalidate } = useRevalidator();

  useEffect(
    () => () => {
      stop.current?.abort();
      frame.current?.remove();
    },
    [],
  );

  const download = async () => {
    const { signal } = (stop.current = new AbortController());
    setAsking(true);
    setOutcome(undefined);
    let answer: Awaited<ReturnType<typeof askFor>>;
    try {
      answer = await askFor(fileId, side, signal);
    } catch {
      answer = { ok: false, failure: "failed" };
    }
    if (signal.aborted) return;
    setAsking(false);
    if (!answer.ok) return setOutcome(answer.failure);
    frame.current?.remove();
    frame.current = openHidden(answer.value, () => setOutcome("failed"));
    setOutcome("started");
    // The page lists this Download too.
    void revalidate();
  };
  return { download, asking, outcome };
}
