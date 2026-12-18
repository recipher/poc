/**
 * PROTOTYPE, throwaway: what the Assistant's panel shows while
 * tools run, and when confirming an action. Three variants of the real
 * panel's transcript, switched by a floating bar, playing scripted scenes
 * (`scenes.ts`). Nothing is sent, saved or requested.
 *
 * Turn it on by loading any Shell page with `?assistant-prototype`, then
 * open the Assistant. It's kept in `sessionStorage`, since the Shell
 * rewrites its URL as an App reports its Location; Exit on the bar turns
 * it off. Never shown in a production build.
 */
import {
  ArrowPathIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  XMarkIcon,
} from "@heroicons/react/16/solid";
import { useEffect, useRef, useSyncExternalStore } from "react";

import {
  type Lookup,
  type Proposal,
  type Scene,
  scenes,
  summary,
} from "./scenes.ts";
import { variants } from "./variants.tsx";

export type ProposalStatus =
  "proposed" | "doing" | "done" | "cancelled" | "failed" | "out of date";

export interface ShownProposal extends Proposal {
  status: ProposalStatus;
  summary: string;
  /** Why it's out of date or failed, in the panel's words. */
  reason?: string;
}

export type ShownTurn =
  | { key: string; role: "user"; text: string }
  | {
      key: string;
      role: "assistant";
      lookups: (Lookup & { state: "running" | "back" })[];
      text: string;
      plain: string;
      phase: "looking" | "writing" | "ended";
      failed: boolean;
      proposal?: ShownProposal;
    };

export interface VariantProps {
  turns: ShownTurn[];
  onConfirm: (id: string) => void;
  onCancel: (id: string) => void;
  onEdit: (id: string, change: Partial<Proposal>) => void;
  onTryAgain: () => void;
}

interface State {
  variant: string;
  scene: string;
  /** Read back later: nothing streams, and nothing unanswered can be. */
  old: boolean;
  collapsed: boolean;
  tick: number;
  statuses: Record<string, ProposalStatus>;
  edits: Record<string, Partial<Proposal>>;
  attempts: Record<string, number>;
  sent: string[];
}

const storageKey = "poc:assistant-prototype";
const fresh = {
  tick: 0,
  statuses: {},
  edits: {},
  attempts: {},
  sent: [],
} satisfies Partial<State>;

let state: State | undefined;
let loaded = false;
const listeners = new Set<() => void>();

function load(): State | undefined {
  if (loaded) return state;
  loaded = true;
  if (import.meta.env.PROD) return undefined;
  const asked = new URLSearchParams(window.location.search).get(
    "assistant-prototype",
  );
  const kept = window.sessionStorage.getItem(storageKey);
  if (asked === null && kept === null) return undefined;
  const stored = kept ? (JSON.parse(kept) as Partial<State>) : {};
  state = {
    variant: variants.some(({ key }) => key === asked)
      ? asked!
      : (stored.variant ?? variants[0]!.key),
    scene: stored.scene ?? scenes[0]!.key,
    old: false,
    collapsed: false,
    ...fresh,
  };
  return state;
}

function set(change: (now: State) => State | undefined) {
  if (!state) return;
  state = change(state);
  if (state) {
    const { variant, scene } = state;
    window.sessionStorage.setItem(
      storageKey,
      JSON.stringify({ variant, scene }),
    );
  } else {
    window.sessionStorage.removeItem(storageKey);
  }
  for (const listener of listeners) listener();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** A lookup takes 900 ms; text then arrives two words a tick. */
const tickMs = 60;
const ticksPerLookup = 15;

function shownTurns(scene: Scene, now: State): ShownTurn[] {
  const lastAssistant = scene.turns
    .map(({ role }) => role)
    .lastIndexOf("assistant");
  const turns = scene.turns.map((turn, index): ShownTurn => {
    const key = `${scene.key}-${index}`;
    if (turn.role === "user") return { key, role: "user", text: turn.text };
    const live = index === lastAssistant && !now.old;
    const back = live
      ? Math.min(turn.lookups.length, Math.floor(now.tick / ticksPerLookup))
      : turn.lookups.length;
    const words = turn.text.split(" ");
    const written = live
      ? Math.max(0, now.tick - turn.lookups.length * ticksPerLookup) * 2
      : words.length;
    const phase =
      back < turn.lookups.length
        ? "looking"
        : written < words.length
          ? "writing"
          : "ended";
    return {
      key,
      role: "assistant",
      lookups: turn.lookups.slice(0, back + 1).map((lookup, at) => ({
        ...lookup,
        state: at < back ? "back" : "running",
      })),
      text: phase === "ended" ? turn.text : words.slice(0, written).join(" "),
      plain: phase === "ended" ? turn.plain : words.slice(0, written).join(" "),
      phase,
      failed: phase === "ended" && turn.failed === true,
      proposal:
        phase === "ended" && turn.proposal
          ? shownProposal(turn.proposal, now)
          : undefined,
    };
  });
  return [
    ...turns,
    ...now.sent.flatMap((text, index): ShownTurn[] => [
      { key: `sent-${index}`, role: "user", text },
      {
        key: `sent-${index}-reply`,
        role: "assistant",
        lookups: [],
        text: "_(Prototype: the Assistant would reply here.)_",
        plain: "_(Prototype: the Assistant would reply here.)_",
        phase: "ended",
        failed: false,
      },
    ]),
  ];
}

function shownProposal(proposal: Proposal, now: State): ShownProposal {
  const edited = { ...proposal, ...now.edits[proposal.id] };
  const said = now.statuses[proposal.id];
  const replaced = proposal.superseded === true || now.sent.length > 0;
  const status: ProposalStatus =
    said && said !== "proposed"
      ? said
      : replaced || now.old
        ? "out of date"
        : "proposed";
  const reason =
    status === "failed" || said === "out of date"
      ? proposal.problem
      : status === "out of date"
        ? replaced
          ? "Replaced by a later message. Nothing was requested."
          : "Never confirmed. Nothing was requested."
        : undefined;
  return { ...edited, status, summary: summary(edited), reason };
}

/** The last reply on show. */
export function lastReply(turns: ShownTurn[]) {
  return turns.filter((turn) => turn.role === "assistant").at(-1);
}

/** What a screen reader hears, from one polite live region. */
function announcement(turns: ShownTurn[]): string {
  const last = lastReply(turns);
  if (!last) return "";
  if (last.phase === "looking") {
    const running = last.lookups.at(-1);
    return running ? `${running.doing}, in ${running.app}…` : "";
  }
  if (last.phase === "writing") return "The Assistant is replying";
  const { proposal } = last;
  if (!proposal) return last.failed ? "The Assistant couldn’t finish." : "";
  switch (proposal.status) {
    case "proposed":
      return `The Assistant asks you to confirm: ${proposal.action}, ${proposal.summary}. Nothing happens until you confirm.`;
    case "doing":
      return "Asking Time…";
    case "done":
      return `Done: Leave requested, ${proposal.summary}.`;
    case "cancelled":
      return "Cancelled. Nothing was requested.";
    default:
      return proposal.reason ?? "";
  }
}

function pillLabel(turns: ShownTurn[]): string | undefined {
  const last = lastReply(turns);
  if (!last) return undefined;
  if (last.phase === "looking")
    return `Looking in ${last.lookups.at(-1)?.app}…`;
  if (last.phase === "writing") return "Replying…";
  if (last.proposal?.status === "proposed") {
    return `Confirm: ${last.proposal.action}?`;
  }
  if (last.proposal?.status === "doing") return "Asking Time…";
  return undefined;
}

/**
 * The prototype, for `useAssistantPanel`: undefined unless it's on. `bar`
 * shows whether or not the panel is open.
 */
export function useToolsPrototype() {
  const now = useSyncExternalStore(subscribe, load, () => undefined);
  const scene = scenes.find(({ key }) => key === now?.scene) ?? scenes[0]!;
  const variant =
    variants.find(({ key }) => key === now?.variant) ?? variants[0]!;
  const turns = now ? shownTurns(scene, now) : [];
  const playing =
    now !== undefined &&
    turns.some((turn) => turn.role === "assistant" && turn.phase !== "ended");

  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(
      () => set((was) => ({ ...was, tick: was.tick + 1 })),
      tickMs,
    );
    return () => clearInterval(timer);
  }, [playing]);

  const on = now !== undefined;
  useEffect(() => {
    if (!on) return;
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable]")) return;
      if (event.key === "ArrowLeft") cycleVariant(-1);
      if (event.key === "ArrowRight") cycleVariant(1);
      if (event.key === "[") cycleScene(-1);
      if (event.key === "]") cycleScene(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [on]);

  if (!now) return undefined;

  const confirm = (id: string) => {
    const proposal = scene.turns
      .flatMap((turn) => (turn.role === "assistant" ? [turn.proposal] : []))
      .find((found) => found?.id === id);
    set((was) => ({
      ...was,
      statuses: { ...was.statuses, [id]: "doing" },
      attempts: { ...was.attempts, [id]: (was.attempts[id] ?? 0) + 1 },
    }));
    setTimeout(
      () =>
        set((was) => ({
          ...was,
          statuses: {
            ...was.statuses,
            // A second try gets through.
            [id]:
              (was.attempts[id] ?? 0) > 1
                ? "done"
                : (proposal?.onConfirm ?? "done"),
          },
        })),
      1200,
    );
  };
  const props: VariantProps = {
    turns,
    onConfirm: confirm,
    onCancel: (id) =>
      set((was) => ({
        ...was,
        statuses: { ...was.statuses, [id]: "cancelled" },
      })),
    onEdit: (id, change) =>
      set((was) => ({
        ...was,
        edits: { ...was.edits, [id]: { ...was.edits[id], ...change } },
      })),
    onTryAgain: () => set((was) => ({ ...was, ...fresh })),
  };
  const said = announcement(turns);
  const pill = pillLabel(turns);
  const last = lastReply(turns);
  const status = last
    ? `reply: ${last.phase}${last.proposal ? ` · action: ${last.proposal.status}` : ""}`
    : "";

  return {
    title: scene.title,
    replying: playing,
    pill,
    transcript: (
      <Scroller turns={turns}>
        <variant.Transcript {...props} />
        <p role="status" className="sr-only">
          {said}
        </p>
      </Scroller>
    ),
    dock: variant.Dock ? <variant.Dock {...props} /> : undefined,
    onSend: (text: string) =>
      set((was) => ({ ...was, sent: [...was.sent, text] })),
    bar: (
      <Bar
        now={now}
        variant={`${variant.key} (${variant.name})`}
        scene={scene}
        status={`${status}${pill ? ` · pill: “${pill}”` : ""}`}
        said={said}
      />
    ),
  };
}

function cycleVariant(step: number) {
  set((was) => {
    const at = variants.findIndex(({ key }) => key === was.variant);
    const next = variants[(at + step + variants.length) % variants.length]!;
    return { ...was, variant: next.key };
  });
}

function cycleScene(step: number) {
  set((was) => {
    const at = scenes.findIndex(({ key }) => key === was.scene);
    const next = scenes[(at + step + scenes.length) % scenes.length]!;
    return { ...was, ...fresh, scene: next.key };
  });
}

/** The transcript's scroller, kept at the bottom as the scene plays. */
function Scroller({
  turns,
  children,
}: {
  turns: ShownTurn[];
  children: React.ReactNode;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = scroller.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [turns]);
  return (
    <div ref={scroller} className="flex flex-1 flex-col overflow-y-auto p-4">
      {children}
    </div>
  );
}

/**
 * The floating bar, at the bottom-left so the panel stays clear: variants
 * (← →), scenes ([ ]), Replay, Old Conversation, and the state on show.
 */
function Bar({
  now,
  variant,
  scene,
  status,
  said,
}: {
  now: State;
  variant: string;
  scene: Scene;
  status: string;
  said: string;
}) {
  const at = scenes.indexOf(scene) + 1;
  if (now.collapsed) {
    return (
      <button
        type="button"
        aria-label="Show the prototype bar"
        onClick={() => set((was) => ({ ...was, collapsed: false }))}
        className="fixed bottom-4 left-4 z-50 size-6 cursor-pointer rounded-full bg-black text-xs text-white ring-2 ring-fuchsia-500"
      >
        P
      </button>
    );
  }
  return (
    <div className="fixed bottom-4 left-4 z-50 flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-1.5 rounded-xl bg-black p-3 text-xs text-white shadow-lg ring-2 ring-fuchsia-500">
      <div className="flex items-center gap-2">
        <span className="flex-1 font-semibold">
          PROTOTYPE · Assistant tools
        </span>
        <button
          type="button"
          className="cursor-pointer underline"
          onClick={() => set((was) => ({ ...was, collapsed: true }))}
        >
          Hide
        </button>
        <button
          type="button"
          aria-label="Exit the prototype"
          className="cursor-pointer"
          onClick={() => set(() => undefined)}
        >
          <XMarkIcon className="size-4" />
        </button>
      </div>
      <Cycler
        label={variant}
        hint="← →"
        onPrevious={() => cycleVariant(-1)}
        onNext={() => cycleVariant(1)}
      />
      <Cycler
        label={`${at}/${scenes.length} ${scene.name}`}
        hint="[ ]"
        onPrevious={() => cycleScene(-1)}
        onNext={() => cycleScene(1)}
      />
      <p className="text-white/70">{scene.note}</p>
      <div className="flex items-center gap-3">
        <button
          type="button"
          className="flex cursor-pointer items-center gap-1 underline"
          onClick={() => set((was) => ({ ...was, ...fresh }))}
        >
          <ArrowPathIcon className="size-4" /> Replay
        </button>
        <label className="flex cursor-pointer items-center gap-1">
          <input
            type="checkbox"
            checked={now.old}
            onChange={(event) =>
              set((was) => ({ ...was, old: event.target.checked }))
            }
          />
          Old Conversation
        </label>
      </div>
      <p className="font-mono text-[11px] text-fuchsia-300">{status}</p>
      <p className="font-mono text-[11px] text-white/70">
        screen reader: {said || "(silent)"}
      </p>
    </div>
  );
}

function Cycler({
  label,
  hint,
  onPrevious,
  onNext,
}: {
  label: string;
  hint: string;
  onPrevious: () => void;
  onNext: () => void;
}) {
  return (
    <div className="flex items-center gap-2 rounded-md bg-white/10 px-1.5 py-1">
      <button
        type="button"
        aria-label="Previous"
        className="cursor-pointer"
        onClick={onPrevious}
      >
        <ChevronLeftIcon className="size-4" />
      </button>
      <span className="flex-1 truncate text-center">{label}</span>
      <span className="text-white/50">{hint}</span>
      <button
        type="button"
        aria-label="Next"
        className="cursor-pointer"
        onClick={onNext}
      >
        <ChevronRightIcon className="size-4" />
      </button>
    </div>
  );
}
