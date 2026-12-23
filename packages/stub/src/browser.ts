// A browser's part in a sign-in at the stub, for a test without a browser:
// it follows the stub's redirects, keeps its cookies and picks the User on
// the sign-in form.

/**
 * Signs `user` (their id at the stub) in for an authorize URL, and returns
 * where the stub sends the browser back to, with its code or error. Its
 * cookies stay in `cookies`, for a test that goes on in the same browser.
 */
export async function signInAt(
  authorizeUrl: URL,
  user: string,
  cookies = new Map<string, string>(),
): Promise<URL> {
  let url = authorizeUrl;
  let form: URLSearchParams | undefined;

  for (let hops = 0; hops < 10; hops++) {
    if (url.origin !== authorizeUrl.origin) return url;
    const response = await fetch(url, {
      method: form ? "POST" : "GET",
      body: form,
      headers: {
        cookie: [...cookies]
          .map(([name, value]) => `${name}=${value}`)
          .join("; "),
      },
      redirect: "manual",
    });
    for (const cookie of response.headers.getSetCookie()) {
      const [, name, value] = /^([^=]+)=([^;]*)/.exec(cookie)!;
      cookies.set(name, value);
    }
    const location = response.headers.get("location");
    if (location) {
      url = new URL(location, url);
      form = undefined;
      continue;
    }
    const action = /<form method="post" action="([^"]+)"/.exec(
      await response.text(),
    )?.[1];
    if (!action) break;
    url = new URL(action, url);
    form = new URLSearchParams({ user });
  }
  throw new Error(`The stub stopped at ${url.pathname}, signing no one in.`);
}
