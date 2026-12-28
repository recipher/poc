import type { Result } from "@poc/db";
import { useEffect, useState } from "react";

import type { Review } from "../data/files.server";
import { postJson } from "./post-json";
import type { ReviewRequest, SendRefusal } from "./sending";

/** Where the send form asks what to look at before sending. */
export const reviewPath = "/transfers/review";

/** What Files says of a send, or that it didn't answer. */
export type ReviewAnswer = Result<Review, SendRefusal | "unanswered">;

/**
 * What to look at before sending what `request` describes, asked again each
 * time it changes: undefined until Files answers, so never another
 * recipient's, and while there's nothing to ask.
 */
export function useReview(request: ReviewRequest | undefined) {
  const asking = request && JSON.stringify(request);
  const [answered, setAnswered] = useState<{
    asking: string;
    answer: ReviewAnswer;
  }>();
  const [tries, setTries] = useState(0);

  useEffect(() => {
    if (asking === undefined) return;
    const controller = new AbortController();
    const { signal } = controller;
    postJson<ReviewAnswer>(reviewPath, JSON.parse(asking), signal)
      .catch((): ReviewAnswer => ({ ok: false, failure: "unanswered" }))
      .then((answer) => {
        if (!signal.aborted) setAnswered({ asking, answer });
      });
    return () => controller.abort();
  }, [asking, tries]);

  return {
    answer: answered?.asking === asking ? answered?.answer : undefined,
    tryAgain: () => {
      setAnswered(undefined);
      setTries((before) => before + 1);
    },
  };
}
