import { CheckIcon, ClipboardDocumentIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import type { Element, Text } from "hast";
import type {
  Link as LinkNode,
  Paragraph,
  PhrasingContent,
  Root,
  RootContent,
} from "mdast";
import { useContext, useEffect, useState } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

import { AllowedLinks } from "./allowed-links.ts";
import { ShellLink } from "./shell-link.tsx";

/**
 * Lazy-loaded safe Markdown renderer (kept out of the Shell's first-load
 * bundle via `reply-text.tsx`), styled to follow the theme (ADR 0007).
 *
 * Security boundaries: no `rehype-raw` (raw HTML renders as text), images
 * render as alt-text links so nothing loads remotely, and links only activate
 * for server-allowed Shell paths (`AllowedLinks`) so untrusted record text
 * can't redirect the User elsewhere.
 */
export default function Markdown({
  text,
  streaming,
}: {
  text: string;
  streaming: boolean;
}) {
  const allowed = useContext(AllowedLinks);
  return (
    <ReactMarkdown
      remarkPlugins={[
        remarkGfm,
        remarkFootnotesAsText,
        [remarkAllowedAddresses, { allowed, streaming }],
      ]}
      urlTransform={safeUrl}
      components={components}
    >
      {text}
    </ReactMarkdown>
  );
}

function safeUrl(url: string): string | undefined {
  if (url.startsWith("/") && !url.startsWith("//")) return url;
  return /^https?:/i.test(url) ? url : undefined;
}

function shellPath(href: string): string | undefined {
  if (href.startsWith("/") && !href.startsWith("//")) return href;
  if (!/^https?:/i.test(href) || !URL.canParse(href)) return undefined;
  const url = new URL(href);
  return url.origin === window.location.origin
    ? `${url.pathname}${url.search}${url.hash}`
    : undefined;
}

function ReplyLink({
  href,
  children,
}: {
  href: string | undefined;
  children: React.ReactNode;
}) {
  const allowed = useContext(AllowedLinks);
  const path = href ? shellPath(href) : undefined;
  // Not one the server allows: its label, as the text around it.
  if (path === undefined || !allowed.includes(path)) return children;
  return <ShellLink to={path}>{children}</ShellLink>;
}

const heading = "text-sm font-semibold";

const components: Components = {
  p: ({ children }) => <p>{children}</p>,
  h1: ({ children }) => <h3 className={heading}>{children}</h3>,
  h2: ({ children }) => <h3 className={heading}>{children}</h3>,
  h3: ({ children }) => <h3 className={heading}>{children}</h3>,
  h4: ({ children }) => <h4 className={heading}>{children}</h4>,
  h5: ({ children }) => <h5 className={heading}>{children}</h5>,
  h6: ({ children }) => <h6 className={heading}>{children}</h6>,
  ul: ({ children }) => <ul className="list-disc pl-5">{children}</ul>,
  ol: ({ children }) => <ol className="list-decimal pl-5">{children}</ol>,
  li: ({ children }) => <li className="mt-1">{children}</li>,
  blockquote: ({ children }) => (
    <blockquote className="border-l-2 pl-3 text-muted-foreground">
      {children}
    </blockquote>
  ),
  hr: () => <hr className="border-border" />,
  a: ({ href, children }) => <ReplyLink href={href}>{children}</ReplyLink>,
  img: ({ src, alt }) => (
    <ReplyLink href={typeof src === "string" ? src : undefined}>
      {alt}
    </ReplyLink>
  ),
  code: ({ children }) => (
    <code className="rounded bg-muted px-1 py-0.5 font-mono text-[0.85em]">
      {children}
    </code>
  ),
  pre: ({ node }) => <CodeBlock code={node?.children[0] as Element} />,
  table: ({ children }) => (
    <div className="overflow-x-auto">
      {/* eslint-disable-next-line poc/no-raw-table -- A reply's Markdown: its tables are smaller and ruled, unlike an App's. */}
      <table className="w-max min-w-full border-collapse text-left text-xs">
        {children}
      </table>
    </div>
  ),
  th: ({ children }) => (
    <th className="border px-2 py-1 font-semibold">{children}</th>
  ),
  td: ({ children }) => <td className="border px-2 py-1">{children}</td>,
};

function CodeBlock({ code }: { code: Element | undefined }) {
  const text = (code?.children ?? [])
    .map((child) => (child as Text).value ?? "")
    .join("")
    .replace(/\n$/, "");
  const classes = code?.properties.className;
  const language = (Array.isArray(classes) ? classes : [])
    .map(String)
    .find((name) => name.startsWith("language-"))
    ?.slice("language-".length);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  return (
    <div className="overflow-hidden rounded-md border bg-muted">
      <div className="flex h-7 items-center justify-between border-b pr-1 pl-2 text-[11px] text-muted-foreground">
        <span>{language}</span>
        <Button
          variant="ghost"
          size="icon-xs"
          className="cursor-pointer"
          aria-label={copied ? "Copied" : "Copy"}
          onClick={() =>
            void navigator.clipboard.writeText(text).then(() => setCopied(true))
          }
        >
          {copied ? (
            <CheckIcon className="size-4" />
          ) : (
            <ClipboardDocumentIcon className="size-4" />
          )}
        </Button>
      </div>
      <pre className="overflow-x-auto p-2 font-mono text-xs">
        <code>{text}</code>
      </pre>
    </div>
  );
}

/**
 * Footnotes back to the text they were written as: a reference as
 * `[^1]`, a definition as a paragraph starting `[^1]: `.
 */
function remarkFootnotesAsText() {
  return (tree: Root) => walk(tree);
}

function definitionAsText(node: RootContent): RootContent[] {
  if (node.type !== "footnoteDefinition") return [node];
  const marker: PhrasingContent = {
    type: "text",
    value: `[^${node.label ?? node.identifier}]: `,
  };
  const [first, ...rest] = node.children;
  if (first?.type === "paragraph") {
    return [
      { ...first, children: [marker, ...first.children] } satisfies Paragraph,
      ...rest,
    ];
  }
  return [{ type: "paragraph", children: [marker] }, ...node.children];
}

function walk(node: { children?: unknown[] }) {
  if (!node.children) return;
  node.children = (node.children as RootContent[]).flatMap((child) => {
    if (child.type === "footnoteReference") {
      const text: RootContent = {
        type: "text",
        value: `[^${child.label ?? child.identifier}]`,
      };
      return [text];
    }
    const kept = definitionAsText(child);
    for (const each of kept) walk(each as { children?: unknown[] });
    return kept;
  });
}

const addressWords = /[A-Za-z0-9\-._~:/?#[\]@!$&'()*+,;=%]+/g;

const opening = /^[([']*/;

const closing = /^[.,;:!?)\]']*$/;

const untouched = new Set([
  "code",
  "definition",
  "html",
  "image",
  "imageReference",
  "link",
  "linkReference",
]);

/**
 * Linkifies bare or inline-code allowed addresses while avoiding partial
 * matches (e.g. `/worker` inside `/worker/workers/42`), code blocks, links,
 * and trailing unfinished words during streaming.
 */
function remarkAllowedAddresses({
  allowed,
  streaming,
}: {
  allowed: readonly string[];
  streaming: boolean;
}) {
  // Shell paths only, as `shellPath` reads them, the longest first.
  const addresses = allowed
    .filter((address) => shellPath(address) === address)
    .sort((a, b) => b.length - a.length);
  const link = (url: string, label: PhrasingContent): LinkNode => ({
    type: "link",
    url,
    children: [label],
  });

  function addressIn(
    word: string,
  ): { at: number; address: string } | undefined {
    const at = opening.exec(word)![0].length;
    const address = addresses.find(
      (each) =>
        word.startsWith(each, at) && closing.test(word.slice(at + each.length)),
    );
    return address === undefined ? undefined : { at, address };
  }

  function linked(value: string, unfinished: boolean): PhrasingContent[] {
    const parts: PhrasingContent[] = [];
    let from = 0;
    for (const { 0: word, index } of value.matchAll(addressWords)) {
      if (unfinished && index + word.length === value.length) break;
      const found = addressIn(word);
      if (!found) continue;
      const start = index + found.at;
      if (start > from) {
        parts.push({ type: "text", value: value.slice(from, start) });
      }
      parts.push(link(found.address, { type: "text", value: found.address }));
      from = start + found.address.length;
    }
    if (parts.length === 0) return [];
    if (from < value.length) {
      parts.push({ type: "text", value: value.slice(from) });
    }
    return parts;
  }

  return (tree: Root, file: { value: unknown }) => {
    const end = streaming ? String(file.value).length : undefined;
    const visit = (node: { children?: unknown[] }) => {
      if (!node.children) return;
      node.children = (node.children as RootContent[]).flatMap((child) => {
        if (child.type === "text" && child.value.includes("/")) {
          const unfinished =
            end !== undefined && child.position?.end.offset === end;
          const parts = linked(child.value, unfinished);
          return parts.length > 0 ? parts : [child];
        }
        if (child.type === "inlineCode" && addresses.includes(child.value)) {
          return [link(child.value, child)];
        }
        if (!untouched.has(child.type)) {
          visit(child as { children?: unknown[] });
        }
        return [child];
      });
    };
    if (addresses.length > 0) visit(tree);
  };
}
