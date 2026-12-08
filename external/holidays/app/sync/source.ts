/**
 * Where Sync takes Holidays from, in Sync's own shape: the real HolidayAPI
 * client, or the in-memory fake (`fake-source.ts`) in tests and Isolation.
 */
export interface Source {
  /**
   * Every Country the source knows, with its Regions. Codes it lists that
   * aren't `@poc/ui`'s Countries (HolidayAPI's `UN` and `XK`) are ignored.
   */
  countries(): Promise<SourceCountry[]>;

  /**
   * The public Holidays of `countries` (at most 10, alpha-2 codes) in
   * `year`, with their Regions. Throws a `SourceError` when the source
   * answers with an error, and anything else when it can't be reached.
   */
  holidays(countries: string[], year: number): Promise<SourceHoliday[]>;
}

/** A Country as the source lists it. */
export interface SourceCountry {
  /** Its ISO 3166-1 alpha-2 code. */
  country: string;
  /**
   * Its Regions: their ISO 3166-2 codes (`GB-ENG`) and English names. A
   * grouping (`GB-EAW`) among them isn't a Region, and is ignored.
   */
  regions: { code: string; name: string }[];
}

/** A Holiday as the source lists it. */
export interface SourceHoliday {
  /** The source's own id, stable for a Country across years. */
  uuid: string;
  /** Its Country's alpha-2 code. */
  country: string;
  name: string;
  /** `YYYY-MM-DD`. */
  date: string;
  /** `YYYY-MM-DD`, when it's taken on another day. */
  observed?: string | null;
  /**
   * The ISO 3166-2 codes of the Regions it's kept in, or of groupings of
   * them (`GB-EAW`): none means nationwide.
   */
  regions: string[];
}

/** The source answered with an error, with its HTTP status. */
export class SourceError extends Error {
  readonly status: number;

  constructor(status: number, message = `the source answered ${status}`) {
    super(message);
    this.name = "SourceError";
    this.status = status;
  }
}
