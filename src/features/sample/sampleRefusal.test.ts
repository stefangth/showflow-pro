import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { handleSampleRefusal, routeSampleRefusal } from "./sampleRefusal";

const api = () => ({ dismissAll: vi.fn(), show: vi.fn() });

describe("handleSampleRefusal", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("ignores other errors", () => {
    const a = api();
    expect(handleSampleRefusal(new Error("boom"), a, "msg")).toBe(false);
    vi.runAllTimers();
    expect(a.dismissAll).not.toHaveBeenCalled();
    expect(a.show).not.toHaveBeenCalled();
  });

  it("dismisses everything then shows one calm toast after timers run", () => {
    const a = api();
    const order: string[] = [];
    a.dismissAll.mockImplementation(() => order.push("dismiss"));
    a.show.mockImplementation(() => order.push("show"));
    expect(handleSampleRefusal({ message: "sample_read_only" }, a, "msg")).toBe(true);
    expect(a.show).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(order).toEqual(["dismiss", "show"]);
    expect(a.show).toHaveBeenCalledTimes(1);
    expect(a.show).toHaveBeenCalledWith("msg", "sample-read-only");
  });
});

describe("routeSampleRefusal", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("catches an edge refusal carried in a response body", async () => {
    vi.useRealTimers();
    const a = api();
    const err = Object.assign(new Error("non-2xx"), {
      context: new Response(JSON.stringify({ error: "sample_read_only" }), { status: 403 }),
    });
    await routeSampleRefusal(err, a, "msg");
    await new Promise((r) => setTimeout(r, 20));
    expect(a.show).toHaveBeenCalledWith("msg", "sample-read-only");
  });

  it("stays quiet for an unrelated edge error", async () => {
    const a = api();
    const err = Object.assign(new Error("x"), {
      context: new Response(JSON.stringify({ error: "forbidden" }), { status: 403 }),
    });
    await routeSampleRefusal(err, a, "msg");
    await vi.advanceTimersByTimeAsync(1000);
    expect(a.show).not.toHaveBeenCalled();
    expect(a.dismissAll).not.toHaveBeenCalled();
  });
});
