import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithProviders } from "@/test/renderWithProviders";
import { createFakeSupabase } from "@/test/supabaseFake";
import type { BookedArtist } from "@/data/runOfShow";
import { RowArtistsCell } from "./RowArtistsCell";

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));
const { client } = vi.hoisted(() => ({
  client: {} as Record<string, unknown>,
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: client }));

const BOOKED: BookedArtist[] = [
  { artistId: "a1", name: "Ada", status: "confirmed" },
  { artistId: "a2", name: "Bo", status: "soft_booked" },
];

let fake: ReturnType<typeof createFakeSupabase>;
function renderCell(
  over: Partial<React.ComponentProps<typeof RowArtistsCell>> = {},
) {
  fake = createFakeSupabase({
    "rpc:set_run_of_show_row_artists": { data: null, error: null },
  });
  Object.assign(client, fake);
  return renderWithProviders(
    <RowArtistsCell
      rowId="r1"
      artists={[{ artistId: "a1", name: "Ada", stillBooked: true }]}
      booked={BOOKED}
      bookingFlowOn
      {...over}
    />,
  );
}
const rpc = () => fake.calls.filter((c) => c.table === "rpc:set_run_of_show_row_artists");
const open = () =>
  fireEvent.click(screen.getByRole("button", { name: /Choose/ }));

describe("RowArtistsCell", () => {
  beforeEach(() => vi.clearAllMocks());

  it("adding an unlinked booked artist sends old ids plus it", async () => {
    renderCell();
    open();
    fireEvent.click(await screen.findByRole("option", { name: /Bo/ }));
    await waitFor(() => expect(rpc()).toHaveLength(1));
    expect(rpc()[0].args[0]).toEqual({
      p_row: "r1",
      p_artist_ids: ["a1", "a2"],
    });
  });

  it("untoggling removes it from the list", async () => {
    renderCell();
    open();
    fireEvent.click(await screen.findByRole("option", { name: /Ada/ }));
    await waitFor(() => expect(rpc()).toHaveLength(1));
    expect(rpc()[0].args[0]).toEqual({ p_row: "r1", p_artist_ids: [] });
  });

  it("a no longer booked artist shows the chip and can be removed", async () => {
    renderCell({
      artists: [{ artistId: "gone", name: "Cy", stillBooked: false }],
    });
    expect(screen.getByText("Not booked on this date")).toBeInTheDocument();
    open();
    fireEvent.click(await screen.findByRole("option", { name: /Cy/ }));
    await waitFor(() => expect(rpc()).toHaveLength(1));
    expect(rpc()[0].args[0]).toEqual({ p_row: "r1", p_artist_ids: [] });
  });

  it("tells assistive tech which artists are linked", async () => {
    renderCell();
    open();
    expect(
      await screen.findByRole("option", { name: "Ada Linked" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Bo" })).toBeInTheDocument();
  });

  it("booking flow off shows the hint", async () => {
    renderCell({ bookingFlowOn: false });
    open();
    expect(
      await screen.findByText(/booked on this date yet/),
    ).toBeInTheDocument();
  });

  it("an empty cell shows nothing but an add pill that comes up on row hover or focus", async () => {
    renderCell({ artists: [] });
    const add = screen.getByRole("button", { name: /^Add / });
    expect(add).toHaveTextContent("Add");
    expect(add.className).toContain("opacity-0");
    expect(add.className).toContain("group-hover:opacity-100");
    expect(add.className).toContain("group-focus-within:opacity-100");
    fireEvent.click(add);
    expect(await screen.findByRole("option", { name: "Ada" })).toBeInTheDocument();
  });
});
