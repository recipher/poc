// PROTOTYPE, throwaway (#1441): a picture of each variant, into the folder given.
import { chromium } from "@playwright/test";
const out = process.argv[2];
const b = await chromium.launch();
const run = async (name, path, { width = 1360, act } = {}) => {
  const p = await b.newPage({ viewport: { width, height: 900 } });
  p.setDefaultTimeout(15000);
  p.on("pageerror", (e) => console.log(name, "ERR", e.message.slice(0, 400)));
  p.on(
    "console",
    (m) => m.type() === "error" && console.log(name, m.text().slice(0, 300)),
  );
  try {
    await p.goto(`http://localhost:5997${path}`);
    await p.getByLabel("Next variant").waitFor();
    await act?.(p);
    await p.waitForTimeout(300);
  } catch (e) {
    console.log(name, "FAILED", e.message.slice(0, 300));
  }
  const over = await p.evaluate(
    () => document.documentElement.scrollWidth - innerWidth,
  );
  if (over > 0) console.log(name, "overflows by", over);
  await p.screenshot({ path: `${out}/${name}.png` });
  await p.close();
};
const T = "/policies/templates";
await run("A-list", `${T}?variant=A`);
const jobs = [
  () => run("E-jp", `${T}/JP?variant=E`),
  () => run("E-ca-1280", `${T}/US/regions/US-CA?variant=E`, { width: 1280 }),
  () =>
    run("E-ca-1100", `${T}/US/regions/US-CA?variant=E`, {
      width: 1100,
      act: (p) =>
        p.getByRole("region", { name: "Sources" }).scrollIntoViewIfNeeded(),
    }),
  () => run("E-ca-phone", `${T}/US/regions/US-CA?variant=E`, { width: 390 }),
  () => run("E-policies", `/policies?variant=E`),
  () => run("E-none", `/policies/JP?variant=E`),
  () => run("E-tab", `/policies/US/regions/US-CA?variant=E&view=template`),
  () => run("E-ca", `${T}/US/regions/US-CA?variant=E`),
  () => run("E-phone", `/policies?variant=E`, { width: 390 }),
  () =>
    run("E-add", `/policies?variant=E`, {
      act: async (p) => {
        await p.getByRole("button", { name: "Add a Policy" }).click();
        await p.getByRole("combobox", { name: "Country" }).click();
        await p.keyboard.type("Japan");
        await p.getByRole("option", { name: "Japan" }).click();
        await p.getByRole("link", { name: "Read Japan’s template" }).waitFor();
      },
    }),
  // Each way in, and back to the table as it was left.
  () =>
    run("E-ways", `/policies?variant=E`, {
      act: async (p) => {
        const at = async (what, path) => {
          await p.waitForURL((u) => u.pathname === path);
          console.log("E ok:", what);
        };
        await p.getByRole("link", { name: "Browse templates" }).click();
        await at("list → table", T);
        await p
          .getByRole("button", { name: /with law of their own/ })
          .last()
          .click();
        const link = p.getByRole("link", { name: "Wisconsin" });
        await link.scrollIntoViewIfNeeded();
        const was = await p.evaluate(() => scrollY);
        await link.click();
        await at("table → template", `${T}/US/regions/US-WI`);
        await p.getByRole("heading", { name: "Wisconsin template" }).waitFor();
        await p.waitForTimeout(200);
        console.log(
          "E opens at the top:",
          (await p.evaluate(() => scrollY)) === 0,
        );
        await p.getByRole("link", { name: "Templates", exact: true }).click();
        await at("template → table", T);
        await link.waitFor();
        await p.waitForTimeout(200);
        console.log(
          "E scroll was",
          was,
          "now",
          await p.evaluate(() => scrollY),
        );
        await p.goto("http://localhost:5997/policies/JP?variant=E");
        await p.getByRole("link", { name: "Read Japan’s template" }).click();
        await at("no Policy → template", `${T}/JP`);
        await p.goto(
          "http://localhost:5997/policies/GB?variant=E&view=template",
        );
        await p.getByRole("link", { name: "Read the whole template" }).click();
        await at("Template tab → template", `${T}/GB`);
        await p.getByRole("link", { name: /Open Policy/ }).click();
        await at("template → Policy", "/policies/GB");
      },
    }),
  () => run("D-list", `${T}?variant=D`),
  () =>
    run("D-jp", `${T}/JP?variant=D`, {
      act: (p) =>
        p
          .getByRole("button", { name: "Show all settings of Annual leave" })
          .click(),
    }),
  () => run("D-ca", `${T}/US/regions/US-CA?variant=D`),
  () =>
    run("D-phone", `${T}/US/regions/US-CA?variant=D`, {
      width: 390,
      act: (p) =>
        p.getByRole("rowheader", { name: "Sickness" }).scrollIntoViewIfNeeded(),
    }),
  () => run("A-jp", `${T}/JP?variant=A`),
  () => run("A-ca", `${T}/US/regions/US-CA?variant=A`),
  () =>
    run("A-add", `${T}/JP?variant=A`, {
      act: (p) => p.getByRole("button", { name: "Add Policy" }).click(),
    }),
  () => run("A-phone", `${T}/JP?variant=A`, { width: 390 }),
  () =>
    run("B-list", `${T}?variant=B`, {
      act: (p) => p.getByRole("button", { name: /13 with law/ }).click(),
    }),
  () => run("B-filter", `${T}?variant=B&grade=workaround&policy=yes`),
  () => run("B-jp", `${T}/JP?variant=B`),
  () => run("B-ca", `${T}/US/regions/US-CA?variant=B`),
  () => run("B-phone", `${T}/JP?variant=B`, { width: 390 }),
  () => run("C-list", `/policies?variant=C`),
  () =>
    run("C-jp", `/policies/JP?variant=C`, {
      act: (p) =>
        p.getByRole("button", { name: "10 days, then by Step" }).click(),
    }),
  () => run("C-ca", `/policies/US/regions/US-CA?variant=C&view=template`),
  () => run("C-phone", `/policies/JP?variant=C`, { width: 390 }),
  () =>
    run("switch", `${T}/JP?variant=A`, {
      act: async (p) => {
        for (const _ of [1, 2, 3, 4, 5]) {
          await p.keyboard.press("ArrowRight");
          await p.waitForTimeout(150);
          console.log("→", p.url().replace("http://localhost:5997", ""));
        }
      },
    }),
];
// Four at a time.
await Promise.all(
  [0, 1, 2, 3].map(async () => {
    for (let job; (job = jobs.shift());) await job();
  }),
);
await b.close();
