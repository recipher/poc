/**
 * Mixes the demo's narration onto its video as an MP4: each clip
 * `time.demo.ts` spoke, at the moment its caption appeared. Run after the
 * demo: `node e2e/demo/narrate.ts`. Needs ffmpeg.
 */
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";

// Another recording: `node e2e/demo/narrate.ts <video> <cues> <output>`.
const demo = "test-results/demo";
function recording() {
  const name = readdirSync(demo).find((n) => n.startsWith("time.demo.ts-"));
  if (!name) throw new Error(`No recording in ${demo}: run the demo first.`);
  return `${demo}/${name}/video.webm`;
}
const video = process.argv[2] ?? recording();
const cuesFile = process.argv[3] ?? `${demo}/cues.json`;
const output = process.argv[4] ?? `${demo}/time-demo.mp4`;

/**
 * The cues, and any stretches to cut from the video (waits for a
 * Notification to arrive, say), in ms from its start. Each cue moves
 * earlier by what's cut before it.
 */
const read = JSON.parse(readFileSync(cuesFile, "utf8")) as
  | { file: string; at: number }[]
  | {
      cues: { file: string; at: number }[];
      cuts: { from: number; to: number }[];
    };
const { cues: rawCues, cuts } = Array.isArray(read)
  ? { cues: read, cuts: [] }
  : read;
const cutBefore = (at: number) =>
  cuts
    .filter(({ from }) => from < at)
    .reduce((sum, { from, to }) => sum + Math.min(to, at) - from, 0);
const cues = rawCues.map(({ file, at }) => ({ file, at: at - cutBefore(at) }));

// The video's kept stretches, joined.
const kept: [number, number | undefined][] = [];
let from = 0;
for (const cut of [...cuts].sort((a, b) => a.from - b.from)) {
  kept.push([from, cut.from]);
  from = cut.to;
}
kept.push([from, undefined]);
const trims = kept.map(
  ([start, end], i) =>
    `[0:v]trim=start=${start / 1000}${end === undefined ? "" : `:end=${end / 1000}`},setpts=PTS-STARTPTS[v${i}]`,
);
const joined = `${kept.map((_, i) => `[v${i}]`).join("")}concat=n=${kept.length}:v=1:a=0[video]`;

const delays = cues.map(
  ({ at }, i) =>
    `[${i + 1}:a]adelay=${Math.max(0, Math.round(at))}:all=1[a${i}]`,
);
const mix = `${cues.map((_, i) => `[a${i}]`).join("")}amix=inputs=${cues.length}:normalize=0:duration=longest[voice]`;

execFileSync(
  "ffmpeg",
  [
    "-y",
    "-loglevel",
    "error",
    "-i",
    video,
    ...cues.flatMap(({ file }) => ["-i", file]),
    "-filter_complex",
    [...trims, joined, ...delays, mix].join(";"),
    "-map",
    "[video]",
    "-map",
    "[voice]",
    "-c:v",
    "libx264",
    "-pix_fmt",
    "yuv420p",
    "-crf",
    "20",
    "-preset",
    "slow",
    "-c:a",
    "aac",
    "-b:a",
    "160k",
    "-movflags",
    "+faststart",
    output,
  ],
  { stdio: "inherit" },
);
console.log(`Wrote ${output}`);
