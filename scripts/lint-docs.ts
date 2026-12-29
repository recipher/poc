import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));

const apps =
  "Shell|Time|Track|Files|Holidays|Entities|Worker|Access|Account|Assistant|Home|Inbox|Notifications|Service|Settings";

const ticketPattern = new RegExp(
  `(?<![\\w&/#])#\\d+\\b|\\b(?:${apps}) v\\d+\\b`,
);
const futurePattern =
  /\bfor now\b|(?<!\bnot )\byet\b[^.]*\bwill\b|\bwill once\b|\bso far\b|\b(?:later|future|next|upcoming) (?:ticket|spec|release|slice|PR)s?\b/i;

export const maxReadmeLines = 250;

const generatedReadmes = new Set([
  "packages/ui/src/flags/README.md",
  "packages/ui/src/regions/README.md",
]);

const skippedDirs = new Set([
  ".git",
  ".next",
  ".open-next",
  ".react-router",
  ".sst",
  "build",
  "coverage",
  "node_modules",
  "vendor",
]);

export interface Finding {
  file: string;
  line: number;
  rule:
    | "cite-the-adr"
    | "describe-whats-there"
    | "straight-quotes"
    | "broken-link"
    | "readme-max-lines";
  message: string;
}

export function slugifyHeading(heading: string): string {
  return heading
    .toLowerCase()
    .replace(/[`*_~]/g, "")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-");
}

export function headingAnchors(markdown: string): Set<string> {
  const counts = new Map<string, number>();
  const anchors = new Set<string>();
  let inFence = false;
  for (const line of markdown.split("\n")) {
    if (/^\s*```/.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const match = line.match(/^#{1,6}\s+(.+?)\s*$/);
    if (!match) continue;
    const base = slugifyHeading(match[1]);
    const seen = counts.get(base) ?? 0;
    anchors.add(seen === 0 ? base : `${base}-${seen}`);
    counts.set(base, seen + 1);
  }
  return anchors;
}

/** Strips fenced code blocks, inline code, HTML comments and link URLs, keeping line count. */
function proseLines(markdown: string): string[] {
  const lines = markdown.split("\n");
  let inFence = false;
  return lines.map((line) => {
    if (/^\s*```/.test(line)) {
      inFence = !inFence;
      return "";
    }
    if (inFence) return "";
    return line
      .replace(/<!--[\s\S]*?-->/g, "")
      .replace(/`[^`\n]+`/g, "")
      .replace(/\[([^\]]*)\]\([^)]+\)/g, "$1");
  });
}

function disabledRulesOnLine(lines: string[], index: number): Set<string> {
  const prev = lines[index - 1] ?? "";
  const match = prev.match(
    /<!--\s*lint-docs-disable-next-line\s+([a-z0-9-,\s]+?)(?:\s*:.*)?-->/i,
  );
  if (!match) return new Set();
  return new Set(
    match[1]
      .split(",")
      .map((rule) => rule.trim())
      .filter(Boolean),
  );
}

export function lintReadmeContent(
  file: string,
  markdown: string,
  options: { maxLines?: number } = {},
): Finding[] {
  const findings: Finding[] = [];
  const rawLines = markdown.split("\n");
  const limit = options.maxLines ?? maxReadmeLines;
  if (rawLines.length > limit) {
    findings.push({
      file,
      line: 1,
      rule: "readme-max-lines",
      message: `README has ${rawLines.length} lines (limit ${limit}). Keep routes, columns, exports and UI walkthroughs in the code.`,
    });
  }

  const prose = proseLines(markdown);
  for (let i = 0; i < prose.length; i++) {
    const line = prose[i];
    if (!line) continue;
    const disabled = disabledRulesOnLine(rawLines, i);
    if (!disabled.has("cite-the-adr") && ticketPattern.test(line)) {
      findings.push({
        file,
        line: i + 1,
        rule: "cite-the-adr",
        message:
          "Cite the ADR, not the ticket. If the ticket holds discussion recorded nowhere else, add `<!-- lint-docs-disable-next-line cite-the-adr: <reason> -->` above.",
      });
    }
    if (!disabled.has("describe-whats-there") && futurePattern.test(line)) {
      findings.push({
        file,
        line: i + 1,
        rule: "describe-whats-there",
        message:
          "Docs describe what’s there: another ticket’s work makes this stale.",
      });
    }
    if (!disabled.has("straight-quotes") && /['"]/.test(line)) {
      findings.push({
        file,
        line: i + 1,
        rule: "straight-quotes",
        message: "Use typographic quotes (’ and “ ”) in Markdown prose.",
      });
    }
  }
  return findings;
}

function collectMarkdownFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (skippedDirs.has(entry.name)) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === ".claude" || entry.name === ".agents") continue;
      collectMarkdownFiles(full, out);
    } else if (entry.name.endsWith(".md")) {
      out.push(relative(root, full).replace(/\\/g, "/"));
    }
  }
  return out;
}

export function lintRepoDocs(baseDir = root): Finding[] {
  const allMd = collectMarkdownFiles(baseDir).sort();
  const readmes = new Set(
    allMd.filter(
      (file) =>
        (file === "README.md" || file.endsWith("/README.md")) &&
        !generatedReadmes.has(file),
    ),
  );

  const findings: Finding[] = [];
  const anchorCache = new Map<string, Set<string>>();

  const anchorsFor = (absPath: string): Set<string> => {
    let cached = anchorCache.get(absPath);
    if (!cached) {
      cached = headingAnchors(readFileSync(absPath, "utf8"));
      anchorCache.set(absPath, cached);
    }
    return cached;
  };

  for (const file of readmes) {
    const content = readFileSync(join(baseDir, file), "utf8");
    findings.push(...lintReadmeContent(file, content));
  }

  for (const file of allMd) {
    const abs = join(baseDir, file);
    const lines = readFileSync(abs, "utf8").split("\n");
    let inFence = false;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (/^\s*```/.test(line)) {
        inFence = !inFence;
        continue;
      }
      if (inFence) continue;
      const withoutInlineCode = line.replace(/`[^`\n]+`/g, "");
      const linkRe = /\[[^\]]*\]\(([^)]+)\)/g;
      let match: RegExpExecArray | null;
      while ((match = linkRe.exec(withoutInlineCode)) !== null) {
        const target = match[1].trim();
        if (/^(https?:|mailto:|tel:)/.test(target)) continue;
        const [targetPath, anchor] = target.split("#");
        const resolved = targetPath ? resolve(dirname(abs), targetPath) : abs;
        const relResolved = relative(baseDir, resolved).replace(/\\/g, "/");
        if (!readmes.has(file) && !readmes.has(relResolved)) continue;
        if (!existsSync(resolved)) {
          findings.push({
            file,
            line: i + 1,
            rule: "broken-link",
            message: `Link target not found: ${target}`,
          });
        } else if (
          anchor &&
          statSync(resolved).isFile() &&
          resolved.endsWith(".md") &&
          !anchorsFor(resolved).has(anchor)
        ) {
          findings.push({
            file,
            line: i + 1,
            rule: "broken-link",
            message: `Heading anchor #${anchor} not found in ${relResolved}`,
          });
        }
      }
    }
  }

  return findings;
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const findings = lintRepoDocs();
  if (findings.length > 0) {
    for (const f of findings) {
      console.error(`${f.file}:${f.line} [${f.rule}] ${f.message}`);
    }
    process.exit(1);
  }
}
