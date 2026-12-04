import { urls } from "../playwright.config";
import { expect, test } from "./test";

// Safari blocks cookies a framed page sets unless it's the same site as the
// page around it, and it only counts hostnames under a known public suffix
// as one site. On `qa` the packages share `testglobal.net`, so this holds.
// Under dev's `*.poc.localhost` Safari counts each package as its own site,
// so a framed package's sign-in cookie is never stored and its callback
// fails with MissingTransactionError. Moving dev to a real domain would need
// https too (browsers only send `Sec-Fetch-Dest`, which the framing reads,
// to https or localhost), so Safari's framing is checked on `qa` instead.
// If this starts passing, dev has changed: drop the `test.fail`.
test.fail(true, "Safari counts each *.poc.localhost hostname as its own site");

test("a framed package's sign-in cookie is stored", async ({
  page,
  context,
}) => {
  // The worker's Own URL signs in at the top level, then its Bridge frames
  // the Shell, which starts its own sign-in from inside the frame.
  const shellSignIn = page.waitForRequest((request) =>
    request.url().startsWith(`${urls.shell}/auth/login`),
  );
  await page.goto(`${urls.worker}/`);
  await shellSignIn;

  await expect
    .poll(
      async () =>
        (await context.cookies(urls.shell)).map((cookie) => cookie.name),
      { timeout: 3000 },
    )
    .toContain("poc_shell_tx");
});
