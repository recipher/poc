import { z } from "zod";

import {
  SourceError,
  type Source,
  type SourceCountry,
  type SourceHoliday,
} from "./source.ts";

/** HolidayAPI's v1 API. */
const holidayApiUrl = "https://holidayapi.com/v1";

export interface HolidayApiOptions {
  /** Our HolidayAPI key. */
  key: string;
  /** Makes the calls: the global `fetch` by default, a stub in tests. */
  fetch?: typeof globalThis.fetch;
}

/** What `/countries` answers, as far as Sync reads it. */
const countriesBody = z.object({
  countries: z.array(
    z.object({
      code: z.string(),
      subdivisions: z
        .array(z.object({ code: z.string(), name: z.string() }))
        .default([]),
    }),
  ),
});

/** What `/holidays` answers, as far as Sync reads it. */
const holidaysBody = z.object({
  holidays: z.array(
    z.object({
      uuid: z.string(),
      /** Its Country's alpha-2 code, or its Region's ISO 3166-2 code. */
      country: z.string(),
      name: z.string(),
      date: z.string(),
      observed: z.string().nullish(),
      /** The Regions it's kept in: none means all of them. */
      subdivisions: z.array(z.string()).default([]),
    }),
  ),
});

/** What HolidayAPI answers with an error: `{ status, requests, error }`. */
const errorBody = z.object({ error: z.string() });

/**
 * `response`'s error as the source's, with HolidayAPI's words when it gave
 * them. Never the URL, which holds our key.
 */
async function sourceError(path: string, response: Response) {
  const body = errorBody.safeParse(await response.json().catch(() => null));
  const words = body.success ? `: ${body.data.error}` : "";
  return new SourceError(
    response.status,
    `HolidayAPI answered ${response.status} to /${path}${words}`,
  );
}

/**
 * The real source: HolidayAPI, with our licence key. Every call asks only
 * for public Holidays, with their subdivisions (Regions).
 */
export function holidayApiSource({
  key,
  fetch = globalThis.fetch,
}: HolidayApiOptions): Source {
  /** Calls `path` with `params`, and parses the answer with `schema`. */
  async function call<T>(
    path: string,
    params: Record<string, string>,
    schema: z.ZodType<T>,
  ): Promise<T> {
    const url = new URL(`${holidayApiUrl}/${path}`);
    url.search = new URLSearchParams({
      key,
      ...params,
      public: "true",
      subdivisions: "true",
    }).toString();
    const response = await fetch(url);
    if (!response.ok) throw await sourceError(path, response);
    return schema.parse(await response.json());
  }

  return {
    async countries(): Promise<SourceCountry[]> {
      const { countries } = await call("countries", {}, countriesBody);
      return countries.map(({ code, subdivisions }) => ({
        country: code,
        regions: subdivisions.map(({ code, name }) => ({ code, name })),
      }));
    },

    async holidays(countries, year): Promise<SourceHoliday[]> {
      const { holidays } = await call(
        "holidays",
        { country: countries.join(","), year: String(year) },
        holidaysBody,
      );
      return holidays.map((holiday) => {
        // A Region's own Holiday may name the Region as its `country`.
        const [country] = holiday.country.split("-");
        const region = country !== holiday.country;
        return {
          uuid: holiday.uuid,
          country,
          name: holiday.name,
          date: holiday.date,
          observed: holiday.observed ?? null,
          regions:
            region && holiday.subdivisions.length === 0
              ? [holiday.country]
              : holiday.subdivisions,
        };
      });
    },
  };
}
