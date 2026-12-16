import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { renderWithProviders } from "@/test/renderWithProviders";
import i18n from "@/i18n";
import { runOfShowSharePath } from "@/config/app.config";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));
import { toast } from "sonner";

vi.mock("@/hooks/useRunOfShow", () => ({
  useRunOfShowShareLinks: vi.fn(),
  useCreateRunOfShowShareLink: vi.fn(),
  useRevokeRunOfShowShareLink: vi.fn(),
}));
import {
  useRunOfShowShareLinks,
  useCreateRunOfShowShareLink,
  useRevokeRunOfShowShareLink,
} from "@/hooks/useRunOfShow";
import { ShareRunOfShowButton } from "./ShareRunOfShowDialog";

const createMutate = vi.fn();
const revokeMutate = vi.fn();
const writeText = vi.fn();

function setup(links: unknown[] = [], dateIso: string | null = "2026-12-20") {
  vi.mocked(useRunOfShowShareLinks).mockReturnValue({ data: links } as never);
  vi.mocked(useCreateRunOfShowShareLink).mockReturnValue({ mutate: createMutate, isPending: false } as never);
  vi.mocked(useRevokeRunOfShowShareLink).mockReturnValue({ mutate: revokeMutate, isPending: false } as never);
  renderWithProviders(<ShareRunOfShowButton sheetId="sh-1" dateIso={dateIso} />);
  fireEvent.click(screen.getByRole("button", { name: "Share" }));
}

describe("ShareRunOfShowDialog", () => {
  beforeEach(async () => {
    vi.resetAllMocks();
    await i18n.changeLanguage("en");
    Object.assign(navigator, { clipboard: { writeText } });
    writeText.mockResolvedValue(undefined);
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-15T12:00:00Z") });
  });
  afterEach(() => vi.useRealTimers());

  it("always shows the visibility warning and the 45 second revoke note", () => {
    setup();
    expect(screen.getByText(/names or phone numbers typed into a cell/)).toBeInTheDocument();
    expect(screen.getByText(/up to 45 seconds/)).toBeInTheDocument();
  });

  it("shows no links line when the list is empty", () => {
    setup();
    expect(screen.getByText("No active links.")).toBeInTheDocument();
  });

  it("creates with the sheet id and the default day after the show date", () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Create link" }));
    expect(createMutate).toHaveBeenCalledWith({ sheetId: "sh-1", expiresOn: "2026-12-21" }, expect.anything());
  });

  it("uses the org's default expiry option", () => {
    vi.mocked(useRunOfShowShareLinks).mockReturnValue({ data: [] } as never);
    vi.mocked(useCreateRunOfShowShareLink).mockReturnValue({ mutate: createMutate, isPending: false } as never);
    vi.mocked(useRevokeRunOfShowShareLink).mockReturnValue({ mutate: revokeMutate, isPending: false } as never);
    renderWithProviders(<ShareRunOfShowButton sheetId="sh-1" dateIso="2026-12-20" expiryOption="week_after" />);
    fireEvent.click(screen.getByRole("button", { name: "Share" }));
    fireEvent.click(screen.getByRole("button", { name: "Create link" }));
    expect(createMutate).toHaveBeenCalledWith({ sheetId: "sh-1", expiresOn: "2026-12-27" }, expect.anything());
  });

  it("shows a hint instead of the button while share links are off", () => {
    vi.mocked(useRunOfShowShareLinks).mockReturnValue({ data: [] } as never);
    renderWithProviders(<ShareRunOfShowButton sheetId="sh-1" dateIso="2026-12-20" sharingOn={false} />);
    expect(screen.queryByRole("button", { name: "Share" })).not.toBeInTheDocument();
    expect(screen.getByTestId("share-links-off")).toHaveTextContent("Share links are off in Settings.");
  });

  it("caps the default at today + 90 for a show far out", () => {
    setup([], "2027-04-14");
    fireEvent.click(screen.getByRole("button", { name: "Create link" }));
    expect(createMutate).toHaveBeenCalledWith({ sheetId: "sh-1", expiresOn: "2027-03-15" }, expect.anything());
  });

  it("copies the new link and says so after create", async () => {
    setup();
    createMutate.mockImplementation((_a, opts) => opts.onSuccess({ id: "l1", token: "tok-new", expiresAt: "x", createdAt: "x" }));
    fireEvent.click(screen.getByRole("button", { name: "Create link" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Link created and copied."));
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}${runOfShowSharePath("tok-new")}`);
  });

  it("keeps going and tells the user when the clipboard fails", async () => {
    writeText.mockRejectedValue(new Error("denied"));
    setup();
    createMutate.mockImplementation((_a, opts) => opts.onSuccess({ id: "l1", token: "t", expiresAt: "x", createdAt: "x" }));
    fireEvent.click(screen.getByRole("button", { name: "Create link" }));
    await waitFor(() => expect(toast.warning).toHaveBeenCalledWith(expect.stringMatching(/could not be copied/)));
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("lists links with their last day (the day before the midnight end) and copies one", async () => {
    // 2026-12-21T23:00:00Z is 00:00 on the 22nd in Berlin, so the last day is the 21st.
    setup([{ id: "l1", token: "abc", expiresAt: "2026-12-21T23:00:00Z", createdAt: "2026-12-15T10:00:00Z" }]);
    const row = screen.getByTestId("share-link");
    expect(within(row).getByText(`${window.location.origin}${runOfShowSharePath("abc")}`)).toBeInTheDocument();
    expect(within(row).getByText("Expires Mon, 21/12/2026")).toBeInTheDocument();
    fireEvent.click(within(row).getByRole("button", { name: "Copy the link that expires Mon, 21/12/2026" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Link copied."));
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}${runOfShowSharePath("abc")}`);
  });

  it("revokes by link id", () => {
    setup([{ id: "l1", token: "abc", expiresAt: "2026-12-21T23:00:00Z", createdAt: "x" }]);
    fireEvent.click(screen.getByRole("button", { name: "Revoke the link that expires Mon, 21/12/2026" }));
    expect(revokeMutate).toHaveBeenCalledWith({ linkId: "l1" }, expect.anything());
  });

  it("disables create while a link is being created", () => {
    vi.mocked(useRunOfShowShareLinks).mockReturnValue({ data: [] } as never);
    vi.mocked(useCreateRunOfShowShareLink).mockReturnValue({ mutate: createMutate, isPending: true } as never);
    vi.mocked(useRevokeRunOfShowShareLink).mockReturnValue({ mutate: revokeMutate, isPending: false } as never);
    renderWithProviders(<ShareRunOfShowButton sheetId="sh-1" dateIso="2026-12-20" />);
    fireEvent.click(screen.getByRole("button", { name: "Share" }));
    expect(screen.getByRole("button", { name: "Create link" })).toBeDisabled();
  });

  it("names the expiry trigger with the label and date and shows the date as a figure", () => {
    setup();
    const trigger = screen.getByTestId("share-expiry-trigger");
    expect(trigger).toHaveAccessibleName("Expires Mon, 21/12/2026");
    expect(within(trigger).getByText("Mon, 21/12/2026")).toHaveClass("tabular-nums");
  });

  it.each([
    // Today is 2026-12-15 (Berlin); the window runs to today + 90 = 2027-03-15.
    ["2026-12-20", "2026-12-14", "2026-12-15"],
    ["2027-03-14", "2027-03-16", "2027-03-15"],
  ])("disables days outside today to today + 90 (show date %s)", (dateIso, outside, inside) => {
    setup([], dateIso);
    fireEvent.click(screen.getByTestId("share-expiry-trigger"));
    const day = (key: string) => document.querySelector(`[data-day="${key}"]`);
    expect(day(outside)).toHaveAttribute("data-disabled", "true");
    expect(day(inside)).not.toHaveAttribute("data-disabled", "true");
  });
});
