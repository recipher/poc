import { Suspense, useEffect, useEffectEvent, useState } from "react";
import { Await } from "react-router";

import type { AppAnswer } from "../lib/app-answer";

/** How long until an App counts as slow, in milliseconds. */
const slowAfter = 5000;

/** What stands for an answer whose stream was cut short. */
type CutShort = Extract<AppAnswer<never>, { kind: "failed" }>;

/** Where an App's answer has got to. */
export interface StreamedState<Answer> {
  /** The last answer there was, kept while the page asks again. */
  answer?: Answer | CutShort;
  /** Whether one is on its way: the first, or a newer one. */
  waiting: boolean;
  /** Whether it's been on its way for 5 seconds: its App may be waking up. */
  slow: boolean;
}

/**
 * Renders `children` with `from`, an App's answer as a loader returned it,
 * unawaited: at once with none, on the server too, and again when it comes.
 *
 * When the page loads again the last answer stays until the new one comes,
 * whatever that is. Where the new one may be about something else, such as
 * another Account, `children` must check what the answer is about.
 */
export function Streamed<Answer extends AppAnswer<unknown>>({
  from,
  children,
}: {
  from: Promise<Answer>;
  children: (state: StreamedState<Answer>) => React.ReactNode;
}) {
  const [asked, setAsked] = useState({ from, times: 1 });
  if (asked.from !== from) setAsked({ from, times: asked.times + 1 });

  const [last, setLast] = useState<{
    from: Promise<Answer>;
    answer: Answer | CutShort;
  }>();
  const waiting = last?.from !== from;
  const slow = useSlow(waiting);
  const settled = (answer: Answer | CutShort) => (
    <Settled onSettled={() => setLast({ from, answer })} />
  );

  return (
    <>
      {children({ answer: last?.answer, waiting, slow: waiting && slow })}
      {/* Shows nothing itself, so what `children` render is never replaced
          and keeps its focus. A key for each promise, or the rest of a
          refreshed page would wait with it: React holds back an update that
          would hide what a boundary already shows. */}
      <Suspense key={asked.times} fallback={null}>
        <Await resolve={from} errorElement={settled({ kind: "failed" })}>
          {settled}
        </Await>
      </Suspense>
    </>
  );
}

/** Calls `onSettled` once it's on the page: once an answer is here. */
function Settled({ onSettled }: { onSettled: () => void }) {
  const settle = useEffectEvent(onSettled);
  useEffect(() => settle(), []);
  return null;
}

/** Whether `waiting` has lasted long enough to say so. */
function useSlow(waiting: boolean): boolean {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setSlow(true), slowAfter);
    return () => {
      clearTimeout(timer);
      setSlow(false);
    };
  }, [waiting]);
  return slow;
}
