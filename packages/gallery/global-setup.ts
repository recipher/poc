/**
 * Builds and serves the gallery on this machine, and starts Chromium in
 * Playwright's Docker image, whose fonts and libraries are the same on a Mac
 * and on GitHub's runners. Each run takes free ports, so runs from several
 * checkouts don't meet.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname } from "node:path";
import { setTimeout } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { build, preview } from "vite";

const require = createRequire(import.meta.url);

function docker(...args: string[]) {
  return execFileSync("docker", args, {
    encoding: "utf8",
    // Shows the image's download, the first time.
    stdio: ["ignore", "pipe", "inherit"],
  }).trim();
}

async function startBrowser() {
  // The image holds the browsers but not Playwright itself, so it's lent ours.
  const manifest = require.resolve("playwright-core/package.json", {
    paths: [dirname(require.resolve("@playwright/test/package.json"))],
  });
  const { version } = JSON.parse(readFileSync(manifest, "utf8")) as {
    version: string;
  };
  const container = docker(
    ...["run", "--detach", "--rm", "--init", "--ipc=host"],
    ...["--publish", "127.0.0.1::3000"],
    ...["--volume", `${dirname(manifest)}:/playwright-core:ro`],
    `mcr.microsoft.com/playwright:v${version}-noble`,
    ...["node", "/playwright-core/cli.js", "run-server"],
    ...["--host", "0.0.0.0", "--port", "3000"],
  );
  const stop = () => docker("stop", "--time", "1", container);
  try {
    const address = docker("port", container, "3000/tcp");
    const deadline = Date.now() + 30_000;
    while (!(await answers(`http://${address}`))) {
      if (Date.now() > deadline)
        throw new Error("Playwright’s browser server didn’t start in 30 s.");
      await setTimeout(100);
    }
    return { url: `ws://${address}/`, stop };
  } catch (error) {
    stop();
    throw error;
  }
}

async function answers(url: string) {
  try {
    await fetch(url);
    return true;
  } catch {
    return false;
  }
}

export default async function setup() {
  const root = fileURLToPath(new URL(".", import.meta.url));
  // Built, as the dev server can reload a page when it finds a dependency.
  await build({ root, logLevel: "error" });
  const server = await preview({
    root,
    // Any free port: without one, preview takes 4173 or, as `strictPort` is
    // set for the dev server, fails.
    preview: { host: "127.0.0.1", port: 0 },
  });
  const browser = await startBrowser();

  process.env.GALLERY_URL = new URL(
    "stage.html",
    server.resolvedUrls!.local[0],
  ).href;
  process.env.GALLERY_BROWSER = browser.url;

  return async () => {
    browser.stop();
    await server.close();
  };
}
