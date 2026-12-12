"use client";

import { statusPageStyles } from "../status-page";

/** What a status page says for an error: its pill and sentence. */
interface Status {
  pill: string;
  /** Red for our side's failure, neutral for the request's. */
  tone: "neutral" | "red";
  sentence: string;
  /** Whether trying again might work: only for our side's failure. */
  retry: boolean;
}

/**
 * The status of an error response, a route's `ErrorResponse` or a
 * `Response`: duck-typed, so nothing here imports React Router at runtime.
 */
function responseOf(
  error: unknown,
): { status: number; statusText: string } | undefined {
  if (
    typeof error === "object" &&
    error !== null &&
    "status" in error &&
    typeof error.status === "number"
  ) {
    const statusText =
      "statusText" in error && typeof error.statusText === "string"
        ? error.statusText
        : "";
    return { status: error.status, statusText };
  }
  return undefined;
}

function statusOf(error: unknown): Status {
  const response = responseOf(error);
  if (response === undefined || response.status >= 500) {
    return {
      pill: "Something went wrong",
      tone: "red",
      sentence: "Something went wrong on our side. Try again in a moment.",
      retry: true,
    };
  }
  if (response.status === 404) {
    return {
      pill: "Not found",
      tone: "neutral",
      sentence: "The page you’re looking for doesn’t exist.",
      retry: false,
    };
  }
  return {
    pill: `Error ${response.status}`,
    tone: "neutral",
    sentence: response.statusText || "The request couldn’t be completed.",
    retry: false,
  };
}

/**
 * A whole-page error as a status page, in the Maintenance page's look
 * (`status-page.ts`, whose stylesheet it injects and whose class names it
 * uses): `app`'s name (an App's label, or "Pock" for the Shell) with a pill
 * saying what happened, a sentence, and a link to `home`.
 *
 * - A 404 is "Not found"; another 4xx is "Error <status>" with its
 *   `statusText`. Both are neutral.
 * - A 5xx or a thrown error is "Something went wrong", red, with "Try
 *   again", which reloads the page. With `dev`, a thrown `Error`'s stack
 *   shows below.
 *
 * `topBar` adds the plain "Pock" top bar, for a whole-document error (the
 * Shell's, or a Next App's global error): never inside an App, framed or in
 * Isolation, where chrome is already around it.
 */
export function StatusPage({
  error,
  app,
  home,
  topBar = false,
  dev = false,
}: {
  error: unknown;
  app: string;
  home: string;
  topBar?: boolean;
  dev?: boolean;
}) {
  const { pill, tone, sentence, retry } = statusOf(error);
  const stack = dev && error instanceof Error ? error.stack : undefined;
  return (
    <div className="status-page">
      <style dangerouslySetInnerHTML={{ __html: statusPageStyles }} />
      {topBar && <header className="top">Pock</header>}
      <div className="column">
        <div className="heading">
          <h1>{app}</h1>
          <span className={`pill ${tone}`}>
            <span className="dot" />
            {pill}
          </span>
        </div>
        <p className="sentence">{sentence}</p>
        <p className="links">
          <a href={home}>Back to {app}</a>
          {retry && (
            <button type="button" onClick={() => location.reload()}>
              Try again
            </button>
          )}
        </p>
        {stack && (
          <pre className="stack">
            <code>{stack}</code>
          </pre>
        )}
      </div>
    </div>
  );
}
