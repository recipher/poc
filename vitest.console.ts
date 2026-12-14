// Fails a test that logs an error or a warning it didn't expect, so the
// noise can't bury a real problem (an unstubbed `fetch`, a React warning).
// Every package's Vitest config lists it in `setupFiles`. A test that
// exercises an error path silences the log and asserts it:
//
//   const error = vi.spyOn(console, "error").mockImplementation(() => {});
//   …
//   expect(error).toHaveBeenCalledWith("Couldn't …", expect.any(Error));
//
// External Apps can't import this, so each keeps a copy in its own
// vitest.setup.ts: keep them the same.
import { format } from "node:util";
import { afterAll, afterEach, beforeEach } from "vitest";

/** What reached the guard since it last looked, each as `console.<level>: …`. */
const logged: string[] = [];

const guard = {
  error: (...data: unknown[]) =>
    logged.push(`console.error: ${format(...data)}`),
  warn: (...data: unknown[]) => logged.push(`console.warn: ${format(...data)}`),
};

// What jsdom can't do (a navigation to another document, say) it reports to
// its own console, not the test's: under jsdom, guard that too. Vitest fails
// the test on an uncaught exception itself.
const { jsdom } = globalThis as {
  jsdom?: {
    virtualConsole: {
      on(event: "jsdomError", listener: (error: JsdomError) => void): void;
    };
  };
};
type JsdomError = Error & { type: string };
jsdom?.virtualConsole.on("jsdomError", (error) => {
  if (error.type !== "unhandled-exception") {
    logged.push(`jsdom: ${error.message}`);
  }
});

/** Puts the guard back, over a spy an earlier test left in place. */
function install() {
  console.error = guard.error;
  console.warn = guard.warn;
}

function check(when: string) {
  if (logged.length === 0) return;
  const messages = logged.splice(0);
  throw new Error(
    `Logged ${when}, unexpectedly. Fix the cause, or, on a path the test means to take, silence the log with vi.spyOn(console, …).mockImplementation and assert it (vitest.console.ts).\n\n${messages.join("\n\n")}`,
  );
}

install();

beforeEach(() => {
  install();
  check(
    "before this test (as the file loaded, in a beforeAll, or after the test before it ended)",
  );
});

afterEach(() => {
  check("during this test");
});

afterAll(() => {
  check("after the file's last test");
});
