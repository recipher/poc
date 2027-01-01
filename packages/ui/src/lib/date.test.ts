import { afterEach, describe, expect, it, vi } from "vitest";

import {
  formatDate,
  formatDateInFull,
  formatDateRange,
  formatMonth,
  isDate,
  isoDay,
} from "./date";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("a date", () => {
  it("reads as its day, short month and year", () => {
    expect(formatDate("2026-09-05")).toBe("5 Sep 2026");
    expect(formatDate("2026-12-25")).toBe("25 Dec 2026");
  });

  it("gains its weekday, with no comma", () => {
    expect(formatDate("2026-09-05", { weekday: true })).toBe("Sat 5 Sep 2026");
  });

  it("drops its year where that's already on show", () => {
    expect(formatDate("2026-09-05", { year: false })).toBe("5 Sep");
    expect(formatDate("2026-09-05", { weekday: true, year: false })).toBe(
      "Sat 5 Sep",
    );
  });

  it("reads in full for a heading or a screen reader", () => {
    expect(formatDateInFull("2026-09-05")).toBe("Saturday 5 September 2026");
  });

  it("reads as its month for a calendar heading", () => {
    expect(formatMonth("2026-09-05")).toBe("September 2026");
  });

  // 14 hours ahead of UTC, and 11 behind.
  it.each(["Pacific/Kiritimati", "Pacific/Pago_Pago", "Europe/London"])(
    "never shifts by a day for a reader in %s",
    (zone) => {
      vi.stubEnv("TZ", zone);

      for (const iso of ["2026-01-01", "2026-03-29", "2026-12-31"]) {
        const [year, , day] = iso.split("-").map(Number);
        expect(formatDate(iso)).toMatch(new RegExp(`^${day} .* ${year}$`));
      }
      expect(formatDateInFull("2026-01-01")).toBe("Thursday 1 January 2026");
      expect(formatMonth("2026-01-01")).toBe("January 2026");
      expect(formatDateRange("2026-01-01", "2026-01-31")).toBe("1–31 Jan");
    },
  );
});

describe("a range of dates", () => {
  it("says only once what its ends share", () => {
    expect(formatDateRange("2026-08-04", "2026-08-29")).toBe("4–29 Aug");
    expect(formatDateRange("2026-07-28", "2026-08-04")).toBe("28 Jul – 4 Aug");
    expect(formatDateRange("2026-12-28", "2027-01-04")).toBe(
      "28 Dec 2026 – 4 Jan 2027",
    );
  });

  it("tells the same month of two years apart", () => {
    expect(formatDateRange("2026-09-05", "2027-09-05")).toBe(
      "5 Sep 2026 – 5 Sep 2027",
    );
  });

  it("reads as a date when it's one day", () => {
    expect(formatDateRange("2026-08-04", "2026-08-04")).toBe("4 Aug");
  });
});

describe("the date of a calendar's day", () => {
  it.each(["Pacific/Kiritimati", "Pacific/Pago_Pago"])(
    "is the day the reader sees in %s",
    (zone) => {
      vi.stubEnv("TZ", zone);

      expect(isoDay(new Date(2026, 0, 5))).toBe("2026-01-05");
      expect(isoDay(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05");
    },
  );
});

describe("isDate", () => {
  it("takes only a real date", () => {
    expect(isDate("2026-02-28")).toBe(true);
    expect(isDate("2026-02-30")).toBe(false);
    expect(isDate("5 Sep 2026")).toBe(false);
  });
});
