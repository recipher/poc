/**
 * Speaks the walkthrough's narration (`script.ts`) into one clip a line,
 * before recording, and writes `test-results/voice/manifest.json`: each
 * line's clip and length, which `time.demo.ts` paces itself by.
 *
 *   node e2e/demo/voice.ts            # OpenAI, if OPENAI_API_KEY is set
 *   DEMO_VOICE=say node e2e/demo/voice.ts   # macOS's Daniel, offline
 *
 * OPENAI_API_KEY comes from the environment, else from `.env.demo`
 * (gitignored). OpenAI's clips are cached by their text, voice and
 * delivery, so a re-run only speaks the lines that changed. Options:
 * DEMO_OPENAI_VOICE (default `coral`), DEMO_OPENAI_MODEL (default
 * `gpt-4o-mini-tts`) and DEMO_TEMPO, how much faster to play it (default
 * 1.2, pitch kept; 1 for as spoken). Needs ffmpeg and ffprobe.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

// A script other than the walkthrough's, and where its manifest goes:
// `node e2e/demo/voice.ts e2e/demo/dev/script.ts test-results/voice/dev.json`.
const scriptPath = process.argv[2] ?? "e2e/demo/script.ts";
const manifestPath = process.argv[3] ?? "test-results/voice/manifest.json";
const { delivery, lines } = (await import(
  new URL(scriptPath, `file://${process.cwd()}/`).href
)) as {
  delivery: string;
  lines: Record<string, { caption: string; narration: string }>;
};

const dir = "test-results/voice";
mkdirSync(dir, { recursive: true });

function apiKey(): string | undefined {
  if (process.env.OPENAI_API_KEY) return process.env.OPENAI_API_KEY;
  if (!existsSync(".env.demo")) return undefined;
  const line = readFileSync(".env.demo", "utf8")
    .split("\n")
    .find((l) => l.startsWith("OPENAI_API_KEY="));
  return line?.slice("OPENAI_API_KEY=".length).trim().replace(/^"|"$/g, "");
}

const key = apiKey();
const provider = process.env.DEMO_VOICE ?? (key ? "openai" : "say");
const model = process.env.DEMO_OPENAI_MODEL ?? "gpt-4o-mini-tts";
const voice =
  provider === "openai" ? (process.env.DEMO_OPENAI_VOICE ?? "coral") : "Daniel";

/** How much faster than spoken to play the narration: DEMO_TEMPO. */
const tempo = Number(process.env.DEMO_TEMPO ?? "1.2");

function lengthOf(file: string): number {
  const seconds = execFileSync("ffprobe", [
    "-v",
    "error",
    "-show_entries",
    "format=duration",
    "-of",
    "csv=p=0",
    file,
  ]).toString();
  return Math.round(Number(seconds) * 1000);
}

async function openai(text: string, file: string) {
  if (!key)
    throw new Error("No OPENAI_API_KEY in the environment or .env.demo");
  const response = await fetch("https://api.openai.com/v1/audio/speech", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      voice,
      input: text,
      instructions: delivery,
      response_format: "wav",
    }),
  });
  if (!response.ok) {
    throw new Error(
      `OpenAI answered ${response.status}: ${await response.text()}`,
    );
  }
  writeFileSync(file, Buffer.from(await response.arrayBuffer()));
}

const manifest: Record<string, { file: string; ms: number }> = {};
let spoken = 0;
for (const [id, { narration }] of Object.entries(lines)) {
  const hash = createHash("sha256")
    .update(JSON.stringify([provider, model, voice, delivery, narration]))
    .digest("hex")
    .slice(0, 12);
  const file = `${dir}/${provider}-${voice}-${id}-${hash}.${provider === "openai" ? "wav" : "aiff"}`;
  if (!existsSync(file)) {
    if (provider === "openai") await openai(narration, file);
    else execFileSync("say", ["-v", voice, "-o", file, narration]);
    spoken++;
  }
  // Sped up without changing pitch; the unhurried original stays cached.
  const fast = tempo === 1 ? file : file.replace(/(\.\w+)$/, `-x${tempo}$1`);
  if (!existsSync(fast)) {
    execFileSync("ffmpeg", [
      "-v",
      "error",
      "-y",
      "-i",
      file,
      "-filter:a",
      `atempo=${tempo}`,
      fast,
    ]);
  }
  manifest[id] = { file: fast, ms: lengthOf(fast) };
}
writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));

const total = Object.values(manifest).reduce((sum, { ms }) => sum + ms, 0);
console.log(
  `${provider} ${voice}: ${Object.keys(manifest).length} lines, ${spoken} spoken now, ${Math.round(total / 1000)} s of narration.`,
);
