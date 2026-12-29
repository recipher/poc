// Reading the emails the local Novu sent, from Mailpit's API (ADR 0032):
// Novu's worker sends every email step to Mailpit, in Docker, over SMTP, so
// a test reads what a User was emailed there. Mailpit is shared by the dev
// and e2e organisations, and keeps emails across runs, so filter what it
// gives by subject, or by a link, as for Novu's messages.

import { mailpitUrl } from "../../inbox/novu/keys.ts";

export interface Email {
  subject: string;
  to: string[];
  html: string;
  text: string;
  /** Every link's `href` in its HTML, unescaped, in order. */
  links: string[];
}

async function get<T>(path: string, search: Record<string, string> = {}) {
  const url = new URL(path, mailpitUrl);
  for (const [name, value] of Object.entries(search)) {
    url.searchParams.set(name, value);
  }
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(
      `Mailpit answered ${response.status}: ${await response.text()}`,
    );
  }
  return (await response.json()) as T;
}

function linksIn(html: string): string[] {
  return [...html.matchAll(/href="([^"]*)"/g)].map(([, href]) =>
    href
      .replaceAll("&quot;", '"')
      .replaceAll("&#39;", "'")
      .replaceAll("&lt;", "<")
      .replaceAll("&gt;", ">")
      .replaceAll("&amp;", "&"),
  );
}

export async function emailsTo(address: string): Promise<Email[]> {
  const { messages } = await get<{ messages: { ID: string }[] }>(
    "/api/v1/search",
    { query: `to:"${address}"`, limit: "100" },
  );
  return Promise.all(
    messages.map(async ({ ID }) => {
      const message = await get<{
        Subject: string;
        To: { Address: string }[];
        HTML: string;
        Text: string;
      }>(`/api/v1/message/${ID}`);
      return {
        subject: message.Subject,
        to: message.To.map(({ Address }) => Address),
        html: message.HTML,
        text: message.Text,
        links: linksIn(message.HTML),
      };
    }),
  );
}
