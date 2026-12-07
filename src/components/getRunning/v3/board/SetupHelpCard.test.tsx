import { afterEach, describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import i18n from "@/i18n";
import { renderWithProviders } from "@/test/renderWithProviders";
import type { GetRunningModelV3, GetRunningStep, GetRunningStepKey } from "@/lib/getRunning/steps";
import { SetupHelpCard } from "./SetupHelpCard";

const ORG = {
  id: "org-1",
  name: "Aurora & Co",
  slug: "aurora",
  status: "active",
  is_demo: false,
  org_kind: "production" as const,
  org_kind_set_at: null,
  sample_kind: null,
};

function step(key: GetRunningStepKey, overrides: Partial<GetRunningStep> = {}): GetRunningStep {
  return { key, phase: "bookable", done: false, block: null, adminOnly: false, actionableByViewer: true, placeholder: false, ...overrides };
}

function model(overrides: Partial<GetRunningModelV3> = {}): GetRunningModelV3 {
  const steps = [step("artists", { done: true }), step("connect", { hidden: true }), step("skills"), step("flow")];
  return {
    phases: [{ key: "bookable", steps, done: false, doneCount: 1, totalCount: 3, block: null, waitsOn: null }],
    complete: false,
    ...overrides,
  } as unknown as GetRunningModelV3;
}

function renderCard(opts: { org?: Record<string, unknown>; role?: "admin" | "producer"; m?: GetRunningModelV3 } = {}) {
  const role = opts.role ?? "admin";
  return renderWithProviders(<SetupHelpCard model={opts.m ?? model()} />, {
    authOverrides: {
      currentOrg: { ...ORG, ...opts.org } as never,
      roles: [role],
      hasRole: (r) => r === role,
      user: { id: "u-1", email: "owner@example.com" } as never,
    },
  });
}

function mail(name: RegExp) {
  const href = screen.getByRole("link", { name }).getAttribute("href") ?? "";
  const [addr, query] = href.slice("mailto:".length).split("?");
  const params = new Map(query.split("&").map((p) => p.split("=") as [string, string]));
  return {
    addr,
    subject: decodeURIComponent(params.get("subject") ?? ""),
    body: decodeURIComponent(params.get("body") ?? ""),
  };
}

const t = (key: string) => i18n.t(`getRunningV3:${key}`);

afterEach(async () => {
  localStorage.removeItem("showflow.lang.v1");
  await i18n.changeLanguage("en");
});

describe("SetupHelpCard", () => {
  it("shows to an admin on an unfinished board", () => {
    renderCard();
    expect(screen.getByTestId("setup-help-card")).toBeInTheDocument();
    expect(screen.getByText("Stuck? We'll set it up with you")).toBeInTheDocument();
  });

  it("hides from a producer", () => {
    renderCard({ role: "producer" });
    expect(screen.queryByTestId("setup-help-card")).toBeNull();
  });

  it("hides in a demo org", () => {
    renderCard({ org: { is_demo: true } });
    expect(screen.queryByTestId("setup-help-card")).toBeNull();
  });

  it("hides in a read-only sample org", () => {
    renderCard({ org: { sample_kind: "production" } });
    expect(screen.queryByTestId("setup-help-card")).toBeNull();
  });

  it("hides once setup is complete", () => {
    renderCard({ m: model({ complete: true }) });
    expect(screen.queryByTestId("setup-help-card")).toBeNull();
  });

  it("prefills a setup call email with the workspace and its open steps", () => {
    renderCard();
    const m = mail(/Book a setup call/);
    expect(m.addr).toBe("contact@showflow.pro");
    expect(m.subject).toBe("Setup call: Aurora & Co");
    expect(m.body).toContain("Workspace: Aurora & Co");
    expect(m.body).toContain("Workspace type: Live production");
    expect(m.body).toContain(`Steps still open: ${t("steps.skills.title")}, ${t("steps.flow.title")}`);
    expect(m.body).not.toContain(t("steps.connect.title"));
    expect(m.body).not.toContain(t("steps.artists.title"));
    expect(m.body).not.toContain("@");
  });

  it("prefills an import email", () => {
    renderCard();
    const m = mail(/Send us your sheet/);
    expect(m.addr).toBe("contact@showflow.pro");
    expect(m.subject).toBe("Please import our data: Aurora & Co");
    expect(m.body).toContain("please import our data for us");
    expect(m.body).not.toContain("@");
  });

  it("writes the email in German when the app is German", async () => {
    localStorage.setItem("showflow.lang.v1", "de");
    await i18n.changeLanguage("de");
    renderCard();
    const m = mail(/Tabelle schicken/);
    expect(m.subject).toBe("Bitte importiert unsere Daten: Aurora & Co");
    expect(m.body).toContain("Art des Arbeitsbereichs: Live-Produktion");
  });
});
