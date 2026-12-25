/**
 * `@poc/auth`'s framework-neutral core (ADR 0009): one package's sign-in,
 * as functions from a `Request` to a `Response` that take the client
 * {@link createAuthClient} builds. Apps import an adapter, never this.
 */
import type { Runtime } from "@poc/frame/isolation.server";

import { type Client, type ClientOptions, createClient } from "./client";
import {
  type AdministratorCheck,
  dynamoImpersonationRecord,
  impersonatable,
  type ImpersonationRecord,
  type LookupLink,
  managementUserLookup,
  type UserLookup,
} from "./impersonation";
import type { GatewayCredentialLink } from "./gateway-credential";
import type { HomeCredentialLink } from "./home-credential";
import {
  maintenanceReader,
  type MaintenanceReader,
  maintenanceSource,
} from "../maintenance";
import type { AuthRole } from "./role";
import { dynamoSignOutRecord, type SignOutRecord } from "./sign-out-record";

export type {
  ImpersonationCandidate,
  ImpersonationState,
} from "@poc/frame/impersonation";
export {
  type CheckedCredential,
  type CredentialRefusal,
  type IssuedCredential,
  notConfiguredCheck,
} from "./credential";
export { handleAuth } from "./handler";
export {
  type AdministratorCheck,
  type ImpersonationRecord,
  impersonatable,
  type TenantUser,
  type UserLookup,
} from "./impersonation";
export { maintenanceStep } from "./maintenance-step";
export type { AuthRole } from "./role";
export {
  type RequestInFramework,
  requireSignIn,
  type SignInRequirement,
} from "./sign-in";
export type { User } from "./user";

/** What a package's root passes in. The library never reads links itself. */
export type AuthOptions = {
  /** The package's name, which names its cookies: `poc_<name>_session`. */
  name: string;
  /** The package's own URL. */
  url: string | undefined;
  /** The Shell, an App, or an Isolated App. */
  role: AuthRole;
  /** Origins besides its own that `returnTo` may point at. */
  returnToOrigins?: string[];
  /** `Resource.Auth0`, when linked. */
  auth0: { domain: string; shellClientId: string } | undefined;
  /** `Resource.<Package>Auth`, when linked. */
  client:
    | { clientId: string; clientSecret: string; cookieSecret: string }
    | undefined;
  /** `Resource.SignOutRecord`, when linked. */
  signOutRecord: { name: string } | undefined;
  /**
   * The stage, `Resource.App.stage`: which stage a credential is addressed
   * to and checked for (ADR 0091). Without it the Shell signs none and an
   * App refuses every one.
   */
  stage?: string;
  /**
   * `Resource.CredentialSigner`, when linked: the key the Shell signs
   * credentials with, linked to the Shell alone.
   */
  credentialSigner?: { privateKey: string };
  /**
   * `Resource.HomeCredentialSigner`, when linked: the key Home signs its
   * own credentials with (ADR 0107), linked to Home alone.
   */
  homeCredentialSigner?: { privateKey: string };
  /**
   * `Resource.Credential`, when linked: the signing key's public halves, by
   * which an App checks a credential. Without it the App refuses every one.
   */
  credential?: { publicKeys: string };
  /**
   * `Resource.GatewayCredential`, when linked: what an App checks the MCP
   * gateway's credential by (ADR 0101). Without it, on a stage without the
   * gateway, the App refuses every one of those.
   */
  gatewayCredential?: GatewayCredentialLink;
  /**
   * `Resource.HomeCredential`, when linked: what an App checks Home's
   * credential by (ADR 0107). Without it the App refuses every one of
   * those.
   */
  homeCredential?: HomeCredentialLink;
  /** Stands in for Auth0 in unit tests. */
  customFetch?: typeof fetch;
  /** Stands in for the sign-out record's table in unit tests. */
  record?: SignOutRecord;
  /**
   * Told each `sid` this package records as ended, once the record is
   * written: at sign-out, and by `endSession`. For the Shell and Settings to
   * put `Session ended` on the Bus (ADR 0037). Best-effort: a rejection is
   * only logged, and the Session ends all the same.
   */
  onSessionEnded?: (sid: string) => Promise<void>;
  /**
   * The email addresses that may be impersonated (ADR 0015), from
   * {@link impersonatable}: none, and Impersonation is off.
   */
  impersonatable?: string[];
  /** `Resource.ImpersonationRecord`, when linked. */
  impersonationRecord?: { name: string };
  /** `Resource.ImpersonationLookup`, when linked. */
  impersonationLookup?: LookupLink;
  /** Stands in for the Impersonation record's table in unit tests. */
  impersonations?: ImpersonationRecord;
  /** Stands in for the Management API's User lookup in unit tests. */
  userLookup?: UserLookup;
  /**
   * Whether a User is an Administrator, as FGA says: `@poc/fga`'s
   * `administratorCheck`, given the `Fga` link's client (ADR 0036). Asked
   * of the Session's own User before an Impersonation starts, is listed,
   * or is offered. Without it, the package starts none, but still honours
   * a running one.
   */
  isAdministrator?: AdministratorCheck;
  /**
   * The Maintenance switch (ADR 0048), which the middleware checks before
   * sign-in. `appAuth` and `shellAuth` read it from their environment's
   * `POC_MAINTENANCE`, else the parameter `POC_MAINTENANCE_PARAMETER` names;
   * without either, it's read from the process's.
   */
  maintenance?: MaintenanceReader;
};

/** Impersonation's links, as a package's `Resource` has them when linked. */
type ImpersonationResources = {
  ImpersonationRecord?: { name: string };
  ImpersonationLookup?: LookupLink;
};

/**
 * Impersonation's three options (ADR 0015), for a package to spread into
 * its sign-in's: the emails that may be impersonated, from `runtime`
 * ({@link impersonatable}), and its two links, read from the package's own
 * `Resource` as `"X" in Resource`, so that an absent one is `undefined`.
 * It takes any `Resource`: on `qa`, which links neither, the generated type
 * has nothing in common with `ImpersonationResources`.
 */
export function impersonationOptions(
  runtime: Runtime,
  links: object,
): Pick<
  AuthOptions,
  "impersonatable" | "impersonationRecord" | "impersonationLookup"
> {
  const resource = links as ImpersonationResources;
  return {
    impersonatable: impersonatable(runtime),
    impersonationRecord:
      "ImpersonationRecord" in resource
        ? resource.ImpersonationRecord
        : undefined,
    impersonationLookup:
      "ImpersonationLookup" in resource
        ? resource.ImpersonationLookup
        : undefined,
  };
}

/** The credential's links, as a package's `Resource` has them when linked. */
type CredentialResources = {
  App?: { stage: string };
  CredentialSigner?: { privateKey: string };
  Credential?: { publicKeys: string };
  GatewayCredential?: GatewayCredentialLink;
  HomeCredentialSigner?: { privateKey: string };
  HomeCredential?: HomeCredentialLink;
};

/**
 * The credential's options (ADR 0091), for a package to spread into its
 * sign-in's: the stage, from SST's own `App` link, whichever half of the
 * signing key the package links, the Shell `CredentialSigner` and an App
 * `Credential`, an App's `GatewayCredential` (ADR 0101), and whichever half
 * of Home's it links, `HomeCredentialSigner` or `HomeCredential` (ADR 0107).
 * Read from the package's own `Resource` as `"X" in Resource`, so that an
 * absent one is `undefined`.
 */
export function credentialOptions(
  links: object,
): Pick<
  AuthOptions,
  | "stage"
  | "credentialSigner"
  | "credential"
  | "gatewayCredential"
  | "homeCredentialSigner"
  | "homeCredential"
> {
  const resource = links as CredentialResources;
  return {
    stage: "App" in resource ? resource.App?.stage : undefined,
    credentialSigner:
      "CredentialSigner" in resource ? resource.CredentialSigner : undefined,
    credential: "Credential" in resource ? resource.Credential : undefined,
    gatewayCredential:
      "GatewayCredential" in resource ? resource.GatewayCredential : undefined,
    homeCredentialSigner:
      "HomeCredentialSigner" in resource
        ? resource.HomeCredentialSigner
        : undefined,
    homeCredential:
      "HomeCredential" in resource ? resource.HomeCredential : undefined,
  };
}

/**
 * Impersonation, when it's on: some emails are listed, and both its links
 * (or their stand-ins) are present. Starting one needs `isAdministrator`
 * too.
 */
function impersonationFrom(
  options: AuthOptions,
): ClientOptions["impersonation"] {
  const { isAdministrator } = options;
  const emails = options.impersonatable ?? [];
  const record =
    options.impersonations ??
    (options.impersonationRecord &&
      dynamoImpersonationRecord(options.impersonationRecord));
  const lookup =
    options.userLookup ??
    (options.impersonationLookup &&
      managementUserLookup(options.impersonationLookup));
  return emails.length > 0 && record && lookup
    ? {
        impersonatable: emails,
        record,
        lookup,
        ...(isAdministrator && { isAdministrator }),
      }
    : undefined;
}

/**
 * One package's sign-in, wired up, or `undefined` if sign-in isn't
 * configured (a link is missing), in which case every page and `/auth/*`
 * say so.
 */
export type AuthClient = Client | undefined;

/**
 * Sign-in for one package, as its own Auth0 client (ADR 0004), for
 * {@link requireSignIn} and {@link handleAuth}. Without all its links, it's
 * `undefined`. Its `signOutUrl` is Auth0's sign-out for the Shell's client,
 * coming back to the Shell's `/`: where the window on top goes to finish an
 * abandoned sign-out (ADR 0005). An Isolated App's is its own client's, back
 * to its own `/`.
 */
export function createAuthClient(options: AuthOptions): AuthClient {
  const { url, auth0, client, signOutRecord, onSessionEnded } = options;
  const linked =
    options.record ??
    (signOutRecord ? dynamoSignOutRecord(signOutRecord) : undefined);
  const record =
    linked && onSessionEnded ? telling(linked, onSessionEnded) : linked;
  return url && auth0 && client && record
    ? createClient({
        ...options,
        url,
        auth0,
        client,
        record,
        impersonation: impersonationFrom(options),
      })
    : undefined;
}

/**
 * `record`, telling `onSessionEnded` each `sid` once it's recorded as ended.
 * The record is where every Session ends, by sign-out or `endSession`. What
 * `onSessionEnded` rejects with is logged, never passed on.
 */
function telling(
  record: SignOutRecord,
  onSessionEnded: (sid: string) => Promise<void>,
): SignOutRecord {
  return {
    hasEnded: (sid) => record.hasEnded(sid),
    async end(sid) {
      await record.end(sid);
      try {
        await onSessionEnded(sid);
      } catch (error) {
        console.error("onSessionEnded failed:", error);
      }
    },
  };
}

/**
 * A package's links, which it reads itself with `"X" in Resource ? … :
 * undefined` (an absent link is `undefined`), and the unit tests' stand-ins.
 */
export type AuthLinks = Pick<
  AuthOptions,
  | "auth0"
  | "client"
  | "signOutRecord"
  | "stage"
  | "credentialSigner"
  | "credential"
  | "gatewayCredential"
  | "homeCredentialSigner"
  | "homeCredential"
  | "customFetch"
  | "record"
  | "onSessionEnded"
  | "impersonatable"
  | "impersonationRecord"
  | "impersonationLookup"
  | "impersonations"
  | "userLookup"
  | "isAdministrator"
>;

type Env = Record<string, string | undefined>;

/**
 * An App's sign-in options. Its own URL is `APP_URL`; it may return to the
 * Shell's origin, which frames it, and finishes a sign-out back to the
 * Shell's `/`, both from `SHELL_URL`. Given `isolated` (the App runs in
 * Isolation: `isolated()` from `@poc/frame/isolation.server`), it's an
 * Isolated App: it returns only to its own origin, and signs out itself
 * (ADR 0006).
 */
export function appAuthOptions(
  name: string,
  { isolated, ...links }: AuthLinks & { isolated: boolean },
  env: Env = process.env,
): AuthOptions {
  const url = env.APP_URL;
  if (isolated) {
    return {
      ...links,
      name,
      url,
      role: { kind: "isolated-app" },
      maintenance: envMaintenance(env),
    };
  }
  const shellUrl = env.SHELL_URL;
  return {
    ...links,
    name,
    url,
    role: { kind: "app", shellUrl },
    returnToOrigins: shellUrl ? [shellUrl] : [],
    maintenance: envMaintenance(env),
  };
}

/**
 * The Shell's sign-in options. Its own URL is `SHELL_URL`; it may return to
 * each App's origin in `appUrls`, for a Bridged Shell's own sign-in on an
 * Own URL.
 */
export function shellAuthOptions(
  { appUrls, ...links }: AuthLinks & { appUrls: string[] },
  env: Env = process.env,
): AuthOptions {
  return {
    ...links,
    name: "shell",
    url: env.SHELL_URL,
    role: { kind: "shell" },
    returnToOrigins: appUrls,
    maintenance: envMaintenance(env),
  };
}

/** The Maintenance switch, from `env` (see `maintenanceSource`). */
function envMaintenance(env: Env): MaintenanceReader {
  return maintenanceReader({
    fetch: maintenanceSource(env),
    local: env.POC_MAINTENANCE !== undefined,
  });
}
