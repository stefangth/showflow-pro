import { describe, expect, it } from "vitest";
import {
  FEATURE_KEYS,
  FEATURE_REGISTRY,
  LANGUAGE_FEATURE_KEYS,
  MODULE_FEATURE_KEYS,
  enabledFeatures,
  isFeatureEnabled,
} from "./entitlements";

describe("entitlements registry", () => {
  it("registers booking_flow default-on and hire_orders default-off", () => {
    expect(FEATURE_REGISTRY.booking_flow.defaultEnabled).toBe(true);
    expect(FEATURE_REGISTRY.hire_orders.defaultEnabled).toBe(false);
    expect(FEATURE_KEYS).toEqual(["booking_flow", "hire_orders", "language_packages", "run_of_show"]);
  });
  it("run_of_show ships dark (defaults off when no row exists)", () => {
    expect(FEATURE_REGISTRY.run_of_show.defaultEnabled).toBe(false);
    expect(isFeatureEnabled([], "run_of_show")).toBe(false);
    expect(enabledFeatures([{ feature: "run_of_show", enabled: true }])).toContain("run_of_show");
  });
  it("language_packages ships dark (defaults off when no row exists)", () => {
    expect(isFeatureEnabled([], "language_packages")).toBe(false);
    expect(enabledFeatures([{ feature: "language_packages", enabled: true }]))
      .toContain("language_packages");
  });
  it("falls back to registry defaults when no row exists", () => {
    expect(enabledFeatures([])).toEqual(new Set(["booking_flow"]));
  });
  it("row wins over default in both directions", () => {
    const rows = [
      { feature: "booking_flow", enabled: false },
      { feature: "hire_orders", enabled: true },
    ];
    expect(isFeatureEnabled(rows, "booking_flow")).toBe(false);
    expect(isFeatureEnabled(rows, "hire_orders")).toBe(true);
  });
  it("ignores unknown feature rows", () => {
    expect(enabledFeatures([{ feature: "mystery", enabled: true }])).toEqual(new Set(["booking_flow"]));
  });
});

describe("module and language grouping", () => {
  it("lists language packages apart from the modules", () => {
    expect(LANGUAGE_FEATURE_KEYS).toEqual(["language_packages"]);
    expect(MODULE_FEATURE_KEYS).not.toContain("language_packages");
  });

  it("covers every feature key exactly once", () => {
    expect([...MODULE_FEATURE_KEYS, ...LANGUAGE_FEATURE_KEYS].sort()).toEqual([...FEATURE_KEYS].sort());
  });
});
