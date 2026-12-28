import { testDb } from "@poc/db/testing";
import { administratorGrants } from "@poc/fga/testing";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import type { FileStorage } from "../data/file-storage.server";
import { uploadsPath } from "../lib/upload";
import { oliver } from "../test/data";
import { contextOf, location, renderAt } from "../test/render";
import { declared, testStorage } from "../test/storage";
import { action as uploadsAction } from "./transfer-uploads";

const db = await testDb<DB>();
const bucket = await testStorage();

/** Answers the form's requests for a link as the route would, over `db`. */
function serveUploads(storage: FileStorage = bucket) {
  const answered = vi.fn(async (path: string, init: RequestInit) => {
    expect(path).toBe(uploadsPath);
    const request = new Request(`http://localhost:3000${path}`, init);
    return uploadsAction({
      request,
      context: contextOf({ db, storage }),
    } as unknown as Parameters<typeof uploadsAction>[0]);
  });
  vi.stubGlobal("fetch", answered);
  return answered;
}

beforeEach(() => {
  serveUploads();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const file = (name: string, contents = `Made up: ${name}`) =>
  new File([contents], name);

const add = (...files: File[]) =>
  fireEvent.change(screen.getByLabelText("Files"), { target: { files } });

/** The picker labelled `label`, once it has loaded what it offers. */
const enabled = (label: string) =>
  waitFor(() => {
    const picker = screen.getByRole("combobox", { name: label });
    expect(picker).toBeEnabled();
    return picker;
  });

/** Picks `option` in the picker labelled `label`. */
async function pick(label: string, option: string | RegExp) {
  fireEvent.click(await enabled(label));
  fireEvent.click(await screen.findByRole("option", { name: option }));
}

/** Gives the file `name` its File kind. */
async function kind(name: string, option: string) {
  fireEvent.keyDown(screen.getByRole("combobox", { name: `What ${name} is` }), {
    key: "Enter",
  });
  fireEvent.click(await screen.findByRole("option", { name: option }));
}

const send = () => screen.getByRole("button", { name: "Send" });

/** The form filled in, but for its files, for Oliver Bennett. */
async function opened(storage: FileStorage = bucket) {
  renderAt("/transfers/new", { db, storage });
  await screen.findByRole("form", { name: "Send files" });
  await pick("Legal entity", "Acme Construction Ltd");
  await pick("Send to", /^Oliver Bennett/);
  fireEvent.change(screen.getByLabelText("Title"), {
    target: { value: "November pay" },
  });
}

describe("the send form", () => {
  it("uploads the files, sends them and opens the Transfer", async () => {
    await opened();
    add(file("payslip.pdf"), file("passport.jpg"));
    await kind("payslip.pdf", "Payslip");
    await kind("passport.jpg", "Identity document");
    expect(screen.getByText(/^Available until/)).toBeVisible();

    fireEvent.click(send());

    expect(await screen.findByText("We’re checking these files")).toBeVisible();
    expect(location()).toMatch(/^\/transfers\/[0-9A-Z]{26}$/);
    expect(screen.getByText("passport.jpg")).toBeVisible();
  });

  it("chooses nobody beforehand, and offers only who is Connected", async () => {
    renderAt("/transfers/new", { db, storage: bucket });
    await screen.findByRole("form", { name: "Send files" });

    expect(screen.getByRole("combobox", { name: "Send to" })).toBeDisabled();
    await pick("Legal entity", "Recipher Ltd");
    const picker = await enabled("Send to");
    expect(picker).toHaveTextContent("Choose who to send to");
    fireEvent.click(picker);
    expect(
      (await screen.findAllByRole("option")).map(
        ({ textContent }) => textContent,
      ),
    ).toEqual([
      "Brightside Homes (account)",
      "Callum Reid (worker)",
      "Northgate Payroll Services (payroll provider)",
      "Recipher Payroll (payroll provider)",
    ]);
  });

  it("can't be sent until each part is there", async () => {
    await opened();
    expect(send()).toBeDisabled();
    add(file("payslip.pdf"));
    expect(send()).toBeDisabled();
    expect(screen.queryByText(/^Available until/)).toBeNull();
    await kind("payslip.pdf", "Payslip");
    expect(send()).toBeEnabled();
  });

  it("says at once which files can't be sent, until they're removed", async () => {
    await opened();
    add(file("payslip.pdf"), file("macro.xlsm"));
    await kind("payslip.pdf", "Payslip");

    const row = screen.getByText("macro.xlsm").closest("li")!;
    expect(
      within(row).getByText(/Files doesn’t take this format/),
    ).toBeVisible();
    expect(send()).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Remove macro.xlsm" }));
    expect(send()).toBeEnabled();
  });

  it("takes no more than 20 files", async () => {
    await opened();
    add(...Array.from({ length: 21 }, (_, i) => file(`${i}.pdf`)));

    expect(
      screen.getByText("A transfer holds up to 20 files. Remove 1."),
    ).toBeVisible();
  });

  it("shows how far each file has got, and locks the form meanwhile", async () => {
    let answer = () => {};
    const waiting = new Promise<void>((resolve) => (answer = resolve));
    serveUploads({
      ...bucket,
      async signUpload(...asked) {
        await waiting;
        return bucket.signUpload(...asked);
      },
    });
    await opened();
    add(file("payslip.pdf"), file("rates.csv"));
    await kind("payslip.pdf", "Payslip");
    await kind("rates.csv", "Other");
    fireEvent.click(send());

    expect(
      await screen.findByText("Uploading file 1 of 2. Keep this page open."),
    ).toBeVisible();
    expect(
      screen.getByRole("progressbar", { name: "payslip.pdf uploaded" }),
    ).toHaveValue(0);
    expect(send()).toBeDisabled();
    expect(screen.getByLabelText("Title")).toBeDisabled();

    answer();
    expect(await screen.findByText("We’re checking these files")).toBeVisible();
  });

  it("says which file didn't upload, keeps the form, and sends on another try", async () => {
    let failing = true;
    // A link storage refuses, as it would one that had run out.
    serveUploads({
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
    });
    await opened();
    add(file("payslip.pdf"));
    await kind("payslip.pdf", "Payslip");
    fireEvent.click(send());

    expect(await screen.findByText(/payslip.pdf didn’t upload/)).toBeVisible();
    expect(screen.getByLabelText("Title")).toHaveValue("November pay");

    failing = false;
    fireEvent.click(send());
    expect(await screen.findByText("We’re checking these files")).toBeVisible();
  });

  it("says why Send refused, uploading afresh if a file was lost", async () => {
    let lost = true;
    const forgetful = {
      ...bucket,
      arrived: async (...asked: Parameters<FileStorage["arrived"]>) =>
        lost ? [undefined] : bucket.arrived(...asked),
    };
    const asked = serveUploads();
    await opened(forgetful);
    add(file("payslip.pdf"));
    await kind("payslip.pdf", "Payslip");
    fireEvent.click(send());

    expect(
      await screen.findByText(/Some of the files didn’t arrive/),
    ).toBeVisible();

    lost = false;
    fireEvent.click(send());
    expect(await screen.findByText("We’re checking these files")).toBeVisible();
    expect(asked).toHaveBeenCalledTimes(2);
  });

  it("isn't there for an Administrator in no team", async () => {
    renderAt("/transfers/new", {
      db,
      storage: bucket,
      grants: administratorGrants(),
    });

    expect(
      await screen.findByText(
        "Only members of an operations team can send files.",
      ),
    ).toBeVisible();
  });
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
    for (const body of ["", "{}", good.replace("worker", "nobody")]) {
      await expect(ask(body)).rejects.toMatchObject({ init: { status: 400 } });
    }
  });
});
