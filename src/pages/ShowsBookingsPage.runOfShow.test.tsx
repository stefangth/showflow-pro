import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { screen, fireEvent } from "@testing-library/react";
import { renderWithProviders } from "@/test/renderWithProviders";
import { createFakeSupabase } from "@/test/supabaseFake";

/**
 * Run of show button on the producer date cards: the page fetches the batched summaries once
 * (only with the module on, for staff) and hands the surface a lookup plus the navigation.
 */

const SHOW_DATE = {
  id: "sd-1", date: "2030-03-14", session_1: "19:00", session_2: null, session_3: null,
  venue: "Opera House", status: "partially_filled" as const, notes: null, cancellation_reason: null,
  city_id: null, show_id: "s1", custom: null,
  show: { id: "s1", program: "Nutcracker", sub_program: null, status: "active" as const, main_cast_slots: 4, understudy_slots: 2 },
  city: null,
};
const SHOW_DATE_2 = { ...SHOW_DATE, id: "sd-2", date: "2030-03-15", show_id: "s2", show: { ...SHOW_DATE.show, id: "s2", program: "Coppelia" } };

const COUNTS = new Map([
  ["sd-1", { confirmedMain: 1, confirmedUs: 0, acceptedMain: 2, acceptedUs: 0, pendingMain: 0, pendingUs: 0, total: 4 }],
  ["sd-2", { confirmedMain: 1, confirmedUs: 0, acceptedMain: 2, acceptedUs: 0, pendingMain: 0, pendingUs: 0, total: 4 }],
]);

const { client, navigate, flags, summariesHook } = vi.hoisted(() => ({
  client: {} as Record<string, unknown>,
  navigate: vi.fn(),
  flags: { runOfShow: true, canEdit: true, capabilitiesLoading: false },
  summariesHook: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: client }));
vi.mock("@/hooks/useGetRunningV3", () => ({ useGetRunningV3: () => ({ model: null, isLoading: false }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/features/auth/AuthContext", () => ({
  useAuth: () => ({ hasRole: (r: string) => r === "producer", currentOrg: { id: "org-1" } }),
}));
vi.mock("react-router-dom", () => ({
  useSearchParams: () => [new URLSearchParams(), vi.fn()],
  useNavigate: () => navigate,
}));
vi.mock("@/data/showDates", async (orig) => ({
  ...(await orig<typeof import("@/data/showDates")>()),
  fetchShowDatesList: () => Promise.resolve([SHOW_DATE, SHOW_DATE_2]),
}));
vi.mock("@/data/bookings", async (orig) => ({
  ...(await orig<typeof import("@/data/bookings")>()),
  fetchBookingCountsByDate: () => Promise.resolve(COUNTS),
}));
vi.mock("@/hooks/useEntitlements", () => ({
  useFeature: (f: string) => f === "booking_flow" || (f === "run_of_show" && flags.runOfShow),
  useEntitlements: () => ({ features: new Set(["booking_flow"]), isLoading: false }),
}));
vi.mock("@/hooks/useCapabilities", () => ({
  useCan: (action: string) => (action === "edit_run_of_show" ? flags.canEdit : true),
  useResolvedCapabilities: () => ({ isLoading: flags.capabilitiesLoading }),
}));
vi.mock("@/hooks/useRunOfShow", () => ({
  useRunOfShowSummaries: (ids: string[], opts: { enabled: boolean }) => summariesHook(ids, opts),
}));
vi.mock("@/hooks/useBookingSetup", () => ({
  useBookingSetupStatus: () => ({
    status: { steps: [], doneCount: 0, totalCount: 0, canOffer: true, complete: true, datesWithoutCity: 0 },
    coverage: undefined, isLoading: false, isError: false,
  }),
  useProducerCount: () => null,
}));
vi.mock("@/hooks/useHireOrders", () => ({
  useDatesReadyForHireOrder: () => ({ data: undefined }),
  useHireOrderAction: () => ({ mutate: vi.fn(), isPending: false, variables: undefined }),
}));
vi.mock("@/features/editor/EditorContext", () => ({
  useEditorConfig: () => ({ isEditorMode: false, getColumnLabel: (id: string) => id, getCustomFieldDefs: () => [] }),
}));
vi.mock("@/components/shows/ShowDateDetailSheet", () => ({ ShowDateDetailSheet: () => null }));
vi.mock("@/components/shows/ShowDateFormDialog", () => ({ ShowDateFormDialog: () => null }));
vi.mock("@/components/hireOrders/NewOrderWizard", () => ({ NewOrderWizard: () => null }));

import ShowsBookingsPage from "./ShowsBookingsPage";

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  for (const key of Object.keys(client)) delete client[key];
  Object.assign(client, createFakeSupabase({} as never));
  flags.runOfShow = true;
  flags.canEdit = true;
  flags.capabilitiesLoading = false;
  summariesHook.mockImplementation(() => ({
    data: [{ showDateId: "sd-1", rowCount: 3, totalSeconds: 600, untimedCount: 0 }],
  }));
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2030-03-10T12:00:00"));
});
afterEach(() => {
  vi.useRealTimers();
});

describe("ShowsBookingsPage: run of show button on the date cards", () => {
  it("fetches summaries for the listed dates and opens the run of show page from an Agenda row", async () => {
    renderWithProviders(<ShowsBookingsPage />);
    fireEvent.click(await screen.findByRole("tab", { name: "Agenda" }));

    const edit = await screen.findByTestId("agenda-ros-sd-1");
    expect(edit).toHaveTextContent("Edit run of show");
    expect(screen.getByTestId("agenda-ros-sd-2")).toHaveTextContent("Create run of show");
    expect(summariesHook).toHaveBeenLastCalledWith(["sd-1", "sd-2"], { enabled: true });

    fireEvent.click(edit);
    expect(navigate).toHaveBeenCalledWith("/run-of-show/sd-1");
  });

  it("a producer without the edit right gets View once rows exist and nothing before", async () => {
    flags.canEdit = false;
    renderWithProviders(<ShowsBookingsPage />);
    fireEvent.click(await screen.findByRole("tab", { name: "Agenda" }));
    expect(await screen.findByTestId("agenda-ros-sd-1")).toHaveTextContent("View run of show");
    expect(screen.queryByTestId("agenda-ros-sd-2")).not.toBeInTheDocument();
  });

  it("waits for a producer's rights before offering any button", async () => {
    flags.capabilitiesLoading = true;
    renderWithProviders(<ShowsBookingsPage />);
    fireEvent.click(await screen.findByRole("tab", { name: "Agenda" }));
    await screen.findByTestId("agenda-row-sd-1");
    expect(screen.queryByTestId("agenda-ros-sd-1")).not.toBeInTheDocument();
    expect(summariesHook).toHaveBeenLastCalledWith(["sd-1", "sd-2"], { enabled: false });
  });

  it("with the module off it neither fetches nor shows the button", async () => {
    flags.runOfShow = false;
    summariesHook.mockImplementation(() => ({ data: undefined }));
    renderWithProviders(<ShowsBookingsPage />);
    fireEvent.click(await screen.findByRole("tab", { name: "Agenda" }));
    await screen.findByTestId("agenda-row-sd-1");
    expect(screen.queryByTestId("agenda-ros-sd-1")).not.toBeInTheDocument();
    expect(summariesHook).toHaveBeenLastCalledWith(["sd-1", "sd-2"], { enabled: false });
  });
});
