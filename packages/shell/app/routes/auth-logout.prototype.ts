/** PROTOTYPE, throwaway: stands in for the real sign-out until `@poc/auth` exists. */
import { redirect } from "react-router";

export function action() {
  console.log("[prototype] sign-out submitted");
  return redirect("/home?signed-out=prototype");
}
