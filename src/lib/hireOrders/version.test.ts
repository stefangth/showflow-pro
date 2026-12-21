import { describe, it, expect } from "vitest";
import { isNewerVersion } from "./version";

describe("isNewerVersion", () => {
  it("compares Postgres timestamps down to the microsecond", () => {
    expect(isNewerVersion("2026-01-10T09:00:00.000002+00:00", "2026-01-10T09:00:00.000001+00:00")).toBe(true);
    expect(isNewerVersion("2026-01-10T09:00:00.000001+00:00", "2026-01-10T09:00:00.000002+00:00")).toBe(false);
    expect(isNewerVersion("2026-01-10T09:00:00.000001+00:00", "2026-01-10T09:00:00.000001+00:00")).toBe(false);
  });

  it("handles trimmed fractions, a missing fraction and other offsets", () => {
    // Postgres drops trailing zeros: .5 is 500000 microseconds.
    expect(isNewerVersion("2026-01-10T09:00:00.5+00:00", "2026-01-10T09:00:00.123456+00:00")).toBe(true);
    expect(isNewerVersion("2026-01-10T09:00:00.000001+00:00", "2026-01-10T09:00:00+00:00")).toBe(true);
    expect(isNewerVersion("2026-01-10T10:00:00.000001+01:00", "2026-01-10T09:00:00+00:00")).toBe(true);
    expect(isNewerVersion("2026-01-10T09:00:01Z", "2026-01-10T09:00:00.999999Z")).toBe(true);
  });

  it("is false when either side does not parse", () => {
    expect(isNewerVersion("nonsense", "2026-01-10T09:00:00Z")).toBe(false);
    expect(isNewerVersion("2026-01-10T09:00:00Z", "nonsense")).toBe(false);
  });
});
