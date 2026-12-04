import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { render, screen } from "@/test/renderWithProviders";
import { SampleBanner } from "@/components/sample/SampleBanner";

const info = vi.hoisted(() => ({ value: { data: null as unknown, isError: false, isLoading: false } }));
vi.mock("@/hooks/useSample", () => ({
  useSampleInfo: () => info.value,
  useLeaveSample: () => ({ mutate: vi.fn(), isPending: false }),
  useOpenSample: () => ({ mutate: vi.fn(), isPending: false }),
}));

const sampleOrg = { id: "s", name: "Sample", slug: "s", status: "active", is_demo: false, sample_kind: "production", org_kind: "production", org_kind_set_at: null };
const realOrg = { ...sampleOrg, sample_kind: null };
const good = { kind: "production", lang: "en", artistUserId: "u-art", artistName: "Lena" };

describe("SampleBanner", () => {
  beforeEach(() => { info.value = { data: good, isError: false, isLoading: false }; });

  it("renders nothing outside a sample org", () => {
    const { container } = render(<MemoryRouter><SampleBanner /></MemoryRouter>, { authOverrides: { currentOrg: realOrg as never } });
    expect(container).toBeEmptyDOMElement();
  });

  it("shows copy, switch and button in a sample org", () => {
    render(<MemoryRouter><SampleBanner /></MemoryRouter>, { authOverrides: { currentOrg: sampleOrg as never } });
    expect(screen.getByText("Sample workspace. Look around, nothing here can be changed.")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Admin view" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Artist view" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Back to my workspace" })).toBeInTheDocument();
  });

  it("switches into the artist view and back", () => {
    const setViewAsUser = vi.fn();
    render(<MemoryRouter><SampleBanner /></MemoryRouter>, { authOverrides: { currentOrg: sampleOrg as never, setViewAsUser } });
    fireEvent.click(screen.getByRole("radio", { name: "Artist view" }));
    expect(setViewAsUser).toHaveBeenCalledWith({ id: "u-art", email: "", roles: ["artist"] });
  });

  it("clears the artist view when the admin view is chosen", () => {
    const setViewAsUser = vi.fn();
    render(<MemoryRouter><SampleBanner /></MemoryRouter>, {
      authOverrides: { currentOrg: sampleOrg as never, setViewAsUser, viewAsUser: { id: "u-art", email: "", roles: ["artist"] } },
    });
    fireEvent.click(screen.getByRole("radio", { name: "Admin view" }));
    expect(setViewAsUser).toHaveBeenCalledWith(null);
  });

  it("disables the artist option without an artist user", () => {
    info.value = { data: { ...good, artistUserId: null }, isError: false, isLoading: false };
    render(<MemoryRouter><SampleBanner /></MemoryRouter>, { authOverrides: { currentOrg: sampleOrg as never } });
    expect(screen.getByRole("radio", { name: "Artist view" })).toBeDisabled();
  });

  it("shows the left state when the seat is gone", () => {
    info.value = { data: null, isError: false, isLoading: false };
    render(<MemoryRouter><SampleBanner /></MemoryRouter>, { authOverrides: { currentOrg: sampleOrg as never } });
    expect(screen.getByText("You left the sample.")).toBeInTheDocument();
    expect(screen.queryByText(/Look around/)).not.toBeInTheDocument();
  });

  it("shows the left state when the info query errors", () => {
    info.value = { data: undefined, isError: true, isLoading: false };
    render(<MemoryRouter><SampleBanner /></MemoryRouter>, { authOverrides: { currentOrg: sampleOrg as never } });
    expect(screen.getByText("You left the sample.")).toBeInTheDocument();
  });
});
