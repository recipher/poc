import { createContext, useContext, useEffect, useState } from "react";

/** How far a wait has got. Each stage keeps what the one before it showed. */
export type LoadingStage = "unnoticed" | "shown" | "spoken" | "slow";

/** When each stage begins, in ms. The Shell's loading page waits as long to show. */
const begins = [
  ["shown", 200],
  // Any sooner, and a screen reader would speak on each pause in typing.
  ["spoken", 1000],
  ["slow", 5000],
] as const;

const Held = createContext<LoadingStage | undefined>(undefined);

/**
 * Holds whatever loads within it at one stage, whatever the time: for a picture
 * of that stage.
 */
export const LoadingStageProvider = Held.Provider;

/** Nothing while it isn't loading. Counts again from each time `loading` turns on. */
export function useLoadingStage(loading: boolean): LoadingStage | undefined {
  const held = useContext(Held);
  const [stage, setStage] = useState<LoadingStage>("unnoticed");
  useEffect(() => {
    if (!loading) return;
    const timers = begins.map(([next, ms]) =>
      setTimeout(() => setStage(next), ms),
    );
    return () => {
      timers.forEach(clearTimeout);
      setStage("unnoticed");
    };
  }, [loading]);
  return loading ? (held ?? stage) : undefined;
}

export const isNoticed = (stage: LoadingStage | undefined) =>
  stage !== undefined && stage !== "unnoticed";
