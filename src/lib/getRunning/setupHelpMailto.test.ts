import { describe, it, expect } from "vitest";
import { buildSetupHelpMailto, openStepKeys } from "./setupHelpMailto";
import type { GetRunningModelV3, GetRunningStep, GetRunningStepKey } from "./steps";

function step(key: GetRunningStepKey, overrides: Partial<GetRunningStep> = {}): GetRunningStep {
  return { key, phase: "bookable", done: false, block: null, adminOnly: false, actionableByViewer: true, placeholder: false, ...overrides };
}

function model(steps: GetRunningStep[]): GetRunningModelV3 {
  return {
    phases: [
      { key: "bookable", steps, done: false, doneCount: 0, totalCount: steps.length, block: null, waitsOn: null },
    ],
  } as unknown as GetRunningModelV3;
}

function parse(href: string) {
  const [addr, query] = href.slice("mailto:".length).split("?");
  const params = Object.fromEntries(
    query.split("&").map((pair) => {
      const [k, v] = pair.split("=");
      return [k, decodeURIComponent(v)];
    }),
  );
  return { addr, ...params } as { addr: string; subject: string; body: string };
}

describe("buildSetupHelpMailto", () => {
  it("addresses the given inbox", () => {
    expect(buildSetupHelpMailto("contact@showflow.pro", "Hi", "There")).toMatch(/^mailto:contact@showflow\.pro\?subject=/);
  });

  it("round-trips special characters, umlauts and newlines", () => {
    const subject = "Setup call: A & B #1? Bühne";
    const body = "Line one\nLine two = x & y";
    const parsed = parse(buildSetupHelpMailto("contact@showflow.pro", subject, body));
    expect(parsed.addr).toBe("contact@showflow.pro");
    expect(parsed.subject).toBe(subject);
    expect(parsed.body).toBe(body);
  });

  it("never encodes a space as a plus sign", () => {
    expect(buildSetupHelpMailto("contact@showflow.pro", "a b", "c d")).not.toContain("+");
  });
});

describe("openStepKeys", () => {
  it("lists visible steps that are not done, in board order", () => {
    const m = model([
      step("artists", { done: true }),
      step("connect", { hidden: true }),
      step("skills"),
      step("coverage"),
    ]);
    expect(openStepKeys(m)).toEqual(["skills", "coverage"]);
  });
});
