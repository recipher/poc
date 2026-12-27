/** PROTOTYPE (#1303), throwaway: the in-memory store, and what each act does to it. */
import * as React from "react";
import { useSearchParams } from "react-router";

import {
  addDays,
  type FileRequest,
  initialRequests,
  initialTransfers,
  keptDays,
  look,
  now,
  type Persona,
  personas,
  type RecallReason,
  type Transfer,
  type TransferFile,
} from "./model";

export type DialogState =
  | {
      type:
        "recall" | "report" | "answer" | "mark" | "erase" | "team" | "unable";
      id: string;
    }
  | { type: "settle"; id: string; who: string }
  | { type: "request"; id?: string; counterpartyId?: string }
  | null;

export interface NewTransfer {
  counterpartyId: string;
  legalEntityId?: string;
  requestId?: string;
  title: string;
  message?: string;
  files: TransferFile[];
}

function useStoreValue() {
  const [params, setParams] = useSearchParams();
  const me: Persona =
    personas.find((p) => p.id === params.get("as")) ?? personas[0]!;
  const [transfers, setTransfers] = React.useState(initialTransfers);
  const [requests, setRequests] = React.useState(initialRequests);
  const [dialog, setDialog] = React.useState<DialogState>(null);
  const [toast, setToast] = React.useState<string>();
  const next = React.useRef(100);

  const patch = (id: string, change: (t: Transfer) => Partial<Transfer>) =>
    setTransfers((all) =>
      all.map((t) => (t.id === id ? { ...t, ...change(t) } : t)),
    );
  const by = { at: now, by: me.name };

  /** Sets search params, dropping those given undefined. */
  const go = (to: Record<string, string | undefined>, keep = false) => {
    setParams((prev) => {
      const params = keep ? new URLSearchParams(prev) : new URLSearchParams();
      // Everything's search and filters outlast opening a record from it.
      const kept = ["f-q", "f-way", "f-who", "f-le", "f-status"];
      for (const key of ["variant", "as", ...("as" in to ? [] : kept)]) {
        const value = prev.get(key);
        if (value) params.set(key, value);
      }
      for (const [key, value] of Object.entries(to))
        if (value === undefined) params.delete(key);
        else params.set(key, value);
      return params;
    });
    if (!keep) window.scrollTo(0, 0);
  };

  return {
    me,
    params,
    go,
    dialog,
    setDialog,
    toast,
    setToast,
    transfers: transfers
      .filter((t) => look(t, me).visible)
      .sort((a, b) => b.sentAt.localeCompare(a.sentAt)),
    /** Every Transfer, whoever may see it: for finding one by its address. */
    all: transfers,
    requests,
    send(t: NewTransfer) {
      const id = `n${next.current++}`;
      setTransfers((all) => [
        {
          ...t,
          id,
          dir: me.staff ? "out" : "in",
          team: me.team,
          status: "Checking",
          sentAt: now,
          sentBy: me.name,
          expires: addDays(keptDays(t.files)),
          wasAvailable: false,
          confirmed: [],
          downloads: [],
        },
        ...all,
      ]);
      setToast(
        "Sent. We're checking the files, which takes a few minutes. You can leave this page.",
      );
      return id;
    },
    finishChecking() {
      setTransfers((all) =>
        all.map((t) =>
          t.status === "Checking"
            ? { ...t, status: "Available", wasAvailable: true }
            : t,
        ),
      );
      setToast("PROTOTYPE: every Checking transfer is now Available");
    },
    download(t: Transfer, file: number) {
      const { sending } = look(t, me);
      patch(t.id, () => ({
        downloads: [
          ...t.downloads,
          {
            file,
            who: me.name,
            email: me.email,
            side: sending ? "sending" : "receiving",
            at: now,
          },
        ],
      }));
      setToast(`Downloading ${t.files[file]!.name}`);
    },
    recall(id: string, reason: RecallReason, note?: string) {
      patch(id, (t) => ({
        status: "Recalled",
        ended: { ...by, reason, note },
        ...(t.wasAvailable &&
          reason !== "No longer needed" && { misdelivery: { ...by, reason } }),
      }));
      setToast("Recalled. Nobody can download it any more.");
    },
    report(id: string, note?: string) {
      patch(id, () => ({ reported: { ...by, note } }));
      setToast("Reported. The sender has been told.");
    },
    answerRight(id: string, note?: string) {
      patch(id, () => ({ reported: undefined, answered: { ...by, note } }));
      setToast("They've been told it was right, and can download it again.");
    },
    agree(id: string, reason: RecallReason) {
      patch(id, (t) => ({
        reported: undefined,
        misdelivery: { ...by, reason },
        ...(t.status === "Available" && {
          status: "Recalled" as const,
          ended: { ...by, reason },
        }),
      }));
      setToast("Marked as a misdelivery. Administrators have been told.");
    },
    mark(id: string, reason: RecallReason) {
      patch(id, () => ({ misdelivery: { ...by, reason } }));
      setToast("Marked as a misdelivery. Administrators have been told.");
    },
    confirmDeleted(id: string) {
      patch(id, (t) => ({
        confirmed: [...t.confirmed, { who: me.name, at: now }],
      }));
      setToast("Thank you. We've recorded that you deleted your copies.");
    },
    cannotConfirm(id: string, note: string) {
      patch(id, (t) => ({
        unable: [
          ...(t.unable ?? []).filter((c) => c.who !== me.name),
          { who: me.name, at: now, note },
        ],
      }));
      setToast("Thank you for telling us. An Administrator will contact you.");
    },
    settle(id: string, who: string, note: string) {
      patch(id, (t) => ({
        settled: [...(t.settled ?? []), { who, at: now, by: me.name, note }],
      }));
      setToast(`Settled for ${who}.`);
    },
    erase(id: string, reason: string) {
      patch(id, () => ({
        status: "Erased",
        reported: undefined,
        ended: { ...by, reason },
      }));
      setToast("Erased. The files, title and file names are gone.");
    },
    giveTeam(id: string, team: string) {
      patch(id, () => ({ team }));
      setToast(`Given to ${team}.`);
    },
    saveRequest(
      r: Omit<FileRequest, "id" | "status" | "madeAt" | "madeBy">,
      id?: string,
    ) {
      const newId = id ?? `n${next.current++}`;
      setRequests((all) =>
        id
          ? all.map((each) => (each.id === id ? { ...each, ...r } : each))
          : [
              { ...r, id: newId, status: "Open", madeAt: now, madeBy: me.name },
              ...all,
            ],
      );
      setToast(
        id ? "Changed. They've been told." : "Asked. They've been told.",
      );
      return newId;
    },
    closeRequest(id: string, status: "Completed" | "Cancelled") {
      setRequests((all) =>
        all.map((r) => (r.id === id ? { ...r, status } : r)),
      );
      setToast(`File request ${status.toLowerCase()}.`);
    },
  };
}

export type Store = ReturnType<typeof useStoreValue>;
const StoreContext = React.createContext<Store | null>(null);
export function StoreProvider({ children }: { children: React.ReactNode }) {
  return <StoreContext value={useStoreValue()}>{children}</StoreContext>;
}
export const useStore = () => React.useContext(StoreContext)!;
