import { afterEach, describe, expect, it } from "vitest";
import { isDemoMsg, openDemoChannel, type DemoChannel, type DemoMsg } from "./channel";

describe("isDemoMsg", () => {
  it("accepts every message the windows send", () => {
    const msgs: DemoMsg[] = [
      { type: "navigate", route: "/today" },
      { type: "viewAs", role: "artist" },
      { type: "viewAs", role: null },
      { type: "openNotifications" },
      { type: "showSend", orderNo: "HO-1" },
      { type: "showSend", orderNo: null },
      { type: "refresh" },
      { type: "popoutOpen" },
      { type: "popoutClosed" },
      { type: "ping" },
      { type: "lang", lang: "de" },
    ];
    for (const m of msgs) expect(isDemoMsg(m)).toBe(true);
  });

  it("rejects off-origin routes, unknown roles and unknown types", () => {
    expect(isDemoMsg({ type: "navigate", route: "https://evil.example" })).toBe(false);
    expect(isDemoMsg({ type: "navigate", route: "//evil.example" })).toBe(false);
    expect(isDemoMsg({ type: "viewAs", role: "super_admin" })).toBe(false);
    expect(isDemoMsg({ type: "drop_tables" })).toBe(false);
    expect(isDemoMsg({ type: "lang", lang: "fr" })).toBe(false);
    expect(isDemoMsg(null)).toBe(false);
    expect(isDemoMsg("navigate")).toBe(false);
  });
});

describe("openDemoChannel", () => {
  const open: DemoChannel[] = [];
  afterEach(() => open.splice(0).forEach((c) => c.close()));

  it("delivers a message to another window of the same org, not of another org", async () => {
    const got: DemoMsg[] = [];
    const other: DemoMsg[] = [];
    open.push(openDemoChannel("org-a", (m) => got.push(m)));
    open.push(openDemoChannel("org-b", (m) => other.push(m)));
    const sender = openDemoChannel("org-a", () => {});
    open.push(sender);
    sender.post({ type: "navigate", route: "/calendar" });
    await expect.poll(() => got).toEqual([{ type: "navigate", route: "/calendar" }]);
    expect(other).toEqual([]);
  });
});
