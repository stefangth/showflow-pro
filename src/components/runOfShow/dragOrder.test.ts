import { describe, it, expect } from "vitest";
import { sameOrder, takeDragOrder } from "./dragOrder";

describe("takeDragOrder", () => {
  it("returns the pending order once, then nothing", () => {
    const ref = { current: ["b", "a"] as string[] | null };
    expect(takeDragOrder(ref)).toEqual(["b", "a"]);
    expect(ref.current).toBeNull();
    expect(takeDragOrder(ref)).toBeNull();
  });

  it("a drag end with no new order sends nothing", () => {
    expect(takeDragOrder({ current: null })).toBeNull();
  });
});

describe("sameOrder", () => {
  it("compares ids positionally", () => {
    expect(sameOrder(["a", "b"], ["a", "b"])).toBe(true);
    expect(sameOrder(["a", "b"], ["b", "a"])).toBe(false);
  });
});
