import { describe, it, expect, vi } from "vitest";
import { renderWithProviders, screen } from "@/test/renderWithProviders";
import { createFakeSupabase } from "@/test/supabaseFake";

const { client } = vi.hoisted(() => ({ client: {} as Record<string, unknown> }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: client }));

import { TierLadder, type NextAsk } from "./TierLadder";

const ROW = {
  tier: 1,
  casts: [{ id: "k1", name: "Everyone" }],
  castTotal: 10,
  matchCount: 6,
  missingSkillCount: 0,
  blockedCount: 0,
  alreadyOfferedCount: 0,
};

function nextAsk(): NextAsk {
  return {
    target: { kind: "cast", tier: 1, cast: { id: "k1", name: "Everyone" } },
    counts: ROW,
    candidates: [{ id: "a1", name: "Marta Feld" }],
    requiredSkillNames: [],
    onOpen: vi.fn(),
    onSeeArtists: vi.fn(),
    onNarrow: vi.fn(),
    narrowActive: false,
    narrowSkills: [],
    narrowSkillIds: [],
    onToggleNarrowSkill: vi.fn(),
  };
}

function renderLadder(autoSync: boolean) {
  for (const k of Object.keys(client)) delete client[k];
  Object.assign(
    client,
    createFakeSupabase({
      casts: { data: [{ id: "k1", name: "Everyone", auto_kind: "everyone", auto_sync: autoSync }], error: null },
    }),
  );
  return renderWithProviders(
    <TierLadder
      rows={[ROW]}
      city="Berlin"
      openedTiers={[]}
      statusByTier={[]}
      nextTier={1}
      filled={false}
      headlineCount={null}
      noNextCast={false}
      nextAsk={nextAsk()}
      onCloseTier={vi.fn()}
    />,
    { authOverrides: { currentOrg: { id: "org-1", name: "Org", slug: "org", status: "active", is_demo: false, org_kind: "staffing", org_kind_set_at: null } } },
  );
}

describe("TierLadder automatic Everyone team", () => {
  it("marks the next ask's Everyone team Automatic while it syncs", async () => {
    renderLadder(true);
    expect(await screen.findByText("Automatic")).toBeInTheDocument();
  });

  it("shows no pill once it is manual", async () => {
    renderLadder(false);
    await screen.findByText(/Everyone/);
    expect(screen.queryByText("Automatic")).not.toBeInTheDocument();
  });
});
