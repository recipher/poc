import { useShellLeaveWarning } from "@poc/frame/react-router";
import { useEffect, useRef, useState } from "react";
import { useFetcher } from "react-router";

import type { FileKind } from "./file-kinds";
import { type Ends, sendRefusals, type SendRefusal } from "./sending";
import { problemInside } from "./problem-inside";
import { fileProblem, maxFiles } from "./transfers";
import { uploadFile, UploadFailed } from "./upload";

export interface ChosenFile {
  /** Tells it from another of the same name. */
  id: number;
  file: File;
  kind?: FileKind;
  problem?: string;
  checking?: boolean;
  /** How much of it has been uploaded, from 0 to 1. */
  sent: number;
  receipt?: string;
}

export const isReadyToSend = (title: string, files: readonly ChosenFile[]) =>
  title.trim() !== "" &&
  files.length > 0 &&
  files.length <= maxFiles &&
  files.every((each) => each.kind && !each.problem && !each.checking);

export function sendingText(files: readonly ChosenFile[]): string {
  const uploaded = files.filter(({ receipt }) => receipt).length;
  return uploaded < files.length
    ? `Uploading file ${uploaded + 1} of ${files.length}. Keep this page open.`
    : "Sending…";
}

export interface SendAnswer {
  failure: SendRefusal;
}

export interface Details {
  ends: Ends;
  title: string;
  message: string;
}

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

  useShellLeaveWarning(
    uploading,
    "Files are still uploading. Leaving now will cancel the upload.",
  );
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
    problem: problem ?? (sending ? undefined : refused || undefined),
    forget: () => {
      setProblem(undefined);
      setSeen(fetcher.data);
    },
  };
}
