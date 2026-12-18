import { CheckIcon, ClipboardDocumentIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import type { Element, Text } from "hast";
import type { Paragraph, PhrasingContent, Root, RootContent } from "mdast";
import { useContext, useEffect, useState } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import { Link } from "react-router";
import remarkGfm from "remark-gfm";

import { AllowedLinks } from "./allowed-links.ts";
import { BridgedShellUrl } from "./bridged-shell-url.ts";

/**
 * A reply's Markdown, rendered as a safe, fixed subset: paragraphs, bold,
 * italic, strikethrough, lists, headings, blockquotes, inline code, code
 * blocks, links and tables (`remark-gfm`). Lazy-loaded, so it isn't in the
 * Shell's first-load bundle (`reply-text.tsx` loads it).
 *
 * - Raw HTML shows as text: there's no `rehype-raw`, and `react-markdown`
 *   turns raw nodes into text.
 * - An image becomes a link labelled with its alt text, so nothing loads.
 * - A link is a link only where the server allows its address
 *   (`AllowedLinks`): a link a Tool returned in this Conversation, the root
 *   of an App in the User's navigation, or a Location they wrote from. Any
 *   other, and every link to another site or `mailto` address, shows its
 *   label as ordinary text: no address, no styling, no notice. So text
 *   inside a record can't send the User anywhere nobody offered them.
 * - Footnotes, which `remark-gfm` would render, show as the text they were
 *   written as. Math and diagrams were never supported.
 *
 * An allowed link navigates in place with React Router, so the panel stays
 * open; in a Bridged Shell (`BridgedShellUrl`) it leaves the Bridge for its
 * Shell URL instead. The components are styled by hand to follow the theme (ADR 0007).
 */
export default function Markdown({ text }: { text: string }) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm, remarkFootnotesAsText]}
      urlTransform={safeUrl}
      components={components}
    >
      {text}
    </ReactMarkdown>
  );
}

/** Only a URL that could be the Shell's gets as far as {@link ReplyLink}. */
function safeUrl(url: string): string | undefined {
  if (url.startsWith("/") && !url.startsWith("//")) return url;
  return /^https?:/i.test(url) ? url : undefined;
}

/** A Shell URL's path, search and hash, or nothing for another site's. */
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
  const bridgedShellUrl = useContext(BridgedShellUrl);
  const allowed = useContext(AllowedLinks);
  const className = "font-medium text-primary underline underline-offset-2";
  const path = href ? shellPath(href) : undefined;
  // Not one the server allows: its label, as the text around it.
  if (path === undefined || !allowed.includes(path)) return children;
  if (bridgedShellUrl) {
    // In a Bridge, leave its frame for the Shell URL, as ShellLayout's App
    // links do.
    return (
      <a
        href={new URL(path, bridgedShellUrl).href}
        target="_top"
        className={className}
      >
        {children}
      </a>
    );
  }
  // Link leaves modified clicks to the browser.
  return (
    <Link to={path} className={className}>
      {children}
    </Link>
  );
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

/**
 * A fenced code block: monospace, unhighlighted, scrolling sideways, with
 * its fence's language and Copy.
 */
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
