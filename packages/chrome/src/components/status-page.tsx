"use client";

import { useEffect, useRef } from "react";

import {
  escapeHtml,
  statusPageFrame,
  statusPageHeading,
  statusPageStyles,
} from "../status-page";

interface Status {
  pill: string;
  tone: "neutral" | "critical";
  sentence: string;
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
      tone: "critical",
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
 * Whole-page error sharing `status-page.ts` markup with the Maintenance page so
 * the two stay in sync. Pass `topBar` for whole-document errors (centred); omit
 * when framed inside an App's chrome (left-aligned).
 */
export function StatusPage({
  error,
  app,
  home = "/",
  topBar = false,
  dev = false,
}: {
  error: unknown;
  app: string;
  home?: string;
  topBar?: boolean;
  dev?: boolean;
}) {
  const root = useRef<HTMLDivElement>(null);
  const { pill, tone, sentence, retry } = statusOf(error);
  const stack = dev && error instanceof Error ? error.stack : undefined;

  // The markup is a string, so "Try again" gets its handler here, on the
  // root, which outlives the markup.
  useEffect(() => {
    const element = root.current;
    const click = (event: MouseEvent) => {
      if ((event.target as Element).closest("button[data-retry]")) {
        location.reload();
      }
    };
    element?.addEventListener("click", click);
    return () => element?.removeEventListener("click", click);
  }, []);

  const heading = statusPageHeading({ name: app, pill, tone });
  const content = [
    // A whole document's heading sits in its column; a framed page's in a
    // row of its own, closed by the App header's line.
    topBar ? heading : "",
    `<p class="sentence">${escapeHtml(sentence)}</p>`,
    `<p class="links"><a href="${escapeHtml(home)}">Back to ${escapeHtml(app)}</a>${retry ? `<button type="button" data-retry>Try again</button>` : ""}</p>`,
    stack ? `<pre class="stack"><code>${escapeHtml(stack)}</code></pre>` : "",
  ]
    .filter(Boolean)
    .join("\n");
  const html = `<style>${statusPageStyles}</style>${statusPageFrame({
    top: topBar ? { label: "Pock" } : undefined,
    heading: topBar ? undefined : heading,
    content,
  })}`;
  return (
    <div
      ref={root}
      className={topBar ? "status-page" : "status-page framed"}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
