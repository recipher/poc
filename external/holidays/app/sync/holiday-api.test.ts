// @vitest-environment node
import { describe, expect, it } from "vitest";

import { holidayApiSource } from "./holiday-api.ts";
import { SourceError } from "./source.ts";

const key = "test-key-0000";

/** A response in HolidayAPI's shape: `status`, `requests` and the rest. */
function answer(status: number, body: Record<string, unknown>) {
  return Response.json(
    {
      status,
      requests: { used: 27, available: 999973, resets: "2027-01-01 00:00:00" },
      ...body,
    },
    { status },
  );
}

/**
 * A stubbed `fetch` that answers every call with `respond`'s response, and
 * records the URLs it was called with.
 */
function stubFetch(respond: (url: URL) => Response | Promise<Response>) {
  const urls: URL[] = [];
  const fetch = async (input: string | URL | Request) => {
    const url = new URL(input instanceof Request ? input.url : input);
    urls.push(url);
    return respond(url);
  };
  return { fetch: fetch as typeof globalThis.fetch, urls };
}

describe("the HolidayAPI client", () => {
  describe("countries", () => {
    it("lists each Country with its Regions, codes and English names", async () => {
      const { fetch } = stubFetch(() =>
        answer(200, {
          countries: [
            {
              code: "GB",
              name: "United Kingdom",
              codes: { "alpha-2": "GB", "alpha-3": "GBR", numeric: 826 },
              languages: ["en"],
              currencies: [{ alpha: "GBP" }],
              flag: "https://flagsapi.com/GB/flat/64.png",
              weekend: [{ name: "Saturday", numeric: 6 }],
              subdivisions: [
                {
                  code: "GB-EAW",
                  name: "England and Wales",
                  languages: ["en"],
                },
                { code: "GB-SCT", name: "Scotland", languages: ["en"] },
              ],
            },
            {
              code: "FR",
              name: "France",
              languages: ["fr"],
              subdivisions: [],
            },
          ],
        }),
      );

      const countries = await holidayApiSource({ key, fetch }).countries();

      expect(countries).toEqual([
        {
          country: "GB",
          regions: [
            { code: "GB-EAW", name: "England and Wales" },
            { code: "GB-SCT", name: "Scotland" },
          ],
        },
        { country: "FR", regions: [] },
      ]);
    });

    it("asks for public Holidays' Countries, with their subdivisions, with our key", async () => {
      const { fetch, urls } = stubFetch(() => answer(200, { countries: [] }));

      await holidayApiSource({ key, fetch }).countries();

      expect(urls).toHaveLength(1);
      expect(urls[0].origin + urls[0].pathname).toBe(
        "https://holidayapi.com/v1/countries",
      );
      expect(Object.fromEntries(urls[0].searchParams)).toEqual({
        key,
        public: "true",
        subdivisions: "true",
      });
    });
  });

  describe("holidays", () => {
    /** A holiday in HolidayAPI's shape. */
    function holiday(fields: Record<string, unknown>) {
      return {
        public: true,
        weekday: {
          date: { name: "Friday", numeric: "5" },
          observed: { name: "Friday", numeric: "5" },
        },
        ...fields,
      };
    }

    it("lists the Holidays with their Regions and Observed dates", async () => {
      const { fetch } = stubFetch(() =>
        answer(200, {
          holidays: [
            holiday({
              name: "Christmas Day",
              date: "2027-12-25",
              observed: "2027-12-27",
              country: "GB",
              uuid: "6bd0a5d7-3d2c-4a52-8d0b-4b5a3c0c1e01",
              subdivisions: [],
            }),
            holiday({
              name: "St Andrew's Day",
              date: "2027-11-30",
              observed: "2027-11-30",
              country: "GB",
              uuid: "0c3a2f7e-6a4b-4d55-9f3e-2b1d9e8c7a02",
              subdivisions: ["GB-SCT"],
            }),
            holiday({
              name: "Washington's Birthday",
              date: "2027-02-15",
              observed: "2027-02-15",
              country: "US",
              uuid: "f1e2d3c4-b5a6-4978-8a9b-0c1d2e3f4a03",
              subdivisions: ["US-MA", "US-VA"],
            }),
          ],
        }),
      );

      const holidays = await holidayApiSource({ key, fetch }).holidays(
        ["GB", "US"],
        2027,
      );

      expect(holidays).toEqual([
        {
          uuid: "6bd0a5d7-3d2c-4a52-8d0b-4b5a3c0c1e01",
          country: "GB",
          name: "Christmas Day",
          date: "2027-12-25",
          observed: "2027-12-27",
          regions: [],
        },
        {
          uuid: "0c3a2f7e-6a4b-4d55-9f3e-2b1d9e8c7a02",
          country: "GB",
          name: "St Andrew's Day",
          date: "2027-11-30",
          observed: "2027-11-30",
          regions: ["GB-SCT"],
        },
        {
          uuid: "f1e2d3c4-b5a6-4978-8a9b-0c1d2e3f4a03",
          country: "US",
          name: "Washington's Birthday",
          date: "2027-02-15",
          observed: "2027-02-15",
          regions: ["US-MA", "US-VA"],
        },
      ]);
    });

    it("takes a Holiday without subdivisions or an Observed date as nationwide on its date", async () => {
      const { fetch } = stubFetch(() =>
        answer(200, {
          holidays: [
            holiday({
              name: "Bastille Day",
              date: "2027-07-14",
              country: "FR",
              uuid: "a0b1c2d3-e4f5-4a6b-8c7d-9e0f1a2b3c04",
            }),
          ],
        }),
      );

      const holidays = await holidayApiSource({ key, fetch }).holidays(
        ["FR"],
        2027,
      );

      expect(holidays).toEqual([
        {
          uuid: "a0b1c2d3-e4f5-4a6b-8c7d-9e0f1a2b3c04",
          country: "FR",
          name: "Bastille Day",
          date: "2027-07-14",
          observed: null,
          regions: [],
        },
      ]);
    });

    it("takes a Holiday that names a Region as its country as that Region's, in its Country", async () => {
      const { fetch } = stubFetch(() =>
        answer(200, {
          holidays: [
            holiday({
              name: "St Andrew's Day",
              date: "2027-11-30",
              observed: "2027-11-30",
              country: "GB-SCT",
              uuid: "0c3a2f7e-6a4b-4d55-9f3e-2b1d9e8c7a02",
              subdivisions: [],
            }),
          ],
        }),
      );

      const holidays = await holidayApiSource({ key, fetch }).holidays(
        ["GB"],
        2027,
      );

      expect(holidays).toEqual([
        {
          uuid: "0c3a2f7e-6a4b-4d55-9f3e-2b1d9e8c7a02",
          country: "GB",
          name: "St Andrew's Day",
          date: "2027-11-30",
          observed: "2027-11-30",
          regions: ["GB-SCT"],
        },
      ]);
    });

    it("asks for the Countries' public Holidays in the year, with their subdivisions, in one call", async () => {
      const { fetch, urls } = stubFetch(() => answer(200, { holidays: [] }));

      await holidayApiSource({ key, fetch }).holidays(["FR", "GB", "US"], 2027);

      expect(urls).toHaveLength(1);
      expect(urls[0].origin + urls[0].pathname).toBe(
        "https://holidayapi.com/v1/holidays",
      );
      expect(Object.fromEntries(urls[0].searchParams)).toEqual({
        key,
        country: "FR,GB,US",
        year: "2027",
        public: "true",
        subdivisions: "true",
      });
    });
  });

  describe("errors", () => {
    /** What `call` rejects with. */
    async function rejection(call: Promise<unknown>) {
      try {
        await call;
      } catch (error) {
        return error;
      }
      throw new Error("expected it to reject");
    }

    it.each([
      [401, "Invalid API key."],
      [402, "Upgrade required or account delinquent."],
      [429, "Monthly request limit reached."],
      [400, "The year parameter is required."],
      [500, "Internal server error."],
    ])(
      "answers a %i as the source's error, with HolidayAPI's words but not our key",
      async (status, words) => {
        const { fetch } = stubFetch(() => answer(status, { error: words }));
        const source = holidayApiSource({ key, fetch });

        for (const call of [
          source.countries(),
          source.holidays(["GB"], 2027),
        ]) {
          const error = await rejection(call);
          expect(error).toBeInstanceOf(SourceError);
          expect((error as SourceError).status).toBe(status);
          expect((error as SourceError).message).toContain(words);
          expect((error as SourceError).message).not.toContain(key);
        }
      },
    );

    it("answers an error that isn't HolidayAPI's shape as the source's error", async () => {
      const { fetch } = stubFetch(
        () =>
          new Response("<html>Bad Gateway</html>", {
            status: 502,
            headers: { "content-type": "text/html" },
          }),
      );

      const error = await rejection(
        holidayApiSource({ key, fetch }).holidays(["GB"], 2027),
      );

      expect(error).toBeInstanceOf(SourceError);
      expect((error as SourceError).status).toBe(502);
    });

    it("lets a failure to reach HolidayAPI through as other than the source's error", async () => {
      const { fetch } = stubFetch(() => {
        throw new TypeError("fetch failed");
      });

      const error = await rejection(
        holidayApiSource({ key, fetch }).holidays(["GB"], 2027),
      );

      expect(error).toBeInstanceOf(TypeError);
      expect(error).not.toBeInstanceOf(SourceError);
    });
  });
});
