/* eslint-disable react-hooks/set-state-in-effect -- PROTOTYPE: throwaway, never merged */
// PROTOTYPE (wayfinder #398): throwaway. Three structurally different
// Assistant panels, each placed by the Shell's layout:
//   A. Docked: a column beside the framed App, which narrows to make room.
//   B. Floating: a window over the App's bottom-right corner, minimisable.
//   C. Ask bar: an input in the header that drops a wide panel over the App.
import {
  ChevronDownIcon,
  ChevronLeftIcon,
  ClockIcon,
  MinusIcon,
  PlusIcon,
  XMarkIcon,
} from "@heroicons/react/16/solid";
import { ChatBubbleOvalLeftIcon } from "@heroicons/react/20/solid";
import { Button } from "@poc/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@poc/ui/components/dropdown-menu";
import { cn } from "@poc/ui/lib/utils";
import { useEffect, useRef, useState } from "react";

import { type FakeAssistant, timeAgoShort } from "./fake-assistant";
import { Composer, ConversationList, Transcript, WhereChip } from "./parts";

type Props = {
  assistant: FakeAssistant;
  open: boolean;
  setOpen: (open: boolean) => void;
  where: string;
};

/** The header's button, for A and B. Pulses while a reply streams unseen. */
export function AssistantButton({ assistant, open, setOpen }: Props) {
  return (
    <Button
      variant={open ? "secondary" : "ghost"}
      size="icon-sm"
      className="relative cursor-pointer"
      aria-label="Assistant"
      aria-pressed={open}
      onClick={() => setOpen(!open)}
    >
      <ChatBubbleOvalLeftIcon className="size-5" />
      {!open && assistant.anyReplying && (
        <span className="absolute -top-0.5 -right-0.5 size-2 animate-pulse rounded-full bg-primary" />
      )}
    </Button>
  );
}

/* ----------------------------------------------------------------- A */

/**
 * A: a column docked beside the App, which narrows to make room; on narrow
 * screens, a full-screen layer under the header. Earlier Conversations are a
 * menu on the Conversation's title.
 */
export function DockedPanel({ assistant, open, setOpen, where }: Props) {
  if (!open) return null;
  const { current, conversations, select, startNew } = assistant;
  return (
    <aside
      aria-label="Assistant"
      className="flex flex-col border-l bg-background max-md:fixed max-md:inset-x-0 max-md:top-12 max-md:bottom-0 max-md:z-20 md:sticky md:top-12 md:h-[calc(100svh-3rem)] md:w-[400px] md:shrink-0"
    >
      <div className="flex h-11 items-center gap-1 border-b px-2">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="sm"
              className="min-w-0 flex-1 cursor-pointer justify-start"
            >
              <span className="truncate">
                {current?.title ?? "New Conversation"}
              </span>
              <ChevronDownIcon className="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-80">
            <DropdownMenuLabel>Conversations</DropdownMenuLabel>
            <DropdownMenuSeparator />
            {conversations.map((c) => (
              <DropdownMenuItem key={c.id} onSelect={() => select(c.id)}>
                <span className="flex-1 truncate">{c.title}</span>
                <span className="text-xs text-muted-foreground">
                  {timeAgoShort(c.updatedAt)}
                </span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="New Conversation"
          onClick={startNew}
        >
          <PlusIcon className="size-4" />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Close"
          onClick={() => setOpen(false)}
        >
          <XMarkIcon className="size-4" />
        </Button>
      </div>
      <div className="px-3 pt-2">
        <WhereChip where={where} />
      </div>
      <Transcript assistant={assistant} />
      <Composer assistant={assistant} autoFocus />
    </aside>
  );
}

/* ----------------------------------------------------------------- B */

/**
 * B: a floating window over the App's bottom-right corner. It minimises to
 * a pill that stays as you move between Apps. Earlier Conversations are a
 * second view inside the window. Full screen on narrow screens.
 */
export function FloatingPanel({ assistant, open, setOpen, where }: Props) {
  const [minimised, setMinimised] = useState(false);
  const [view, setView] = useState<"chat" | "history">("chat");
  useEffect(() => {
    if (open) setMinimised(false);
  }, [open]);
  if (!open) return null;

  if (minimised) {
    return (
      <button
        type="button"
        onClick={() => setMinimised(false)}
        className="fixed right-4 bottom-4 z-30 flex max-w-72 cursor-pointer items-center gap-2 rounded-full border bg-background px-4 py-2 text-sm shadow-lg"
      >
        <ChatBubbleOvalLeftIcon
          className={cn("size-5", assistant.replying && "animate-pulse")}
        />
        <span className="truncate">
          {assistant.replying
            ? "Replying…"
            : (assistant.current?.title ?? "Assistant")}
        </span>
      </button>
    );
  }

  return (
    <section
      aria-label="Assistant"
      className="fixed z-30 flex flex-col overflow-hidden bg-background shadow-2xl max-sm:inset-0 sm:right-4 sm:bottom-4 sm:h-[min(600px,calc(100svh-5rem))] sm:w-[380px] sm:rounded-xl sm:border"
    >
      <div className="flex h-11 items-center gap-1 border-b px-2">
        {view === "history" ? (
          <>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Back"
              onClick={() => setView("chat")}
            >
              <ChevronLeftIcon className="size-4" />
            </Button>
            <span className="flex-1 text-sm font-medium">Conversations</span>
          </>
        ) : (
          <>
            <ChatBubbleOvalLeftIcon className="ml-1 size-5" />
            <span className="min-w-0 flex-1 truncate text-sm font-medium">
              {assistant.current?.title ?? "Assistant"}
            </span>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Conversations"
              onClick={() => setView("history")}
            >
              <ClockIcon className="size-4" />
            </Button>
          </>
        )}
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="New Conversation"
          onClick={() => {
            assistant.startNew();
            setView("chat");
          }}
        >
          <PlusIcon className="size-4" />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Minimise"
          className="max-sm:hidden"
          onClick={() => setMinimised(true)}
        >
          <MinusIcon className="size-4" />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Close"
          onClick={() => setOpen(false)}
        >
          <XMarkIcon className="size-4" />
        </Button>
      </div>
      {view === "history" ? (
        <ConversationList
          assistant={assistant}
          onChoose={() => setView("chat")}
          className="flex-1"
        />
      ) : (
        <>
          <Transcript assistant={assistant} />
          <div className="px-3 pb-1">
            <WhereChip where={where} />
          </div>
          <Composer assistant={assistant} autoFocus />
        </>
      )}
    </section>
  );
}

/* ----------------------------------------------------------------- C */

/**
 * C: an "Ask the Assistant" bar in the middle of the header (⌘J focuses it).
 * Focusing or sending drops a wide panel over the App, with earlier
 * Conversations in a rail on its left. Escape or a click outside folds it
 * back into the bar, which says "Replying…" while a reply streams. On narrow
 * screens the bar is an icon and the panel is full screen.
 */
export function AskBar({ assistant, open, setOpen }: Props) {
  const input = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "j") {
        e.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setOpen]);
  return (
    <>
      <button
        ref={input}
        type="button"
        onClick={() => setOpen(true)}
        className="mx-auto hidden h-8 w-full max-w-md cursor-text items-center gap-2 rounded-md border bg-muted/40 px-3 text-sm text-muted-foreground hover:bg-muted md:flex"
      >
        <ChatBubbleOvalLeftIcon
          className={cn(
            "size-5",
            assistant.anyReplying && "animate-pulse text-primary",
          )}
        />
        <span className="flex-1 truncate text-left">
          {assistant.anyReplying && !open
            ? "Replying…"
            : assistant.current
              ? assistant.current.title
              : "Ask the Assistant…"}
        </span>
        <kbd className="rounded border px-1 text-[10px]">⌘J</kbd>
      </button>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Assistant"
        className="ml-auto md:hidden"
        onClick={() => setOpen(true)}
      >
        <ChatBubbleOvalLeftIcon className="size-5" />
      </Button>
    </>
  );
}

export function DropPanel({ assistant, open, setOpen, where }: Props) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, setOpen]);
  if (!open) return null;
  return (
    <>
      {/* Not modal: a click on the dimmed App folds the panel away. */}
      <div
        className="fixed inset-x-0 top-12 bottom-0 z-20 bg-black/20 max-md:hidden"
        onClick={() => setOpen(false)}
      />
      <section
        aria-label="Assistant"
        className="fixed z-30 flex overflow-hidden bg-background shadow-2xl max-md:inset-0 md:top-14 md:left-1/2 md:h-[min(640px,calc(100svh-5rem))] md:w-[min(860px,calc(100vw-2rem))] md:-translate-x-1/2 md:rounded-xl md:border"
      >
        <nav className="flex w-60 shrink-0 flex-col border-r bg-muted/30 max-md:hidden">
          <div className="p-2">
            <Button
              variant="outline"
              size="sm"
              className="w-full cursor-pointer"
              onClick={assistant.startNew}
            >
              <PlusIcon className="size-4" /> New Conversation
            </Button>
          </div>
          <ConversationList assistant={assistant} className="flex-1" />
        </nav>
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex h-11 items-center gap-2 border-b px-3">
            <span className="min-w-0 flex-1 truncate text-sm font-medium">
              {assistant.current?.title ?? "New Conversation"}
            </span>
            <WhereChip where={where} />
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Close"
              onClick={() => setOpen(false)}
            >
              <XMarkIcon className="size-4" />
            </Button>
          </div>
          <Transcript
            assistant={assistant}
            empty={
              <>
                <ChatBubbleOvalLeftIcon className="size-5" />
                <p>What can I help with in {where.split(" · ")[0]}?</p>
              </>
            }
          />
          <Composer assistant={assistant} autoFocus />
        </div>
      </section>
    </>
  );
}
