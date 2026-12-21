import { describe, it, expect } from "vitest";
import { applyInlineFieldEdit } from "./inlineEdit";
import type { OrderData } from "./types";

const base: OrderData = {
  artist_name: { value: "Lena Hoffmann", source: "showflow" },
  venue: { value: "Theater am Park", source: "showflow" },
  fee: { value: "1500.00", source: "showflow" },
  currency: { value: "EUR", source: "default" },
  fee_basis: { value: "per_date", source: "showflow" },
  fee_per_date: { value: "500.00", source: "showflow" },
};

describe("applyInlineFieldEdit", () => {
  it("writes the value as manual and leaves other fields alone", () => {
    const p = applyInlineFieldEdit(base, "venue", "Halle 3", "EUR");
    expect(p.data.venue).toEqual({ value: "Halle 3", source: "manual" });
    expect(p.data.artist_name).toEqual(base.artist_name);
  });

  it("trims what was typed", () => {
    expect(applyInlineFieldEdit(base, "venue", "  Halle 3 ", "EUR").data.venue?.value).toBe("Halle 3");
  });

  it("an emptied value stays an explicit manual blank", () => {
    expect(applyInlineFieldEdit(base, "venue", "", "EUR").data.venue).toEqual({ value: "", source: "manual" });
  });

  it("an emptied fee writes fee_amount null", () => {
    const p = applyInlineFieldEdit(base, "fee", "", "EUR");
    expect(p.data.fee).toEqual({ value: "", source: "manual" });
    expect(p.fee_amount).toBeNull();
  });

  it("a fee that is not a plain number writes fee_amount null, not NaN", () => {
    expect(applyInlineFieldEdit(base, "fee", "1.200,50", "EUR").fee_amount).toBeNull();
    const legacy = { ...base, fee: { value: "1.200,50", source: "sheet" as const } };
    expect(applyInlineFieldEdit(legacy, "venue", "Halle 3", "EUR").fee_amount).toBeNull();
  });
  it("typed show times are saved as a list", () => {
    expect(applyInlineFieldEdit(base, "sessions", "19:00 · 21:00", "EUR").data.sessions?.value).toEqual(["19:00", "21:00"]);
    expect(applyInlineFieldEdit(base, "sessions", "19:00, 21:00", "EUR").data.sessions?.value).toEqual(["19:00", "21:00"]);
    expect(applyInlineFieldEdit(base, "sessions", "", "EUR").data.sessions?.value).toEqual([]);
  });
  it("a changed fee drops fee_basis and fee_per_date", () => {
    const p = applyInlineFieldEdit(base, "fee", "1200", "EUR");
    expect(p.fee_amount).toBe(1200);
    expect(p.data.fee_basis).toBeUndefined();
    expect(p.data.fee_per_date).toBeUndefined();
  });

  it("the same fee in another spelling keeps them", () => {
    const p = applyInlineFieldEdit(base, "fee", "1500", "EUR");
    expect(p.data.fee_basis).toEqual(base.fee_basis);
    expect(p.data.fee_per_date).toEqual(base.fee_per_date);
  });

  it("an edit to another field keeps the fee breakdown and fee_amount", () => {
    const p = applyInlineFieldEdit(base, "venue", "Halle 3", "EUR");
    expect(p.data.fee_basis).toEqual(base.fee_basis);
    expect(p.fee_amount).toBe(1500);
  });

  it("currency comes from the data, then the order, then EUR", () => {
    expect(applyInlineFieldEdit(base, "venue", "x", "USD").fee_currency).toBe("EUR");
    const noCur: OrderData = { ...base, currency: undefined };
    expect(applyInlineFieldEdit(noCur, "venue", "x", "CHF").fee_currency).toBe("CHF");
    expect(applyInlineFieldEdit(noCur, "venue", "x", null).fee_currency).toBe("EUR");
  });

  it("does not send terms_variant", () => {
    expect("terms_variant" in applyInlineFieldEdit(base, "venue", "x", "EUR")).toBe(false);
  });

  it("tags a copied-back value showflow", () => {
    expect(applyInlineFieldEdit(base, "venue", "Theater am Park", "EUR", "showflow").data.venue?.source).toBe("showflow");
  });
});
