import { sharesDevTenant } from "./auth";
import { novuSendsEmail } from "./novu";

/**
 * `EMAIL_CHANGE_OFFERED`, for Worker's and Account's servers and
 * `SettingsSubscriber`: whether saving a changed Owner email asks New Owner
 * or Same person, and so whether Settings starts the Email change asked
 * for (ADR 0042). It's where Settings offers the Email change, by Settings'
 * own rule (ADR 0031): a stage with its own tenant
 * (`SHARES_DEV_TENANT=false`) whose Novu sends email. `@poc/auth`'s
 * `emailChangeOffered` reads it, in all three.
 */
export function emailChangeEnvironment() {
  return {
    EMAIL_CHANGE_OFFERED:
      !sharesDevTenant() && novuSendsEmail() ? "true" : "false",
  };
}
