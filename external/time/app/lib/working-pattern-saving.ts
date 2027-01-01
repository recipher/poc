import { submissionOf } from "@poc/ui/react-router";
import { useEffect, useEffectEvent } from "react";
import type { Fetcher } from "react-router";

import type { PatternEffect } from "./pattern-effect";

/** What the Working pattern tab's action answers: a preview with what it would do. */
export type PatternFormResult =
  { ok: true; effect?: PatternEffect } | { ok: false; error: string };

type PatternFetcher = Pick<Fetcher<PatternFormResult>, "state" | "data">;

/** Calls `onSaved` once `fetcher` has saved, and says why it didn't. */
export function usePatternSaved(fetcher: PatternFetcher, onSaved?: () => void) {
  const { running, error } = submissionOf(fetcher);
  const answer = running ? undefined : fetcher.data;
  const saved = answer?.ok === true;
  const done = useEffectEvent(() => onSaved?.());
  useEffect(() => {
    if (saved) done();
  }, [saved]);
  return {
    saving: running,
    refusal: answer?.ok === false ? answer.error : error,
  };
}

/** What a preview came to, once it has, or why it couldn't be worked out. */
export function previewOf(fetcher: PatternFetcher) {
  const { running, error } = submissionOf(fetcher);
  return running || fetcher.data === undefined
    ? { preview: undefined, failed: undefined }
    : { preview: fetcher.data, failed: error };
}
