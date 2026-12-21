import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { renderWithProviders } from "@/test/renderWithProviders";
import i18n from "@/i18n";
import { runOfShowSharePath } from "@/config/app.config";
import type { RunOfShowShareLink } from "@/data/runOfShow";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));
import { toast } from "sonner";

vi.mock("@/hooks/useRunOfShow", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/useRunOfShow")>()),
  useRunOfShowShareLinks: vi.fn(),
  useCreateRunOfShowShareLink: vi.fn(),
  useUpdateRunOfShowShareLink: vi.fn(),
  useRevokeRunOfShowShareLink: vi.fn(),
}));
import {
  useRunOfShowMutation,
  useRunOfShowShareLinks,
  useCreateRunOfShowShareLink,
  useUpdateRunOfShowShareLink,
  useRevokeRunOfShowShareLink,
} from "@/hooks/useRunOfShow";
import { ShareRunOfShowButton } from "./ShareRunOfShowDialog";

// These tests render without an auth provider: the workspace type falls back to production.
vi.mock("@/hooks/useOrgKind", () => ({ useOrgKind: () => "production" }));

const createMutate = vi.fn();
const updateMutate = vi.fn();
const revokeMutate = vi.fn();
const writeText = vi.fn();

/** Built-ins in the default order, one visible and one hidden department column. */
const SHEET = {
  id: "sh-1",
  columns: [
    { key: "audio", label: "Audio", width: 160, visible: true },
    { key: "light", label: "Light", width: 160, visible: false },
  ],
  builtin_columns: {},
  column_order: null,
};

function link(over: Partial<RunOfShowShareLink> = {}): RunOfShowShareLink {
  // 2026-12-21T23:00:00Z is 00:00 on the 22nd in Berlin, so the last day is the 21st.
  return {
    id: "l1",
    name: null,
    columns: ["title", "audio"],
    kind: "sheet",
    expiresAt: "2026-12-21T23:00:00Z",
    createdAt: "2026-12-15T10:00:00Z",
    ...over,
  };
}

function mockHooks(links: RunOfShowShareLink[] = [], pending = false) {
  vi.mocked(useRunOfShowShareLinks).mockReturnValue({ data: links } as never);
  vi.mocked(useCreateRunOfShowShareLink).mockReturnValue({ mutate: createMutate, isPending: pending } as never);
  vi.mocked(useUpdateRunOfShowShareLink).mockReturnValue({ mutate: updateMutate, isPending: false } as never);
  vi.mocked(useRevokeRunOfShowShareLink).mockReturnValue({ mutate: revokeMutate, isPending: false } as never);
}

function open(props: { dateIso?: string | null; expiryOption?: "day_after" | "week_after" } = {}) {
  renderWithProviders(
    <ShareRunOfShowButton
      venueZone="Europe/Berlin"
      sheet={SHEET}
      dateIso={props.dateIso === undefined ? "2026-12-20" : props.dateIso}
      expiryOption={props.expiryOption}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Share" }));
}

function setup(links: RunOfShowShareLink[] = [], dateIso: string | null = "2026-12-20") {
  mockHooks(links);
  open({ dateIso });
}

/** Opens the Active links list on the create step. */
function openLinks() {
  fireEvent.click(screen.getByRole("button", { name: /^Active links/ }));
}

/** Opens a link's ··· menu and picks an item. */
function pick(menuName: string | RegExp, item: string) {
  fireEvent.keyDown(screen.getByRole("button", { name: menuName }), { key: "Enter" });
  fireEvent.click(screen.getByRole("menuitem", { name: item }));
}

const url = (token: string) => `${window.location.origin}${runOfShowSharePath(token)}`;
const created = (token: string, over: Partial<RunOfShowShareLink> = {}) => ({ ...link({ id: "new", ...over }), token });

describe("ShareRunOfShowDialog", () => {
  it("stays open while a link is being made, so its one-time token is not lost", () => {
    mockHooks([], true);
    open();
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("button", { name: "Cancel" })).toBeDisabled();
    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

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
    openLinks();
    expect(screen.getByText("No active links.")).toBeInTheDocument();
  });

  it("says nothing about links while they load, rather than claiming there are none", () => {
    mockHooks();
    vi.mocked(useRunOfShowShareLinks).mockReturnValue({ data: undefined, isLoading: true } as never);
    open();
    openLinks();
    expect(screen.queryByText("No active links.")).toBeNull();
    expect(screen.getByTestId("share-links-loading")).toBeInTheDocument();
  });

  it("says the links could not be loaded when the read fails", () => {
    mockHooks();
    vi.mocked(useRunOfShowShareLinks).mockReturnValue({ data: undefined, isError: true } as never);
    open();
    openLinks();
    expect(screen.queryByText("No active links.")).toBeNull();
    expect(screen.getByText("The links could not be loaded.")).toBeInTheDocument();
  });

  it("name optional with placeholder", () => {
    setup();
    const name = screen.getByRole("textbox", { name: "Name" });
    expect(name).toHaveAttribute("placeholder", "Optional, for example Lighting desk");
    expect(name).not.toBeRequired();
    fireEvent.click(screen.getByRole("button", { name: "Create link" }));
    expect(createMutate).toHaveBeenCalledWith(expect.objectContaining({ name: null }), expect.anything());
  });

  it("switch list in sheet order with count 3 of 4", () => {
    setup();
    expect(screen.getAllByRole("switch").map((s) => s.closest("li")?.getAttribute("data-key"))).toEqual([
      "time",
      "duration",
      "title",
      "artists",
      "audio",
      "light",
    ]);
    expect(screen.getByTestId("share-column-count")).toHaveTextContent("4 of 4 columns");
    fireEvent.click(screen.getByRole("switch", { name: "Length" }));
    expect(screen.getByTestId("share-column-count")).toHaveTextContent("3 of 4 columns");
    expect(within(screen.getByTestId("share-column-count")).getByText("3")).toHaveClass("tabular-nums");
  });

  it("title locked on with always shown", () => {
    setup();
    const title = screen.getByRole("switch", { name: "Title" });
    expect(title).toBeChecked();
    expect(title).toBeDisabled();
    expect(within(title.closest("li")!).getByText("always shown")).toBeInTheDocument();
  });

  it("hidden column listed, disabled, hidden in the sheet", () => {
    setup();
    const light = screen.getByRole("switch", { name: "Light" });
    expect(light).toBeDisabled();
    expect(light).not.toBeChecked();
    expect(within(light.closest("li")!).getByText("hidden in the sheet")).toBeInTheDocument();
  });

  it("artists row locked off with the never appear text", () => {
    setup();
    const artists = screen.getByRole("switch", { name: "Artists" });
    expect(artists).toBeDisabled();
    expect(artists).not.toBeChecked();
    const row = artists.closest("li")!;
    expect(row).toHaveClass("bg-well-tint");
    expect(within(row).getByText("Artist names never appear on links")).toBeInTheDocument();
  });

  it("create sends trimmed name and chosen columns", () => {
    setup();
    fireEvent.change(screen.getByRole("textbox", { name: "Name" }), { target: { value: "  Lighting desk  " } });
    fireEvent.click(screen.getByRole("switch", { name: "Audio" }));
    fireEvent.click(screen.getByRole("button", { name: "Create link" }));
    expect(createMutate).toHaveBeenCalledWith(
      { sheetId: "sh-1", expiresOn: "2026-12-21", name: "Lighting desk", kind: "sheet", columns: ["time", "duration", "title"] },
      expect.anything(),
    );
  });

  it("uses the org's default expiry option", () => {
    mockHooks();
    open({ expiryOption: "week_after" });
    fireEvent.click(screen.getByRole("button", { name: "Create link" }));
    expect(createMutate).toHaveBeenCalledWith(expect.objectContaining({ expiresOn: "2026-12-27" }), expect.anything());
  });

  it("caps the default at today + 90 for a show far out", () => {
    setup([], "2027-04-14");
    fireEvent.click(screen.getByRole("button", { name: "Create link" }));
    expect(createMutate).toHaveBeenCalledWith(expect.objectContaining({ expiresOn: "2027-03-15" }), expect.anything());
  });

  it("shows a hint instead of the button while share links are off", () => {
    mockHooks();
    renderWithProviders(<ShareRunOfShowButton venueZone="Europe/Berlin" sheet={SHEET} dateIso="2026-12-20" sharingOn={false} />);
    expect(screen.queryByRole("button", { name: "Share" })).not.toBeInTheDocument();
    expect(screen.getByTestId("share-links-off")).toHaveTextContent("Share links are off in Settings.");
  });

  it("Link ready step shows the url, says Copied, and copies again", async () => {
    setup();
    createMutate.mockImplementation((_a, opts) => opts.onSuccess(created("tok-new")));
    fireEvent.click(screen.getByRole("button", { name: "Create link" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Link created and copied."));
    expect(writeText).toHaveBeenCalledWith(url("tok-new"));
    expect(screen.getByRole("dialog", { name: "Link ready" })).toBeInTheDocument();
    const step = screen.getByTestId("share-copy-now");
    expect(within(step).getByText(url("tok-new"))).toBeInTheDocument();
    expect(within(step).getByText(/Shown only this once/)).toBeInTheDocument();
    writeText.mockClear();
    fireEvent.click(within(step).getByRole("button", { name: "Copied" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Link copied."));
    expect(writeText).toHaveBeenCalledWith(url("tok-new"));
  });

  it("Done closes the dialog, Make another link goes back to the form", async () => {
    setup();
    createMutate.mockImplementation((_a, opts) => opts.onSuccess(created("tok-new")));
    fireEvent.click(screen.getByRole("button", { name: "Create link" }));
    await waitFor(() => expect(screen.getByTestId("share-copy-now")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "Make another link" }));
    expect(screen.queryByTestId("share-copy-now")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create link" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Create link" }));
    await waitFor(() => expect(screen.getByTestId("share-copy-now")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("Link ready says only the kind until the list has the new link", async () => {
    setup();
    createMutate.mockImplementation((_a, opts) => opts.onSuccess(created("tok", { kind: "timer" })));
    fireEvent.click(screen.getByRole("radio", { name: /Timer/ }));
    fireEvent.click(screen.getByRole("button", { name: "Create timer link" }));
    await waitFor(() => expect(screen.getByTestId("share-ready-summary")).toHaveTextContent(/^Timer$/));
  });

  it("Link ready names the link, its kind and last day, and sets it in bold in the list", async () => {
    // The list query already returns the new link (realtime beat the create answer).
    setup([link({ id: "new", name: "Stage manager", kind: "timer" })]);
    createMutate.mockImplementation((_a, opts) => opts.onSuccess(created("tok", { name: "Stage manager", kind: "timer" })));
    fireEvent.click(screen.getByRole("radio", { name: /Timer/ }));
    fireEvent.click(screen.getByRole("button", { name: "Create timer link" }));
    await waitFor(() =>
      expect(screen.getByTestId("share-ready-summary")).toHaveTextContent("Stage manager · Timer · until Mon, 21/12/2026"),
    );
    const row = within(screen.getByTestId("share-copy-now")).getByTestId("share-link");
    expect(within(row).getByTestId("share-link-title")).toHaveClass("font-semibold");
  });

  it("keeps going and tells the user when the clipboard fails", async () => {
    writeText.mockRejectedValue(new Error("denied"));
    setup();
    createMutate.mockImplementation((_a, opts) => opts.onSuccess(created("t")));
    fireEvent.click(screen.getByRole("button", { name: "Create link" }));
    await waitFor(() => expect(toast.warning).toHaveBeenCalledWith(expect.stringMatching(/could not be copied/)));
    expect(toast.success).not.toHaveBeenCalled();
    expect(screen.getByTestId("share-copy-now")).toHaveTextContent(url("t"));
    expect(screen.getByRole("button", { name: "Copy" })).toBeInTheDocument();
  });

  it("a link created in this dialog keeps Copy in its menu", async () => {
    mockHooks([link()]);
    createMutate.mockImplementation((_a, opts) => opts.onSuccess(created("tok-l1", { id: "l1" })));
    renderWithProviders(<ShareRunOfShowButton venueZone="Europe/Berlin" sheet={SHEET} dateIso="2026-12-20" />);
    fireEvent.click(screen.getByRole("button", { name: "Share" }));
    fireEvent.click(screen.getByRole("button", { name: "Create link" }));
    await waitFor(() => expect(screen.getByTestId("share-copy-now")).toBeInTheDocument());
    const row = within(screen.getByTestId("share-copy-now")).getByTestId("share-link");
    writeText.mockClear();
    fireEvent.keyDown(within(row).getByRole("button", { name: "Actions for the link that expires Mon, 21/12/2026" }), { key: "Enter" });
    expect(screen.queryByRole("menuitem", { name: "Make a new link" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("menuitem", { name: "Copy" }));
    await waitFor(() => expect(writeText).toHaveBeenLastCalledWith(url("tok-l1")));
  });

  it("Active links fold away with their count, and open to one line per link", () => {
    setup([link(), link({ id: "l2", name: "Lighting desk" })]);
    expect(screen.getByRole("button", { name: /^Active links/ })).toHaveTextContent("Active links · 2");
    expect(screen.queryByTestId("share-link")).not.toBeInTheDocument();
    openLinks();
    expect(screen.getAllByTestId("share-link")).toHaveLength(2);
  });

  it("unnamed row titled by expiry, with no second date", () => {
    setup([link()]);
    openLinks();
    const row = screen.getByTestId("share-link");
    expect(within(row).getByTestId("share-link-title")).toHaveTextContent("Expires Mon, 21/12/2026");
    expect(within(row).getByTestId("share-link-kind")).toHaveTextContent("Sheet");
    expect(within(row).getByTestId("share-link-summary")).toBeEmptyDOMElement();
  });

  it("named row titled by its name, with until and its last day", () => {
    setup([link({ name: "Lighting desk" })]);
    openLinks();
    const row = screen.getByTestId("share-link");
    expect(within(row).getByTestId("share-link-title")).toHaveTextContent("Lighting desk");
    expect(within(row).getByTestId("share-link-summary")).toHaveTextContent("until Mon, 21/12/2026");
  });

  it("an older link's menu offers Columns, Make a new link and Revoke, and no Copy", () => {
    setup([link()]);
    openLinks();
    fireEvent.keyDown(screen.getByRole("button", { name: "Actions for the link that expires Mon, 21/12/2026" }), { key: "Enter" });
    expect(screen.getAllByRole("menuitem").map((i) => i.textContent)).toEqual(["Columns", "Make a new link", "Revoke"]);
  });

  it("Make a new link sends the same name and columns and shows Link ready", async () => {
    setup([link({ name: "Lighting desk" })]);
    createMutate.mockImplementation((_a, opts) => opts.onSuccess(created("tok-again", { name: "Lighting desk" })));
    openLinks();
    pick("Actions for Lighting desk", "Make a new link");
    expect(createMutate).toHaveBeenCalledWith(
      { sheetId: "sh-1", expiresOn: "2026-12-21", name: "Lighting desk", kind: "sheet", columns: ["title", "audio"] },
      expect.anything(),
    );
    await waitFor(() => expect(screen.getByTestId("share-copy-now")).toHaveTextContent(url("tok-again")));
    expect(revokeMutate).not.toHaveBeenCalled();
  });

  it("Make a new link falls back to the default day when the last day is out of range", () => {
    // Already past: the 14th ended before today (the 15th).
    setup([link({ expiresAt: "2026-12-14T23:00:00Z" })]);
    openLinks();
    pick(/^Actions for/, "Make a new link");
    expect(createMutate).toHaveBeenCalledWith(expect.objectContaining({ expiresOn: "2026-12-21" }), expect.anything());
  });

  it("Columns dialog titled with the name, lag text, Save sends only columns, Cancel sends nothing", () => {
    setup([link({ name: "Lighting desk" })]);
    openLinks();
    pick("Actions for Lighting desk", "Columns");
    let dialog = screen.getByRole("dialog", { name: "Lighting desk" });
    expect(within(dialog).getByText("Changes reach open pages within 45 seconds.")).toBeInTheDocument();
    expect(within(dialog).getByTestId("share-column-count")).toHaveTextContent("2 of 4 columns");
    fireEvent.click(within(dialog).getByRole("switch", { name: "Length" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(updateMutate).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog", { name: "Lighting desk" })).not.toBeInTheDocument();

    pick("Actions for Lighting desk", "Columns");
    dialog = screen.getByRole("dialog", { name: "Lighting desk" });
    const save = within(dialog).getByRole("button", { name: "Save" });
    expect(save).toBeDisabled();
    fireEvent.click(within(dialog).getByRole("switch", { name: "Length" }));
    expect(save).toBeEnabled();
    fireEvent.click(save);
    expect(updateMutate).toHaveBeenCalledWith({ linkId: "l1", columns: ["title", "audio", "duration"] }, expect.anything());
  });

  it("Columns dialog of an unnamed link is titled by its expiry", () => {
    setup([link()]);
    openLinks();
    pick("Actions for the link that expires Mon, 21/12/2026", "Columns");
    expect(screen.getByRole("dialog", { name: "Link that expires Mon, 21/12/2026" })).toBeInTheDocument();
  });

  it("revoking the new link on Link ready goes back to the form", async () => {
    setup([link({ id: "new", name: "Stage manager" })]);
    revokeMutate.mockImplementation((_a, opts) => opts.onSuccess());
    createMutate.mockImplementation((_a, opts) => opts.onSuccess(created("tok", { name: "Stage manager" })));
    fireEvent.click(screen.getByRole("button", { name: "Create link" }));
    await waitFor(() => expect(screen.getByTestId("share-copy-now")).toBeInTheDocument());
    pick("Actions for Stage manager", "Revoke");
    expect(revokeMutate).toHaveBeenCalledWith({ linkId: "new" }, expect.anything());
    expect(screen.queryByTestId("share-copy-now")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create link" })).toBeInTheDocument();
  });

  it("revokes by link id", () => {
    setup([link()]);
    openLinks();
    pick("Actions for the link that expires Mon, 21/12/2026", "Revoke");
    expect(revokeMutate).toHaveBeenCalledWith({ linkId: "l1" }, expect.anything());
  });

  it("disables create while a link is being created", () => {
    mockHooks([], true);
    open();
    expect(screen.getByRole("button", { name: "Create link" })).toBeDisabled();
  });

  it("invalid_columns error toasts its message", async () => {
    mockHooks();
    // The real mutation wrapper: the dialog adds no error handling of its own.
    vi.mocked(useCreateRunOfShowShareLink).mockImplementation(() =>
      useRunOfShowMutation(async () => {
        throw new Error("invalid_columns");
      }) as never,
    );
    open();
    fireEvent.click(screen.getByRole("button", { name: "Create link" }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Those columns cannot be shared. Pick up to 16 columns, without artist names.",
      ),
    );
    expect(screen.queryByTestId("share-copy-now")).not.toBeInTheDocument();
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

  describe("link type", () => {
    it("offers Sheet (checked) and Timer, and Timer swaps the columns for its button", () => {
      setup();
      const group = screen.getByRole("radiogroup", { name: "What the link shows" });
      const sheet = within(group).getByRole("radio", { name: /Sheet/ });
      expect(sheet).toBeChecked();
      expect(within(group).getByText("Rows and the columns you pick")).toBeInTheDocument();
      expect(within(group).getByText("Countdown, titles and pace")).toBeInTheDocument();
      expect(screen.getAllByRole("switch").length).toBeGreaterThan(0);
      fireEvent.click(within(group).getByRole("radio", { name: /Timer/ }));
      expect(screen.queryAllByRole("switch")).toHaveLength(0);
      expect(screen.getByRole("button", { name: "Create timer link" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Create link" })).not.toBeInTheDocument();
    });

    it("creating a timer link sends kind timer and no columns", () => {
      setup();
      fireEvent.click(screen.getByRole("radio", { name: /Timer/ }));
      fireEvent.click(screen.getByRole("button", { name: "Create timer link" }));
      expect(createMutate).toHaveBeenCalledTimes(1);
      const args = createMutate.mock.calls[0][0];
      expect(args).toMatchObject({ sheetId: "sh-1", kind: "timer", name: null });
      expect(args).not.toHaveProperty("columns");
    });

    it("lists the titles and countdown, or only the countdown when the sheet hides Title", () => {
      setup();
      fireEvent.click(screen.getByRole("radio", { name: /Timer/ }));
      expect(screen.getByTestId("share-who-sees")).toHaveTextContent(/Who sees what\. Anyone with the link can see the .* name, the date, the titles of the timed rows and the countdown/);
      expect(screen.queryByText(/phone numbers/)).not.toBeInTheDocument();
    });

    it("says countdown only when Title is hidden", () => {
      mockHooks();
      renderWithProviders(
        <ShareRunOfShowButton
          venueZone="Europe/Berlin"
          sheet={{ ...SHEET, builtin_columns: { title: { visible: false } } } as never}
          dateIso="2026-12-20"
        />,
      );
      fireEvent.click(screen.getByRole("button", { name: "Share" }));
      fireEvent.click(screen.getByRole("radio", { name: /Timer/ }));
      expect(screen.getByText(/shows the countdown only/)).toBeInTheDocument();
    });

    it("a timer link in Active links has a Timer badge, no Columns action, and Make a new link keeps the kind", () => {
      setup([link({ id: "t1", name: "Stage monitor", kind: "timer", columns: ["title"] })]);
      openLinks();
      const row = screen.getByTestId("share-link");
      expect(within(row).getByTestId("share-link-timer-badge")).toHaveTextContent("Timer");
      fireEvent.keyDown(within(row).getByRole("button", { name: "Actions for Stage monitor" }), { key: "Enter" });
      expect(screen.queryByRole("menuitem", { name: "Columns" })).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole("menuitem", { name: "Make a new link" }));
      const args = createMutate.mock.calls[0][0];
      expect(args).toMatchObject({ sheetId: "sh-1", kind: "timer", name: "Stage monitor" });
      expect(args).not.toHaveProperty("columns");
    });

    it("a sheet link has no Timer badge and keeps its Columns action", () => {
      setup([link()]);
      openLinks();
      const row = screen.getByTestId("share-link");
      expect(within(row).queryByTestId("share-link-timer-badge")).not.toBeInTheDocument();
      fireEvent.keyDown(within(row).getByRole("button", { name: /^Actions for/ }), { key: "Enter" });
      expect(screen.getByRole("menuitem", { name: "Columns" })).toBeInTheDocument();
    });
  });
});
