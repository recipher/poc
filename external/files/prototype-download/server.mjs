// PROTOTYPE, throwaway (#1308): the Shell framing Files, and a stand-in for S3.
// Ports: 4800 the Shell, 4801 Files (other origin, same site), 4802 "S3" (another site).
// Nothing listens on 4803, for "S3 can't be reached".
// LAN=1 listens to the whole network, so that an iPhone can open it.
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { BlockList } from "node:net";
import { networkInterfaces } from "node:os";

const listenOn = process.env.LAN ? "::" : "127.0.0.1";
// Only this machine and its own networks: a public IPv6 address could be reached from anywhere.
const near = new BlockList();
for (const { address, cidr, family } of Object.values(networkInterfaces()).flat())
  if (cidr) near.addSubnet(address.split("%")[0], Number(cidr.split("/")[1]), family.toLowerCase());
const guard = (server) =>
  server.on("connection", (socket) => {
    const address = (socket.remoteAddress ?? "").split("%")[0].replace(/^::ffff:(?=\d+\.)/, "");
    if (!address || !near.check(address, address.includes(":") ? "ipv6" : "ipv4")) socket.destroy();
  });
const appPage = readFileSync(new URL("./app.html", import.meta.url), "utf8");
const downloads = []; // what Files would record

const hostOf = (request) => request.headers.host.split(":")[0];
// A different site from the page's, as S3 is: a name if the page is on an IP, and the reverse.
const s3Host = (host) =>
  host === "localhost" ? "127.0.0.1" : host === "127.0.0.1" ? "localhost" : (process.env.S3_HOST ?? "127.0.0.1");

const name = "Payslip – Zoë, June.pdf";
const pdf = Buffer.from(
  "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n",
);

const send = (response, status, type, body, headers = {}) => {
  response.writeHead(status, { "content-type": type, "cache-control": "no-store", ...headers });
  response.end(body);
};

// ---- the Shell
guard(createServer((request, response) => {
  const host = hostOf(request);
  if (request.url === "/favicon.ico") return send(response, 404, "text/plain", "");
  send(
    response, 200, "text/html; charset=utf-8",
    `<!doctype html><meta name=viewport content="width=device-width,initial-scale=1"><title>Shell (prototype)</title>
<style>body{margin:0;height:100dvh;display:flex;flex-direction:column;font:14px system-ui}header{padding:10px 14px;background:#18181b;color:#fff}iframe{flex:1;border:0;width:100%}</style>
<header>The Shell. Everything below is the Files frame.</header>
<iframe title="Files" src="http://${host}:4801/"></iframe>`,
  );
})).listen(4800, listenOn);

// ---- Files
const refusals = {
  recalled: [409, "This Transfer is no longer available."],
  ended: [403, "You no longer have access to this file."],
};
guard(createServer((request, response) => {
  const url = new URL(request.url, "http://app");
  const host = hostOf(request);
  if (url.pathname === "/") return send(response, 200, "text/html; charset=utf-8", appPage);
  if (url.pathname === "/sign-in")
    return send(response, 200, "text/html; charset=utf-8", "<title>Sign in</title><h1>Sign in</h1><p>(the sign-in page)</p>");
  if (url.pathname === "/log") return send(response, 200, "application/json", JSON.stringify(downloads));

  const match = /^\/download\/(\w+)$/.exec(url.pathname);
  if (!match) return send(response, 404, "text/plain", "Not found");
  const scenario = match[1];
  const wantsJson = request.headers.accept?.includes("application/json");

  if (scenario === "signedout")
    return wantsJson
      ? send(response, 401, "application/json", JSON.stringify({ message: "Your session has ended. Sign in again to download this." }))
      : send(response, 302, "text/plain", "", { location: "/sign-in" });
  if (refusals[scenario]) {
    const [status, message] = refusals[scenario];
    return wantsJson
      ? send(response, status, "application/json", JSON.stringify({ message }))
      : send(response, status, "text/html; charset=utf-8", `<title>Refused</title><h1 id=refusal>${message}</h1>`);
  }
  downloads.push({ scenario, method: request.method, at: new Date().toISOString() });
  const port = scenario === "unreachable" ? 4803 : 4802;
  const link = `http://${s3Host(host)}:${port}/bucket/${scenario}?X-Amz-Expires=60&X-Amz-Signature=fake`;
  if (wantsJson) return send(response, 200, "application/json", JSON.stringify({ link, name }));
  send(response, 303, "text/plain", "", { location: link });
})).listen(4801, listenOn);

// ---- "S3": the statuses and XML bodies S3 itself answers with
const s3Error = (code, message) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<Error><Code>${code}</Code><Message>${message}</Message><RequestId>PROTOTYPE</RequestId></Error>`;
guard(createServer((request, response) => {
  const cors = { "access-control-allow-origin": request.headers.origin ?? "*", vary: "Origin" };
  const scenario = new URL(request.url, "http://s3").pathname.split("/").pop();
  const fail = (status, code, message) => send(response, status, "application/xml", s3Error(code, message), cors);
  if (scenario === "expired") return fail(403, "AccessDenied", "Request has expired");
  if (scenario === "refused") return fail(403, "AccessDenied", "Access Denied");
  if (scenario === "missing") return fail(404, "NoSuchKey", "The specified key does not exist.");
  const headers = {
    ...cors,
    "content-type": "application/pdf",
    "content-disposition": `attachment; filename="Payslip.pdf"; filename*=UTF-8''${encodeURIComponent(name)}`,
  };
  if (scenario === "ok") return send(response, 200, "application/pdf", pdf, headers);
  if (scenario === "big" || scenario === "cutoff") {
    // 100 MB over about 5 seconds; "cutoff" drops the connection a fifth of the way in.
    const size = 100 * 1024 * 1024;
    const chunk = Buffer.alloc(1024 * 1024, 32);
    response.writeHead(200, { ...headers, "content-length": size });
    let sent = 0;
    const timer = setInterval(() => {
      if (scenario === "cutoff" && sent >= 20) return clearInterval(timer), response.destroy();
      if (sent === 100) return clearInterval(timer), response.end();
      response.write(sent === 0 ? Buffer.concat([pdf, chunk]).subarray(0, chunk.length) : chunk);
      sent++;
    }, 50);
    response.on("close", () => clearInterval(timer));
    return;
  }
  fail(404, "NoSuchKey", "The specified key does not exist.");
})).listen(4802, listenOn);

console.log("Open http://localhost:4800");
