// PROTOTYPE (wayfinder #398): throwaway. An in-memory Assistant that streams
// canned replies, so the panel variants can be judged without Bedrock. Lives
// in the Shell's layout, so its state survives moving between Apps.
import { useCallback, useEffect, useRef, useState } from "react";

export type Role = "user" | "assistant";
export type MessageStatus =
  "thinking" | "streaming" | "done" | "failed" | "stopped";
export type Message = {
  id: string;
  role: Role;
  text: string;
  status: MessageStatus;
  /** Where the User was when they sent it. */
  at?: string;
};
export type Conversation = {
  id: string;
  title: string;
  updatedAt: number;
  messages: Message[];
};

/** What the prototype's state control forces the next send to meet. */
export const scenarios = {
  normal: "Normal",
  fail: "Reply fails part-way",
  "fail-start": "Reply fails before any text",
  "near-limit": "80% of Daily limit used",
  limit: "Daily limit reached",
  full: "Conversation full",
  elsewhere: "Replying in another tab",
} as const;
export type Scenario = keyof typeof scenarios;

export const messageLimit = 8000;

let next = 0;
const id = () => `p${++next}`;
const ago = (minutes: number) => Date.now() - minutes * 60_000;

const seed: Conversation[] = [
  {
    id: id(),
    title: "Holiday allowance for part-time Workers",
    updatedAt: ago(45),
    messages: [
      {
        id: id(),
        role: "user",
        text: "How is holiday allowance worked out for someone on three days a week?",
        status: "done",
        at: "Holidays · /",
      },
      {
        id: id(),
        role: "assistant",
        status: "done",
        text: "Part-time allowance is usually pro rata. Someone working 3 days a week gets 3 × 5.6 = 16.8 days a year, including bank holidays.\n\nIf their days vary week to week, it's often easier to work in hours: 12.07% of hours worked is the common accrual rate for irregular hours.",
      },
    ],
  },
  {
    id: id(),
    title: "Wording for an Account's renewal email",
    updatedAt: ago(60 * 26),
    messages: [
      {
        id: id(),
        role: "user",
        text: "Draft a short, friendly renewal reminder for an Account.",
        status: "done",
        at: "Account · /accounts/acme",
      },
      {
        id: id(),
        role: "assistant",
        status: "done",
        text: "Hi Priya,\n\nA quick note that Acme's agreement with us renews on 1 February. Nothing to do if you're happy to carry on; if anything's changed, just reply and we'll sort it.\n\nThanks,\nThe team",
      },
    ],
  },
  {
    id: id(),
    title: "What does Isolation mean?",
    updatedAt: ago(60 * 24 * 6),
    messages: [
      {
        id: id(),
        role: "user",
        text: "What does Isolation mean here?",
        status: "done",
        at: "Home · /",
      },
      {
        id: id(),
        role: "assistant",
        status: "done",
        text: "Isolation is running one App on its own, without the Shell around it. It's for developing an App: its navigation and header are drawn by the App itself, and the other Apps aren't running.",
      },
    ],
  },
];

function cannedReply(text: string, at: string) {
  return `You're in ${at}. Here's a first go at "${text.slice(0, 60)}${text.length > 60 ? "…" : ""}":\n\nThis is a streamed, made-up reply so you can see how the panel behaves while text arrives. It runs for a few seconds, a few words at a time, the way the real Assistant's replies will arrive over server-sent events.\n\n- A list, to see how formatting wraps\n- A second item that is a little longer, to check line length in a narrow panel\n\nAsk a follow-up, start a new Conversation, or move to another App: this Conversation stays where it is.`;
}

/**
 * The fake Assistant: Conversations, the current one, and a reply that
 * streams. `where()` says the App and Location at the moment of sending.
 */
export function useFakeAssistant(where: () => string) {
  const [conversations, setConversations] = useState<Conversation[]>(seed);
  const [currentId, setCurrentId] = useState<string | undefined>();
  const [scenario, setScenario] = useState<Scenario>("normal");
  const timer = useRef<ReturnType<typeof setInterval> | undefined>(undefined);

  useEffect(() => () => clearInterval(timer.current), []);

  const current = conversations.find((c) => c.id === currentId);
  const replying = current?.messages.some(
    (m) => m.status === "thinking" || m.status === "streaming",
  );
  const anyReplying = conversations.some((c) =>
    c.messages.some((m) => m.status === "thinking" || m.status === "streaming"),
  );

  const update = useCallback(
    (convId: string, msgId: string, change: Partial<Message>) =>
      setConversations((all) =>
        all.map((c) =>
          c.id !== convId
            ? c
            : {
                ...c,
                updatedAt: Date.now(),
                messages: c.messages.map((m) =>
                  m.id === msgId ? { ...m, ...change } : m,
                ),
              },
        ),
      ),
    [],
  );

  const stream = useCallback(
    (convId: string, msgId: string, full: string) => {
      const words = full.split(/(?<=\s)/);
      const failAt =
        scenario === "fail"
          ? Math.floor(words.length * 0.4)
          : scenario === "fail-start"
            ? 0
            : -1;
      let shown = 0;
      clearInterval(timer.current);
      // A moment of nothing before the first text, as a real model has.
      const start = setTimeout(() => {
        if (failAt === 0) {
          update(convId, msgId, { status: "failed" });
          return;
        }
        timer.current = setInterval(() => {
          shown += 3;
          if (failAt > 0 && shown >= failAt) {
            clearInterval(timer.current);
            update(convId, msgId, {
              text: words.slice(0, failAt).join(""),
              status: "failed",
            });
            return;
          }
          const done = shown >= words.length;
          update(convId, msgId, {
            text: words.slice(0, shown).join(""),
            status: done ? "done" : "streaming",
          });
          if (done) clearInterval(timer.current);
        }, 60);
      }, 900);
      timer.current = start as unknown as ReturnType<typeof setInterval>;
    },
    [scenario, update],
  );

  const send = useCallback(
    (text: string) => {
      const at = where();
      const user: Message = {
        id: id(),
        role: "user",
        text,
        status: "done",
        at,
      };
      const reply: Message = {
        id: id(),
        role: "assistant",
        text: "",
        status: "thinking",
      };
      let convId = currentId;
      if (!convId) {
        convId = id();
        const conv: Conversation = {
          id: convId,
          title: text.length > 48 ? `${text.slice(0, 48)}…` : text,
          updatedAt: Date.now(),
          messages: [user, reply],
        };
        setConversations((all) => [conv, ...all]);
        setCurrentId(convId);
      } else {
        setConversations((all) => {
          const conv = all.find((c) => c.id === convId)!;
          return [
            {
              ...conv,
              updatedAt: Date.now(),
              messages: [...conv.messages, user, reply],
            },
            ...all.filter((c) => c.id !== convId),
          ];
        });
      }
      stream(convId, reply.id, cannedReply(text, at));
    },
    [currentId, stream, where],
  );

  const stop = useCallback(() => {
    clearInterval(timer.current);
    clearTimeout(timer.current as unknown as ReturnType<typeof setTimeout>);
    setConversations((all) =>
      all.map((c) => ({
        ...c,
        messages: c.messages.map((m) =>
          m.status === "thinking" || m.status === "streaming"
            ? { ...m, status: "stopped" as const }
            : m,
        ),
      })),
    );
  }, []);

  const retry = useCallback(() => {
    if (!current) return;
    const last = current.messages.at(-1);
    const asked = [...current.messages]
      .reverse()
      .find((m) => m.role === "user");
    if (!last || !asked) return;
    update(current.id, last.id, { text: "", status: "thinking" });
    stream(current.id, last.id, cannedReply(asked.text, asked.at ?? ""));
  }, [current, stream, update]);

  const usedPercent =
    scenario === "limit" ? 100 : scenario === "near-limit" ? 82 : 23;

  return {
    conversations,
    current,
    select: setCurrentId,
    startNew: () => setCurrentId(undefined),
    send,
    stop,
    retry,
    replying: Boolean(replying),
    anyReplying,
    scenario,
    setScenario,
    usedPercent,
    blocked:
      scenario === "limit"
        ? ("limit" as const)
        : scenario === "full" && current
          ? ("full" as const)
          : scenario === "elsewhere"
            ? ("elsewhere" as const)
            : undefined,
  };
}

export type FakeAssistant = ReturnType<typeof useFakeAssistant>;

export function timeAgoShort(at: number) {
  const minutes = Math.round((Date.now() - at) / 60_000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h`;
  return `${Math.round(hours / 24)}d`;
}
