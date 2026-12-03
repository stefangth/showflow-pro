import { describe, it, expect } from "vitest";
import { isSampleOrg, realOrgs, isSampleReadOnlyError, isSampleReadOnlyErrorAsync, SAMPLE_RETURN_KEY } from "./sample";

describe("sample helpers", () => {
  it("isSampleOrg", () => {
    expect(isSampleOrg(null)).toBe(false);
    expect(isSampleOrg({})).toBe(false);
    expect(isSampleOrg({ sample_kind: null })).toBe(false);
    expect(isSampleOrg({ sample_kind: "staffing" })).toBe(true);
  });
  it("realOrgs drops samples and keeps order", () => {
    const orgs = [{ id: "a" }, { id: "s", sample_kind: "staffing" }, { id: "b", sample_kind: null }];
    expect(realOrgs(orgs).map((o) => o.id)).toEqual(["a", "b"]);
  });
  it("has a stable return key", () => {
    expect(SAMPLE_RETURN_KEY).toBe("showflow.sampleReturnOrg");
  });
  it("isSampleReadOnlyError recognises message and error bodies", () => {
    expect(isSampleReadOnlyError({ message: "sample_read_only" })).toBe(true);
    expect(isSampleReadOnlyError(new Error("sample_read_only"))).toBe(true);
    expect(isSampleReadOnlyError({ message: "ERROR: sample_read_only" })).toBe(true);
    expect(isSampleReadOnlyError({ error: "sample_read_only" })).toBe(true);
    expect(isSampleReadOnlyError({ message: "nope" })).toBe(false);
    expect(isSampleReadOnlyError(null)).toBe(false);
    expect(isSampleReadOnlyError("x")).toBe(false);
  });
  it("recognises a FunctionsHttpError-like with a sample_read_only body", async () => {
    const context = new Response(JSON.stringify({ error: "sample_read_only" }), { status: 403 });
    const err = Object.assign(new Error("Edge Function returned a non-2xx status code"), { context });
    expect(isSampleReadOnlyError(err)).toBe(false);
    expect(await isSampleReadOnlyErrorAsync(err)).toBe(true);
    expect(await isSampleReadOnlyErrorAsync({ message: "sample_read_only" })).toBe(true);
    expect(await isSampleReadOnlyErrorAsync(new Error("other"))).toBe(false);
  });
});
