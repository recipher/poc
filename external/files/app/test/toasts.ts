import { screen, within } from "@testing-library/react";
import { expect } from "vitest";

const toasterName = /^Notifications/;
const toaster = () => within(screen.getByRole("region", { name: toasterName }));

export const findToast = (role: "status" | "alert") =>
  toaster().findByRole(role);

export function queryToast(role: "status" | "alert") {
  const region = screen.queryByRole("region", { name: toasterName });
  return region && within(region).queryByRole(role);
}

/** The Toaster draws a toast a tick after it's asked to, so wait before asserting none appeared. */
export async function expectNoToast() {
  await new Promise((resolve) => setTimeout(resolve, 100));
  expect(queryToast("status")).not.toBeInTheDocument();
  expect(queryToast("alert")).not.toBeInTheDocument();
}
