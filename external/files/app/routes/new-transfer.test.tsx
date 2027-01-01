import { testDb } from "@poc/db/testing";
import { administratorGrants, type Grants } from "@poc/fga/testing";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  seededPayrollProviders,
  seededWorkers,
} from "../../db/seeded-copies.ts";
import type { DB } from "../../db/types.ts";
import { receive } from "../data/receive.server";
import { uploadsPath } from "../lib/upload";
import { reviewPath } from "../lib/use-review";
import { administratorIn, memberGrants, oliver } from "../test/data";
import { workerEvent, workerRecord } from "../test/events";
import { madeUp, sample } from "../test/made-up";
import {
  contextOf,
  location,
  type RenderOptions,
  renderAt,
} from "../test/render";
import { declared, testStorage, type TestStorage } from "../test/storage";
import { action as reviewAction } from "./transfer-review";
import { action as uploadsAction } from "./transfer-uploads";

const db = await testDb<DB>();
const bucket = await testStorage();

function serve(options: Partial<RenderOptions> = {}) {
  const asked: Record<string, number> = { [uploadsPath]: 0, [reviewPath]: 0 };
  vi.stubGlobal("fetch", async (path: string, init: RequestInit) => {
    asked[path]! += 1;
    const action = path === reviewPath ? reviewAction : uploadsAction;
    try {
      return await action({
        request: new Request(`http://localhost:3000${path}`, init),
        context: contextOf({ db, storage: bucket, ...options }),
      } as never);
    } catch {
      return new Response(null, { status: 503 });
    }
  });
  return asked;
}

beforeEach(() => {
  serve();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const file = (
  name: string,
  contents: string | Uint8Array<ArrayBuffer> = madeUp(name),
) => new File([contents], name);

const add = (...files: File[]) =>
  fireEvent.change(screen.getByLabelText("Files"), { target: { files } });

const enabled = (label: string) =>
  waitFor(() => {
    const picker = screen.getByRole("combobox", { name: label });
    expect(picker).toBeEnabled();
    return picker;
  });

async function pick(label: string, option: string | RegExp) {
  fireEvent.click(await enabled(label));
  fireEvent.click(await screen.findByRole("option", { name: option }));
}

async function kind(name: string, option: string) {
  fireEvent.keyDown(screen.getByRole("combobox", { name: `What ${name} is` }), {
    key: "Enter",
  });
  fireEvent.click(await screen.findByRole("option", { name: option }));
}

const button = (name: string | RegExp) => screen.getByRole("button", { name });

async function press(name: string) {
  await waitFor(() => expect(button(name)).toBeEnabled());
  fireEvent.click(button(name));
}

const whoTo = () => screen.getByRole("radiogroup", { name: "Who to" });

const send = () => button("Send to Oliver Bennett");

const person = (name: RegExp) => screen.findByRole("radio", { name });

async function opened(storage = bucket, shellOrigin?: string) {
  renderAt("/transfers/new", {
    db,
    storage,
    ...(shellOrigin && { shellOrigin }),
  });
  await screen.findByRole("form", { name: "Send files" });
  await pick("Legal Entity", "Acme Construction Ltd");
  fireEvent.click(await person(/^Oliver Bennett/));
}

const titled = (value: string) =>
  fireEvent.change(screen.getByLabelText("Title"), { target: { value } });

async function choosingFiles(storage?: TestStorage, shellOrigin?: string) {
  await opened(storage, shellOrigin);
  await press("Next");
  await screen.findByRole("heading", { name: "What are you sending?" });
  titled("November pay");
}

async function reviewing(storage?: TestStorage) {
  await choosingFiles(storage);
  add(file("payslip.pdf"));
  await kind("payslip.pdf", "Payslip");
  await press("Next");
  await screen.findByRole("heading", { name: "Is this right?" });
  await waitFor(() => expect(send()).toBeEnabled());
}

describe("whom the send form offers", () => {
  it("is only who is Connected, each told apart, with nobody chosen", async () => {
    renderAt("/transfers/new", { db, storage: bucket });
    await screen.findByRole("form", { name: "Send files" });

    expect(screen.queryByRole("radio")).toBeNull();
    await pick("Legal Entity", "Recipher Ltd");
    await person(/^Callum Reid/);

    const offered = screen.getAllByRole("radio");
    expect(offered.map((each) => each.closest("label")!.textContent)).toEqual([
      "Brightside HomesAccount · tomhughes@recipher.co.uk · United States",
      "Callum ReidWorker · callumreid@recipher.co.uk · Brightside Homes · United Kingdom",
      "Northgate Payroll ServicesPayroll provider · United Kingdom",
      "Recipher PayrollPayroll provider · United Kingdom",
    ]);
    for (const each of offered) expect(each).not.toBeChecked();
    fireEvent.click(button("Next"));
    expect(whoTo()).toHaveAccessibleDescription("Choose who to send to");
  });

  it("is found by name or email, and never hides the one chosen", async () => {
    await opened();
    fireEvent.change(screen.getByRole("searchbox", { name: /^Who to/ }), {
      target: { value: "PRIYASHAH@" },
    });

    expect(screen.getAllByRole("radio")).toEqual([
      await person(/^Acme Construction/),
      await person(/^Oliver Bennett/),
    ]);
    expect(await person(/^Oliver Bennett/)).toBeChecked();
  });

  it("forgets the choice with its Legal Entity", async () => {
    await opened();
    await waitFor(() => expect(button("Next")).toBeEnabled());
    await pick("Legal Entity", "Recipher Ltd");

    await person(/^Callum Reid/);
    for (const each of screen.getAllByRole("radio")) {
      expect(each).not.toBeChecked();
    }
  });

  it("goes by one of the sender's teams for someone with no Legal Entity", async () => {
    renderAt("/transfers/new", { db, storage: bucket });
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Send to a Worker or Account with no Legal Entity",
      }),
    );
    fireEvent.click(await person(/^Hannah Price/));
    expect(screen.queryByRole("radio", { name: /^Oliver/ })).toBeNull();
    // Whose team is never assumed.
    fireEvent.click(button("Next"));
    expect(
      screen.getByRole("combobox", { name: "Your Operations team" }),
    ).toHaveAccessibleDescription("Choose an Operations team");
    await pick("Your Operations team", "UK Payroll Team");
    await press("Next");
    titled("Your contract");
    add(file("contract.pdf"));
    await kind("contract.pdf", "Contract");
    await press("Next");

    expect(
      await screen.findByText("About no Legal Entity, from UK Payroll Team"),
    ).toBeVisible();
    await press("Send to Hannah Price");
    expect(await screen.findByText("We’re checking these files")).toBeVisible();
    expect(screen.getByText("UK Payroll Team")).toBeVisible();
  });

  it("isn't there for an Administrator in no team", async () => {
    renderAt("/transfers/new", {
      db,
      storage: bucket,
      grants: administratorGrants(),
    });

    expect(
      await screen.findByText("Only members of a Payroll team can send files"),
    ).toBeVisible();
  });
});

describe("checking whom it's to", () => {
  it("says before any file is chosen that nobody there can open one", async () => {
    const provider = seededPayrollProviders.find(
      ({ name }) => name === "Northgate Payroll Services",
    )!.id;
    serve({ openers: { [`payroll_provider:${provider}`]: [] } });
    await opened();
    fireEvent.click(await person(/^Northgate/));

    expect(await screen.findByText("You can’t send to them")).toBeVisible();
    expect(screen.getByText(/^Nobody there can open files yet/)).toBeVisible();
    await press("Next");
    expect(whoTo()).toHaveAccessibleDescription(
      "Choose someone you can send to",
    );
  });

  describe("a Payroll provider with no Overseas basis", () => {
    async function choosing(grants: Grants) {
      const options = { grants, openers: {} };
      serve(options);
      renderAt("/transfers/new", {
        db,
        storage: bucket,
        shellOrigin: "https://shell.example",
        ...options,
      });
      await screen.findByRole("form", { name: "Send files" });
      await pick("Legal Entity", "Recipher B.V.");
      fireEvent.click(await person(/^Recipher Payroll NL/));
      expect(await screen.findByText("You can’t send to them")).toBeVisible();
      expect(
        screen.getByText(/no Overseas basis.*An Administrator can record one/),
      ).toBeVisible();
      await press("Next");
      expect(whoTo()).toBeVisible();
    }
    const record = { name: "Record an Overseas basis" };

    it("is refused, saying an Administrator can record one", async () => {
      await choosing(memberGrants("Netherlands Payroll Team"));

      expect(screen.queryByRole("link", record)).toBeNull();
    });

    it("has a link to do so for an Administrator", async () => {
      await choosing(administratorIn("Netherlands Payroll Team"));

      const { id } = seededPayrollProviders.find(
        ({ name }) => name === "Recipher Payroll NL",
      )!;
      expect(screen.getByRole("link", record)).toHaveAttribute(
        "href",
        `https://shell.example/entities/providers/${id}/overseas-basis`,
      );
    });
  });

  it("warns of a first send", async () => {
    await opened();
    fireEvent.click(await person(/^Acme Construction/));

    expect(
      await screen.findByText(
        "We’ve never sent Acme Construction anything before. Check it’s who you mean.",
      ),
    ).toBeVisible();
    expect(button("Next")).toBeEnabled();
  });

  it("can be tried again when Files doesn't answer", async () => {
    serve({ unavailable: true });
    await opened();
    expect(await screen.findByText("Files couldn’t check this")).toBeVisible();
    expect(button("Next")).toBeDisabled();

    serve();
    fireEvent.click(button("Try again"));
    await waitFor(() => expect(button("Next")).toBeEnabled());
  });
});

describe("the files step", () => {
  it("goes no further until each part is there", async () => {
    await choosingFiles();
    titled(" ");
    await press("Next");
    const choose = button(/^Choose files/);
    expect(choose).toHaveAccessibleDescription(/Choose at least one file$/);
    expect(choose).toHaveFocus();
    expect(screen.getByLabelText("Title")).toHaveAccessibleDescription(
      "Enter a title",
    );
    titled("November pay");

    add(file("payslip.pdf"));
    await press("Next");
    await waitFor(() =>
      expect(
        screen.getByRole("combobox", { name: "What payslip.pdf is" }),
      ).toHaveAccessibleDescription("Choose what each file is"),
    );
    expect(screen.queryByText(/^Available until/)).toBeNull();
    await kind("payslip.pdf", "Payslip");
    expect(screen.getByText(/^Available until/)).toBeVisible();
    await press("Next");
    expect(
      await screen.findByRole("heading", { name: "Is this right?" }),
    ).toBeVisible();
  });

  it("says at once which files can't be sent, until they're removed", async () => {
    await choosingFiles();
    add(file("payslip.pdf"), file("macro.xlsm"));
    await press("Next");
    await waitFor(() =>
      expect(
        screen.getByRole("combobox", { name: "What payslip.pdf is" }),
      ).toHaveAccessibleDescription(
        "Remove each file that can’t be sent, and choose what the others are",
      ),
    );
    expect(
      screen.getByRole("combobox", { name: "What macro.xlsm is" }),
    ).not.toBeInvalid();
    await kind("payslip.pdf", "Payslip");

    const row = screen.getByText("macro.xlsm").closest("li")!;
    expect(
      within(row).getByText(/Files doesn’t take this format/),
    ).toBeVisible();
    await press("Next");
    expect(button(/^Choose files/)).toHaveAccessibleDescription(
      /Remove each file that can’t be sent$/,
    );

    fireEvent.click(button("Remove macro.xlsm"));
    await press("Next");
    await screen.findByRole("heading", { name: "Is this right?" });
  });

  it("says to remove passwords, and which files have one, before uploading", async () => {
    const asked = serve();
    await choosingFiles();
    expect(button(/^Choose files/)).toHaveAccessibleDescription(
      /^Remove any passwords first/,
    );
    add(
      file("payslip.pdf", sample("protected.pdf")),
      file("rates.xlsx", sample("protected.xlsx")),
      file("photo.jpg", sample("valid.png")),
      file("good.xlsx", sample("valid.xlsx")),
    );

    const row = (name: string) => screen.getByText(name).closest("li")!;
    for (const name of ["payslip.pdf", "rates.xlsx"]) {
      expect(
        await within(row(name)).findByText(/^It has a password/),
      ).toBeVisible();
    }
    expect(
      await within(row("photo.jpg")).findByText(
        /^It isn’t the kind of file its name says/,
      ),
    ).toBeVisible();
    expect(await within(row("good.xlsx")).findByText("5 KB")).toBeVisible();
    expect(asked[uploadsPath]).toBe(0);
  });

  it("lets through a file it can't read, for Files to check", async () => {
    await choosingFiles();
    const moved = file("payslip.pdf");
    vi.spyOn(moved, "slice").mockImplementation(() => {
      throw new Error("Moved");
    });
    add(moved);
    await kind("payslip.pdf", "Payslip");

    await waitFor(() => expect(button("Next")).toBeEnabled());
  });

  it("takes no more than 20 files", async () => {
    await choosingFiles();
    add(...Array.from({ length: 21 }, (_, i) => file(`${i}.pdf`)));

    expect(
      screen.getByText("A Transfer holds up to 20 files. Remove 1."),
    ).toBeVisible();
  });

  it("offers a Worker's files no payroll kind, even one picked for someone else", async () => {
    await opened();
    fireEvent.click(await person(/^Acme Construction/));
    await press("Next");
    titled("Inputs");
    add(file("inputs.csv"));
    await kind("inputs.csv", "Payroll input");

    fireEvent.click(button("Back"));
    fireEvent.click(await person(/^Oliver Bennett/));
    await press("Next");

    const picker = screen.getByRole("combobox", { name: "What inputs.csv is" });
    expect(picker).toHaveTextContent("What is it?");
    await press("Next");
    await waitFor(() =>
      expect(picker).toHaveAccessibleDescription("Choose what each file is"),
    );
    fireEvent.keyDown(picker, { key: "Enter" });
    expect(
      (await screen.findAllByRole("option")).map(
        ({ textContent }) => textContent,
      ),
    ).toEqual([
      "Payslip",
      "Contract",
      "Identity document",
      "Bank details",
      "Other",
    ]);
  });
});

describe("the review", () => {
  it("shows the recipient, who can open it and each file, and names them on the button", async () => {
    await reviewing();

    const to = screen.getByRole("region", { name: "Sending to" });
    expect(to).toHaveTextContent("Oliver Bennett");
    expect(to).toHaveTextContent(
      "Worker · oliverbennett@recipher.co.uk · Acme Construction · United Kingdom",
    );
    expect(to).toHaveTextContent("About Acme Construction Ltd");
    expect(
      screen.getByRole("region", { name: "1 person can open it" }),
    ).toHaveTextContent("Oliver Bennett oliverbennett@recipher.co.uk · Worker");
    const files = screen.getByRole("region", { name: /^1 file, available/ });
    expect(files).toHaveTextContent("payslip.pdf");
    expect(files).toHaveTextContent("Payslip · 1 KB");
    expect(send()).toBeEnabled();
  });

  it("warns of a file that names another Worker of the Legal Entity", async () => {
    await receive(
      db,
      workerEvent(
        "Worker added",
        workerRecord({
          name: "Marcus Bell",
          accountId: null,
          payGroupId: seededWorkers.find(
            ({ name }) => name === "Oliver Bennett",
          )!.payGroupId,
        }),
      ),
    );
    await choosingFiles();
    add(file("Marcus Bell payslip.pdf"));
    await kind("Marcus Bell payslip.pdf", "Payslip");
    await press("Next");

    expect(
      await screen.findByText(
        "“Marcus Bell payslip.pdf” names Marcus Bell, another Worker at Acme Construction Ltd.",
      ),
    ).toBeVisible();
    expect(send()).toBeEnabled();
  });

  it("isn't passed by the second click of a double one", async () => {
    await reviewing();
    const again = new MouseEvent("click", {
      bubbles: true,
      cancelable: true,
      detail: 2,
    });

    expect(fireEvent(send(), again)).toBe(false);
  });
});

describe("sending", () => {
  it("uploads the files, sends them and opens the Transfer", async () => {
    await choosingFiles();
    add(file("payslip.pdf"), file("passport.jpg"));
    await kind("payslip.pdf", "Payslip");
    await kind("passport.jpg", "Identity document");
    await press("Next");
    await press("Send to Oliver Bennett");

    expect(await screen.findByText("We’re checking these files")).toBeVisible();
    expect(location()).toMatch(/^\/transfers\/[0-9A-Z]{26}$/);
    expect(screen.getByText("passport.jpg")).toBeVisible();
  });

  it("shows how far each file has got, and locks the form meanwhile", async () => {
    let answer = () => {};
    const waiting = new Promise<void>((resolve) => (answer = resolve));
    serve({
      storage: {
        ...bucket,
        async signUpload(...asked) {
          await waiting;
          return bucket.signUpload(...asked);
        },
      },
    });
    await choosingFiles();
    add(file("payslip.pdf"), file("rates.csv"));
    await kind("payslip.pdf", "Payslip");
    await kind("rates.csv", "Other");
    await press("Next");
    await press("Send to Oliver Bennett");

    expect(
      await screen.findByText("Uploading file 1 of 2. Keep this page open."),
    ).toBeVisible();
    expect(
      screen.getByRole("progressbar", { name: "payslip.pdf uploaded" }),
    ).toHaveValue(0);
    expect(send()).toBeDisabled();
    expect(button("Back")).toBeDisabled();

    answer();
    expect(await screen.findByText("We’re checking these files")).toBeVisible();
  });

  it("has the Shell warn before leaving while files upload, and only then", async () => {
    let answer = () => {};
    const waiting = new Promise<void>((resolve) => (answer = resolve));
    serve({
      storage: {
        ...bucket,
        async signUpload(...asked) {
          await waiting;
          return bucket.signUpload(...asked);
        },
      },
    });
    const shellOrigin = "https://shell.example";
    const shell = document.body.appendChild(document.createElement("iframe"));
    const parent = shell.contentWindow!;
    const post = vi.spyOn(parent, "postMessage").mockImplementation(() => {});
    vi.spyOn(window, "parent", "get").mockReturnValue(parent);
    const warnings = () =>
      post.mock.calls.filter(
        ([message]) => message.type === "poc:leave-warning",
      );

    await choosingFiles(undefined, shellOrigin);
    add(file("payslip.pdf"));
    await kind("payslip.pdf", "Payslip");
    await press("Next");
    expect(warnings()).toEqual([]);

    await press("Send to Oliver Bennett");
    await screen.findByText(/^Uploading file 1 of 1/);
    await waitFor(() =>
      expect(warnings().at(-1)).toEqual([
        {
          type: "poc:leave-warning",
          active: true,
          message:
            "Files are still uploading. Leaving now will cancel the upload.",
        },
        shellOrigin,
      ]),
    );

    answer();
    await screen.findByText("We’re checking these files");
    await waitFor(() =>
      expect(warnings().at(-1)).toEqual([
        { type: "poc:leave-warning", active: false },
        shellOrigin,
      ]),
    );
  });

  it("says which file didn't upload, keeps the form, and sends on another try", async () => {
    let failing = true;
    // A link storage refuses, as it would one that had run out.
    serve({
      storage: {
        ...bucket,
        async signUpload(asked, userId) {
          const signed = await bucket.signUpload(asked, userId);
          return failing
            ? {
                ...signed,
                url: signed.url.replace(/Signature=..../, "Signature=0000"),
              }
            : signed;
        },
      },
    });
    await reviewing();
    fireEvent.click(send());
    expect(await screen.findByText(/payslip.pdf didn’t upload/)).toBeVisible();

    // Gone once it's being changed, with nothing else lost.
    fireEvent.click(button("Back"));
    expect(screen.getByLabelText("Title")).toHaveValue("November pay");
    await press("Next");
    expect(screen.queryByText(/didn’t upload/)).toBeNull();

    failing = false;
    await press("Send to Oliver Bennett");
    expect(await screen.findByText("We’re checking these files")).toBeVisible();
  });

  it("says why Send refused, uploading afresh if a file was lost", async () => {
    let lost = true;
    const forgetful = {
      ...bucket,
      arrived: async (...asked: Parameters<TestStorage["arrived"]>) =>
        lost ? [undefined] : bucket.arrived(...asked),
    };
    const asked = serve();
    await reviewing(forgetful);
    fireEvent.click(send());
    expect(
      await screen.findByText(/Some of the files didn’t arrive/),
    ).toBeVisible();

    fireEvent.click(button("Back"));
    await press("Next");
    expect(screen.queryByText(/didn’t arrive/)).toBeNull();
    lost = false;
    await press("Send to Oliver Bennett");
    expect(await screen.findByText("We’re checking these files")).toBeVisible();
    expect(asked[uploadsPath]).toBe(2);
  });
});

it("takes no Transfer another site's form could send", async () => {
  const { action } = await import("./new-transfer");
  const posted = action({
    request: new Request("http://localhost:3000/transfers/new", {
      method: "POST",
      body: new URLSearchParams({ title: "Payslips" }),
    }),
    context: contextOf({ db, storage: bucket }),
  } as never);

  await expect(posted).rejects.toMatchObject({ init: { status: 415 } });
});

describe("asking for a link", () => {
  const ask = (body: string, type = "application/json") =>
    uploadsAction({
      request: new Request(`http://localhost:3000${uploadsPath}`, {
        method: "POST",
        headers: { "Content-Type": type },
        body,
      }),
      context: contextOf({ db, storage: bucket }),
    } as unknown as Parameters<typeof uploadsAction>[0]);
  const good = JSON.stringify({
    ...oliver,
    file: { name: "a.pdf", size: 1, sha256: declared("a").sha256 },
  });

  it("answers with one that nothing keeps", async () => {
    const response = await ask(good);

    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toMatchObject({ ok: true });
  });

  it("takes only JSON, and only what the form asks", async () => {
    await expect(ask(good, "text/plain")).rejects.toMatchObject({
      init: { status: 415 },
    });
    for (const body of [
      "",
      "{}",
      good.replace("worker", "nobody"),
      // About a Legal Entity or by a team, never both.
      good.replace("{", '{"operationsTeamId":"T",'),
    ]) {
      await expect(ask(body)).rejects.toMatchObject({ init: { status: 400 } });
    }
  });
});
