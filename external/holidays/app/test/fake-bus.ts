import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

/** An entry PutEvents put on the Bus, as the request carried it. */
export interface PutEntry {
  EventBusName: string;
  Source: string;
  DetailType: string;
  Detail: string;
}

/**
 * A fake EventBridge endpoint on a local port, pointed at by
 * `AWS_ENDPOINT_URL_EVENTBRIDGE`, so `@poc/events`' EventBridge publisher
 * puts its Events here. `entries` holds every entry it was sent; `status`
 * is what it answers, `500` to refuse every request; `onPut`, if set, runs
 * on each request before it answers.
 */
export async function fakeBus() {
  const bus = {
    entries: [] as PutEntry[],
    status: 200,
    onPut: undefined as (() => Promise<void>) | undefined,
    close: () => new Promise<void>((done) => server.close(() => done())),
  };
  const server = createServer((request, response) => {
    let body = "";
    request.on("data", (chunk) => (body += chunk));
    request.on("end", async () => {
      const { Entries } = JSON.parse(body) as { Entries: PutEntry[] };
      bus.entries.push(...Entries);
      await bus.onPut?.();
      response.writeHead(bus.status, {
        "content-type": "application/x-amz-json-1.1",
      });
      response.end(
        JSON.stringify(
          bus.status === 200
            ? {
                FailedEntryCount: 0,
                Entries: Entries.map((_, index) => ({ EventId: `e${index}` })),
              }
            : { __type: "InternalException", message: "down" },
        ),
      );
    });
  });
  await new Promise<void>((done) => server.listen(0, done));
  const { port } = server.address() as AddressInfo;
  Object.assign(process.env, {
    AWS_ENDPOINT_URL_EVENTBRIDGE: `http://localhost:${port}`,
    AWS_REGION: "eu-west-2",
    AWS_ACCESS_KEY_ID: "test",
    AWS_SECRET_ACCESS_KEY: "test",
  });
  return bus;
}
