import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { renderWithProviders } from "@/test/renderWithProviders";
import { createFakeSupabase } from "@/test/supabaseFake";
import { supabase } from "@/integrations/supabase/client";
import i18n from "@/i18n";
import { StartFromPanel } from "./StartFromPanel";

// Goes through the real useCopyRunOfShow hook, data layer and error mapping.
const SOURCE = {
  sheet_id: "sh-2",
  show_date_id: "sd-2",
  date: "2026-01-17",
  venue: "Tempodrom",
  status: "fully_filled",
  row_count: 3,
  suggested: true,
};

describe("StartFromPanel with the real copy hook", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("en");
  });
  afterEach(() => vi.restoreAllMocks());

  it("hands run_of_show_copy_target_not_empty to the page and does not toast", async () => {
    const toastSpy = vi.spyOn(toast, "error").mockImplementation(() => "");
    const fake = createFakeSupabase({
      "rpc:run_of_show_copy_sources": { data: [SOURCE], error: null },
      "rpc:copy_run_of_show": { data: null, error: { message: "run_of_show_copy_target_not_empty" } as unknown as Error },
    });
    vi.spyOn(supabase, "rpc").mockImplementation(((n: string, a: unknown) =>
      (fake as unknown as { rpc: (n: string, a: unknown) => unknown }).rpc(n, a)) as never);
    const onTargetNotEmpty = vi.fn();
    renderWithProviders(
      <StartFromPanel showDateId="sd-4" showTitle="Gala" orgId={null} showId={null} hasSheet={false} lang="en" onTargetNotEmpty={onTargetNotEmpty} />,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Use this" }));
    await waitFor(() => expect(onTargetNotEmpty).toHaveBeenCalledTimes(1));
    expect(onTargetNotEmpty.mock.calls[0][0]).toMatchObject({ sheetId: "sh-2" });
    expect(toastSpy).not.toHaveBeenCalled();
  });
});
