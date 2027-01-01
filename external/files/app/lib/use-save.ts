import { submissionOf } from "@poc/ui/react-router";
import { useFetcher } from "react-router";

interface SaveAnswer<Failure extends string> {
  failure?: Failure;
}

export interface Save<Failure extends string = string> {
  /** From when it's posted until the page shows it, or why not. */
  running: boolean;
  /** What Files refused the last one for. */
  failure?: Failure;
  /** Why the last one failed, in words, for a dialog to show. */
  error?: string;
  post: (body: unknown) => void;
}

/**
 * One thing a User can save, which posts JSON, as every save here does
 * (`json-request.server.ts`), to this page's own action, or to `to`. Its
 * route's `clientAction` says it worked, with `toastSave`.
 */
export function useSave<Failure extends string>(
  refusals: Record<Failure, string>,
  to?: string,
): Save<Failure> {
  const fetcher = useFetcher<SaveAnswer<Failure>>();
  const { running, error } = submissionOf(fetcher);
  const failure = running ? undefined : fetcher.data?.failure;
  return {
    running,
    failure,
    error: running ? undefined : (error ?? (failure && refusals[failure])),
    post: (body) => {
      if (running) return;
      void fetcher.submit(JSON.stringify(body), {
        method: "post",
        action: to,
        encType: "application/json",
      });
    },
  };
}
