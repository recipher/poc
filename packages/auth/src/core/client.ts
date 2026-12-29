import {
  CookieTransactionStore,
  ServerClient,
  type StateData,
  StatelessStateStore,
  type TransactionStore,
} from "@auth0/auth0-server-js";

import {
  type CookieJar,
  cookieHandler,
  readCookies,
  withFramedCopies,
} from "./cookies";
import {
  type CheckedCredential,
  credentialCheck,
  type IssuedCredential,
  notConfiguredCheck,
  parsePublicKeys,
  signCredential,
} from "./credential";
import {
  gatewayCredentialCheck,
  type GatewayCredentialLink,
  saysGateway,
} from "./gateway-credential";
import {
  homeCredentialCheck,
  type HomeCredentialLink,
  signHomeCredential,
} from "./home-credential";
import { sessionCookieSeconds } from "./lifetimes";
import { createLoopGuard } from "./loop-guard";
import { errorName } from "./pages";
import { type AuthRole, capabilities } from "./role";
import type {
  AdministratorCheck,
  ImpersonationRecord,
  UserLookup,
} from "./impersonation";
import { fromOrigin } from "../origin";
import type { SignOutRecord } from "./sign-out-record";
import type { User } from "./user";

/** Identity only: no API access, no refresh tokens. */
const scope = "openid profile email";

/**
 * The Session cookie, keeping only what the packages use: the User's `sub`,
 * `name`, `email`, `sid` and `auth_time` (when Auth0 sent it), and the store's own bookkeeping. Left to
 * itself, the library keeps every ID token claim, the ID token and the
 * access token, each encrypted and base64-encoded again. Real Auth0 tokens
 * took that to four 3 KB cookies, past the 10 KB of request headers the
 * CloudFront function in front of each package lets through (a 431).
 *
 * A package that signs credentials, the Shell (ADR 0091) or Home (ADR
 * 0107), also keeps the ID token itself (`keepsIdToken`), to carry in the
 * credential that proves the User to an App: once, never its claims a second
 * time, nor the access token.
 */
class SessionStore extends StatelessStateStore<CookieJar> {
  readonly #keepsIdToken: boolean;

  constructor(
    options: ConstructorParameters<typeof StatelessStateStore<CookieJar>>[0],
    cookies: ConstructorParameters<typeof StatelessStateStore<CookieJar>>[1],
    keepsIdToken: boolean,
  ) {
    super(options, cookies);
    this.#keepsIdToken = keepsIdToken;
  }

  override set(
    identifier: string,
    state: StateData,
    removeIfExists?: boolean,
    jar?: CookieJar,
  ) {
    const { user, internal, sessionExpiresAt } = state;
    const idToken = this.#keepsIdToken ? state.idToken : undefined;
    const kept = user && {
      sub: user.sub,
      ...pick(user, ["name", "email", "sid", "auth_time"]),
    };
    return super.set(
      identifier,
      {
        user: kept,
        idToken,
        refreshToken: undefined,
        tokenSets: [],
        internal,
        ...(sessionExpiresAt !== undefined && { sessionExpiresAt }),
      },
      removeIfExists,
      jar,
    );
  }
}

function pick<T extends object, K extends keyof T>(from: T, keys: K[]) {
  return Object.fromEntries(
    keys
      .filter((key) => from[key] !== undefined)
      .map((key) => [key, from[key]]),
  ) as Pick<T, K>;
}

/** What `/auth/login` remembers through Auth0, for the callback. */
export type SignInState = {
  returnTo?: string;
  silent?: true;
  /** Auth0 asks for the password again, however recent its Session. */
  reauthenticate?: true;
};

/** Everything {@link createClient} needs: a package's options, all linked. */
export type ClientOptions = {
  name: string;
  url: string;
  role: AuthRole;
  returnToOrigins?: string[];
  auth0: { domain: string; shellClientId: string };
  client: { clientId: string; clientSecret: string; cookieSecret: string };
  record: SignOutRecord;
  /** Impersonation, when it's on (ADR 0015). */
  impersonation?: ImpersonationSetup;
  /** The stage a credential is addressed to and checked for (ADR 0091). */
  stage?: string;
  /** The Shell's signing key for credentials, PKCS8 in PEM. */
  credentialSigner?: { privateKey: string };
  /** Home's own signing key for credentials (ADR 0107), PKCS8 in PEM. */
  homeCredentialSigner?: { privateKey: string };
  /** The Shell's signing key's public halves, a JSON list of SPKI PEMs. */
  credential?: { publicKeys: string };
  /** What an App checks Home's credential by (ADR 0107). */
  homeCredential?: HomeCredentialLink;
  /** What an App checks the gateway's credential by (ADR 0101). */
  gatewayCredential?: GatewayCredentialLink;
  customFetch?: typeof fetch;
};

/**
 * What Impersonation needs, when it's on: the emails that may be
 * impersonated, the record of running ones, the lookup of the dev tenant's
 * Users, and, to start one, whether a User is an Administrator. Without
 * `isAdministrator`, a package honours a running one but starts none.
 */
export type ImpersonationSetup = {
  impersonatable: string[];
  record: ImpersonationRecord;
  lookup: UserLookup;
  isAdministrator?: AdministratorCheck;
};

/** What a package that starts Impersonations works with. */
export type StartingSetup = ImpersonationSetup & {
  isAdministrator: AdministratorCheck;
};

/**
 * A signed-in Session: its `sid`, its own User (from its cookie), the
 * Impersonated User, if an Impersonation is running in it, when its own
 * User last signed in at Auth0, if its ID token said (`auth_time`), and, in
 * a package that signs credentials, its ID token, which a Session from
 * before the package kept them lacks.
 */
export type SignedIn = {
  sid: string;
  user: User;
  impersonated?: User;
  signedInAt?: Date;
  idToken?: string;
};

export type Client = ReturnType<typeof createClient>;

/** The sign-out record, or the Impersonation record, couldn't be read. */
export class RecordError extends Error {
  constructor(cause: unknown) {
    super("A sign-in record couldn't be read", { cause });
  }
}

/**
 * `store`, keeping each sign-in's transaction in its own cookie, named for
 * the `state` it carries to Auth0 and back (the jar's `transaction`). One
 * cookie for every sign-in would let a frame's silent sign-in, started while
 * the window's top-level one was at Auth0, replace it, and the top-level
 * callback couldn't finish. A callback without a `state`, for a sign-in
 * started before each had its own, reads the one `name` they shared.
 */
function perSignIn(
  name: string,
  store: TransactionStore<CookieJar>,
): TransactionStore<CookieJar> {
  const nameFor = (jar?: CookieJar) =>
    jar?.transaction ? `${name}_${jar.transaction}` : name;
  return {
    set: (_, data, removeIfExists, jar) =>
      store.set(nameFor(jar), data, removeIfExists, jar),
    get: (_, jar) => store.get(nameFor(jar), jar),
    delete: (_, jar) => store.delete(nameFor(jar), jar),
  };
}

/** A new sign-in's `state`: 16 random bytes, base64url. */
function newTransaction() {
  return Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString(
    "base64url",
  );
}

/** Whether a callback's `state` is one `newTransaction` made. */
function isTransaction(state: string) {
  return /^[A-Za-z0-9_-]{22}$/.test(state);
}

/**
 * One package's sign-in, wired up: its Auth0 client, its Session and
 * transaction cookies, and the sign-out record. What the middleware and the
 * `/auth/*` handler work through.
 */
export function createClient(options: ClientOptions) {
  const { record } = options;
  const can = capabilities(options.role);
  const own = new URL(options.url);
  const allowedOrigins = new Set([
    own.origin,
    ...(options.returnToOrigins ?? []).map((origin) => new URL(origin).origin),
  ]);
  const sessionCookie = `poc_${options.name}_session`;
  const transactionCookie = `poc_${options.name}_tx`;
  const { cookieSecret } = options.client;
  // Auth0's sign-out, back to a `/` that means signing in again.
  const { signOutAt } = can;
  const signOutUrl = `https://${options.auth0.domain}/oidc/logout?${new URLSearchParams(
    {
      client_id:
        signOutAt.client === "own"
          ? options.client.clientId
          : options.auth0.shellClientId,
      post_logout_redirect_uri: new URL("/", signOutAt.to ?? own).href,
    },
  )}`;
  const loopGuardCookie = `poc_${options.name}_top_sign_in`;
  // What a framed callback reads, arriving from Auth0 (`withFramedCopies`).
  const callbackCookies = withFramedCopies(
    (name) =>
      name === loopGuardCookie ||
      name === transactionCookie ||
      name.startsWith(`${transactionCookie}_`),
  );
  const transactionStore = perSignIn(
    transactionCookie,
    new CookieTransactionStore({ secret: cookieSecret }, callbackCookies),
  );

  const { stage } = options;
  // How this package signs a credential, if it does: as the Shell or as Home.
  const signer = options.credentialSigner
    ? { sign: signCredential, ...options.credentialSigner }
    : options.homeCredentialSigner && {
        sign: signHomeCredential,
        ...options.homeCredentialSigner,
      };

  // A stateless, encrypted cookie, chunked by the library as
  // `poc_<name>_session.0`, `.1`, …
  const stateStore = new SessionStore(
    {
      secret: cookieSecret,
      rolling: false,
      absoluteDuration: sessionCookieSeconds,
      cookie: { secure: own.protocol === "https:" },
    },
    cookieHandler,
    // The credential is the ID token's only use.
    signer !== undefined,
  );

  const auth0 = new ServerClient<CookieJar>({
    domain: options.auth0.domain,
    clientId: options.client.clientId,
    clientSecret: options.client.clientSecret,
    authorizationParams: {
      scope,
      redirect_uri: new URL("/auth/callback", own).href,
    },
    transactionIdentifier: transactionCookie,
    stateIdentifier: sessionCookie,
    transactionStore,
    stateStore,
    customFetch: options.customFetch,
  });

  /** This request's Session, if its cookie has one. */
  async function session(jar: CookieJar) {
    return stateStore.get(sessionCookie, jar).catch((error) => {
      // Past its hour: the cookie's own expiry, checked on decryption.
      if (error?.code === "ERR_JWT_EXPIRED") return undefined;
      throw error;
    });
  }

  /** Auth0's `sid` for a Session, the same in every package's ID token. */
  function sidOf(state: Awaited<ReturnType<typeof session>>) {
    const sid = state?.internal?.sid ?? state?.user?.sid;
    return typeof sid === "string" && sid ? sid : undefined;
  }

  function isSessionCookie(name: string) {
    return name.startsWith(sessionCookie);
  }

  const setup = options.impersonation;
  const startsImpersonation: StartingSetup | undefined =
    can.impersonation === "starts" && setup?.isAdministrator
      ? { ...setup, isAdministrator: setup.isAdministrator }
      : undefined;

  const checkShells = stage
    ? credentialCheck({
        app: options.name,
        stage,
        publicKeys: options.credential
          ? parsePublicKeys(options.credential.publicKeys)
          : undefined,
        auth0: options.auth0,
        record,
        impersonations: setup?.record,
        customFetch: options.customFetch,
      })
    : notConfiguredCheck;
  const checkGateways = stage
    ? gatewayCredentialCheck({
        app: options.name,
        stage,
        link: options.gatewayCredential,
        auth0Domain: options.auth0.domain,
        customFetch: options.customFetch,
      })
    : notConfiguredCheck;

  const checkHomes = stage
    ? homeCredentialCheck({
        app: options.name,
        stage,
        link: options.homeCredential,
        auth0Domain: options.auth0.domain,
        record,
        impersonations: setup?.record,
        customFetch: options.customFetch,
      })
    : notConfiguredCheck;

  return {
    /**
     * Checks a credential signed for this App on this stage, by the Shell
     * (ADR 0091), giving the User and `sid` a page's request would, or by
     * the gateway (ADR 0101), giving the User alone; or says why it's
     * refused. Without the stage, or what it checks that kind by, it
     * refuses every one.
     */
    checkCredential: (credential: string): Promise<CheckedCredential> =>
      saysGateway(credential)
        ? checkGateways(credential)
        : checkShells(credential),

    /**
     * Checks a credential Home signed for this App on this stage (ADR
     * 0107), as {@link checkCredential} does the Shell's. Apart from it, so
     * an App takes Home's only where it asks for one.
     */
    checkHomeCredential: (credential: string): Promise<CheckedCredential> =>
      checkHomes(credential),

    /**
     * A credential that proves a signed-in Session's own User to `app` on
     * this stage (ADR 0091), good for a minute: one for each call. None
     * without the stage and a signing key, which only the Shell and Home
     * have, or for a Session with no ID token, which began before the
     * package kept them and gets one by signing in again.
     */
    async credentialFor(
      { idToken }: SignedIn,
      app: string,
    ): Promise<IssuedCredential> {
      if (!stage || !signer) {
        return { kind: "unavailable", reason: "not-configured" };
      }
      if (!idToken) return { kind: "unavailable", reason: "no-id-token" };
      return {
        kind: "credential",
        credential: await signer.sign({
          privateKey: signer.privateKey,
          stage,
          app,
          idToken,
        }),
      };
    },

    /**
     * Whether a request comes from a page of this package's own, by its
     * `Origin` ({@link fromOrigin}).
     */
    fromOwnOrigin: (request: Request) => fromOrigin(request, options.url),

    /** What this package's sign-in does, given its role. */
    can,
    signOutUrl,
    record,
    /**
     * Impersonation, if it's on and this package starts them (`can`): what
     * its routes work with.
     */
    startsImpersonation,

    /**
     * Whether a signed-in Session is offered "Sign in as…": this package
     * starts Impersonations, none is running, and the Session's own User is
     * an Administrator, as FGA says. Not offered when FGA can't say: the
     * page goes on without it, and the failure is logged.
     */
    async offersImpersonation(session: SignedIn) {
      if (!startsImpersonation || session.impersonated) return false;
      try {
        return await startsImpersonation.isAdministrator(session.user.email);
      } catch (error) {
        // Only its name: an SDK's error may hold the request, and the email.
        console.error(
          `Couldn't ask whether to offer Impersonation: ${errorName(error)}`,
        );
        return false;
      }
    },
    loopGuard: createLoopGuard(
      loopGuardCookie,
      own.protocol === "https:",
      callbackCookies,
    ),
    /**
     * Who can frame this package's callback: the origins it may return to,
     * besides its own.
     */
    parentOrigins: [...allowedOrigins].filter(
      (origin) => origin !== own.origin,
    ),

    /** `returnTo` if it's on an allowed origin, otherwise this package's `/`. */
    safeReturnTo(returnTo: string | null | undefined) {
      try {
        const url = new URL(returnTo ?? "", own);
        if (allowedOrigins.has(url.origin)) return url.href;
      } catch {
        // Not a URL: fall through to `/`.
      }
      return new URL("/", own).href;
    },

    /**
     * This request's signed-in Session, if its cookie has one and it hasn't
     * been signed out, with the Impersonated User when Impersonation is on
     * and one is running. A signed-out Session's cookie is cleared through
     * `jar`, as is one without a `sid`, which the record can't vouch for.
     * Throws a {@link RecordError} if either record can't be read.
     */
    async signedIn(jar: CookieJar): Promise<SignedIn | undefined> {
      const state = await session(jar);
      const claims = state?.user;
      if (!claims) return undefined;
      const sid = sidOf(state);
      const ended = sid
        ? await record.hasEnded(sid).catch((error) => {
            throw new RecordError(error);
          })
        : true;
      if (!sid || ended) {
        await stateStore.delete(sessionCookie, jar);
        return undefined;
      }
      const user: User = {
        id: claims.sub,
        name: String(claims.name ?? claims.email ?? claims.sub),
        email: String(claims.email ?? ""),
      };
      // Only once the Session is known not to have ended: an Impersonation
      // ends with its Session.
      const impersonated = await options.impersonation?.record
        .read(sid)
        .catch((error) => {
          throw new RecordError(error);
        });
      const authTime = claims.auth_time;
      const { idToken } = state;
      return {
        sid,
        user,
        ...(idToken && { idToken }),
        ...(impersonated && { impersonated }),
        ...(typeof authTime === "number" && {
          signedInAt: new Date(authTime * 1000),
        }),
      };
    },

    /**
     * This request's signed-in Session, with its `sid` if it has one, or
     * undefined if there's none to read.
     */
    async currentSession(jar: CookieJar) {
      const state = await session(jar).catch(() => undefined);
      return state?.user ? { sid: sidOf(state) } : undefined;
    },

    /** Clears this package's Session cookie through `jar`. */
    async clearSession(jar: CookieJar) {
      await stateStore.delete(sessionCookie, jar);
    },

    /**
     * Auth0's authorize URL for a sign-in: silent with `prompt=none`, or
     * asking for the password again, however recent Auth0's Session, with
     * `prompt=login` and `max_age=0`, which also has Auth0 put `auth_time`
     * in the ID token.
     */
    async startSignIn(appState: SignInState, jar: CookieJar) {
      const authorizationParams = appState.reauthenticate
        ? { prompt: "login", max_age: 0 }
        : appState.silent
          ? { prompt: "none" }
          : undefined;
      jar.transaction = newTransaction();
      return auth0.startInteractiveLogin(
        {
          appState,
          authorizationParams: {
            ...authorizationParams,
            state: jar.transaction,
          },
        },
        jar,
      );
    },

    /**
     * The callback's jar. It hides any Session cookie the request already
     * has, so signing in starts a new Session (with its own hour) instead of
     * topping up the old one.
     */
    callbackJar(request: Request): CookieJar {
      const cookies = Object.fromEntries(
        Object.entries(readCookies(request)).filter(
          ([name]) => !isSessionCookie(name),
        ),
      );
      const state = new URL(request.url).searchParams.get("state");
      return {
        cookies,
        setCookies: [],
        ...(state && isTransaction(state) && { transaction: state }),
      };
    },

    /** How the sign-in the callback finishes started, if it can tell. */
    async startedSignIn(jar: CookieJar) {
      const started = (await transactionStore
        .get(transactionCookie, jar)
        .catch(() => undefined)) as { appState?: SignInState } | undefined;
      return started?.appState;
    },

    /** Forgets a sign-in that won't finish. */
    async dropSignIn(jar: CookieJar) {
      await transactionStore.delete(transactionCookie, jar);
    },

    /**
     * Finishes a sign-in at Auth0 from the callback's `search`, setting the
     * new Session's cookie through `jar`. Returns how it started and the new
     * Session's `sid`. Throws if Auth0 refuses.
     */
    async finishSignIn(search: string, jar: CookieJar) {
      // The `state` named this sign-in's transaction (`callbackJar`); the
      // library expects none, so would refuse the callback for it.
      const params = new URLSearchParams(search);
      params.delete("state");
      const { appState } = await auth0.completeInteractiveLogin<SignInState>(
        new URL(`/auth/callback?${params}`, own),
        jar,
      );
      // The Session it's about to set, read back from its `Set-Cookie`s.
      const cookies: Record<string, string> = {};
      for (const header of jar.setCookies) {
        const [pair] = header.split(";");
        const at = pair.indexOf("=");
        const name = pair.slice(0, at);
        if (isSessionCookie(name)) cookies[name] = pair.slice(at + 1);
      }
      const sid = sidOf(await session({ cookies, setCookies: [] }));
      return { appState, sid };
    },

    /** Takes back the new Session's cookie a finished sign-in set. */
    dropNewSession(jar: CookieJar) {
      jar.setCookies = jar.setCookies.filter(
        (header) => !isSessionCookie(header),
      );
    },
  };
}
