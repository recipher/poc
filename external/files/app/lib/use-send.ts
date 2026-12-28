import { useEffect, useRef, useState } from "react";
import { useFetcher } from "react-router";

import type { FileKind } from "./file-kinds";
import { type Ends, sendRefusals, type SendRefusal } from "./sending";
import { problemInside } from "./problem-inside";
import { fileProblem, maxFiles } from "./transfers";
import { uploadFile, UploadFailed } from "./upload";

/** A file someone has added to the send form. */
export interface ChosenFile {
  /** Tells it from another of the same name. */
  id: number;
  file: File;
  kind?: FileKind;
  /** Why it can't be sent, if it can't. */
  problem?: string;
  /** Whether what's in it is still being looked at. */
  checking?: boolean;
  /** How much of it has been uploaded, from 0 to 1. */
  sent: number;
  /** Its upload's receipt, once it has arrived. */
  receipt?: string;
}

/** Whether a form's title and files are all there, and each can be sent. */
export const isReadyToSend = (title: string, files: readonly ChosenFile[]) =>
  title.trim() !== "" &&
  files.length > 0 &&
  files.length <= maxFiles &&
  files.every((each) => each.kind && !each.problem && !each.checking);

/** How far a send of `files` has got, in words. */
export function sendingText(files: readonly ChosenFile[]): string {
  const uploaded = files.filter(({ receipt }) => receipt).length;
  return uploaded < files.length
    ? `Uploading file ${uploaded + 1} of ${files.length}. Keep this page open.`
    : "Sending…";
}

/** What Send's action answers when it refuses. */
export interface SendAnswer {
  failure: SendRefusal;
}

/** Its two ends and its words: what the form has besides its files. */
export interface Details {
  ends: Ends;
  title: string;
  message: string;
}

/**
 * The send form's files, and Send: it uploads each file in turn, straight to
 * storage, then asks the page's action to make a Transfer of them, which
 * opens it. A file that has arrived isn't uploaded again if a later step
 * fails. Leaving the page stops it, and nothing is kept. Each file added starts
 * as `kind`, if one is given.
 */
export function useSend(kind?: FileKind) {
  const [files, setFiles] = useState<ChosenFile[]>([]);
  const [uploading, setUploading] = useState(false);
  const [problem, setProblem] = useState<string>();
  // The last refusal already seen, since the fetcher keeps it.
  const [seen, setSeen] = useState<SendAnswer>();
  const nextId = useRef(0);
  const stop = useRef<AbortController>(undefined);
  const fetcher = useFetcher<SendAnswer>();

  useEffect(() => () => stop.current?.abort(), []);

  // Asks before the tab closes on files still uploading.
  useEffect(() => {
    if (!uploading) return;
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [uploading]);

  const change = (id: number, changes: Partial<ChosenFile>) =>
    setFiles((all) =>
      all.map((each) => (each.id === id ? { ...each, ...changes } : each)),
    );

  const send = async ({ ends, title, message }: Details) => {
    const controller = new AbortController();
    stop.current = controller;
    setProblem(undefined);
    setUploading(true);
    // Refused for the uploads themselves, so they're no good again.
    const failure = fetcher.data?.failure;
    const again = failure === "notArrived" || failure === "alreadySent";
    try {
      const uploaded = [];
      for (const { id, file, kind, receipt: held } of files) {
        let receipt = again ? undefined : held;
        if (!receipt) {
          change(id, { sent: 0, receipt: undefined });
          receipt = await uploadFile(file, ends, {
            signal: controller.signal,
            onProgress: (sent) => change(id, { sent }),
          });
          change(id, { sent: 1, receipt });
        }
        uploaded.push({ name: file.name, kind: kind!, receipt });
      }
      void fetcher.submit(
        JSON.stringify({ ...ends, title, message, files: uploaded }),
        { method: "post", encType: "application/json" },
      );
    } catch (error) {
      if (controller.signal.aborted) return;
      if (!(error instanceof UploadFailed)) throw error;
      setProblem(error.message);
    } finally {
      if (!controller.signal.aborted) setUploading(false);
    }
  };

  const refused =
    fetcher.data && fetcher.data !== seen && sendRefusals[fetcher.data.failure];
  const sending = uploading || fetcher.state !== "idle";
  return {
    files,
    /** Adds files, saying of each at once, or very soon, if it can't go. */
    add: (added: Iterable<File>) => {
      const chosen = Array.from(added, (file) => {
        const problem = fileProblem(file);
        const id = nextId.current++;
        return { id, file, kind, problem, checking: !problem, sent: 0 };
      });
      setFiles((all) => [...all, ...chosen]);
      for (const { id, file, checking } of chosen) {
        if (!checking) continue;
        void problemInside(file).then((problem) =>
          change(id, { problem, checking: false }),
        );
      }
    },
    remove: (id: number) =>
      setFiles((all) => all.filter((each) => each.id !== id)),
    setKind: (id: number, kind: FileKind) => change(id, { kind }),
    send,
    sending,
    /** What went wrong with the last try, if anything did. */
    problem: problem ?? (sending ? undefined : refused || undefined),
    /** Forgets what went wrong, once what was sent is being changed. */
    forget: () => {
      setProblem(undefined);
      setSeen(fetcher.data);
    },
  };
}
