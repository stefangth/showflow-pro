import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { OrgSwitcher } from "./OrgSwitcher";

vi.mock("@/features/auth/AuthContext", () => ({ useAuth: vi.fn() }));
import { useAuth } from "@/features/auth/AuthContext";
import { partialMock } from "@/test/castHelpers";

describe("OrgSwitcher", () => {
  it("renders nothing when there is no current org", () => {
    vi.mocked(useAuth).mockReturnValue(partialMock<ReturnType<typeof useAuth>>({ orgs: [], currentOrg: null, switchOrg: vi.fn() }));
    const { container } = render(<OrgSwitcher />);
    expect(container.firstChild).toBeNull();
  });

  it("shows the org name as a static label for a single-org user", () => {
    const org = { id: "o1", name: "Acme", slug: "acme", status: "active", is_demo: false, org_kind: "production" as const, org_kind_set_at: null };
    vi.mocked(useAuth).mockReturnValue(partialMock<ReturnType<typeof useAuth>>({ orgs: [org], currentOrg: org, switchOrg: vi.fn() }));
    render(<OrgSwitcher />);
    expect(screen.getByText("Acme")).toBeTruthy();
    // No interactive switcher trigger for a single org.
    expect(screen.queryByLabelText("Switch organization")).toBeNull();
  });

  it("ignores a sample workspace when deciding whether to show the switcher", () => {
    const a = { id: "o1", name: "Acme", slug: "acme", status: "active", is_demo: false, org_kind: "production" as const, org_kind_set_at: null };
    const s = { id: "s1", name: "Sample", slug: "sample", status: "active", is_demo: false, org_kind: "staffing" as const, org_kind_set_at: null, sample_kind: "staffing" };
    vi.mocked(useAuth).mockReturnValue(partialMock<ReturnType<typeof useAuth>>({ orgs: [a, s], currentOrg: a, switchOrg: vi.fn() }));
    render(<OrgSwitcher />);
    expect(screen.getByText("Acme")).toBeTruthy();
    expect(screen.queryByLabelText("Switch organization")).toBeNull();
  });

  it("renders a switcher trigger for a multi-org user", () => {
    const a = { id: "o1", name: "Acme", slug: "acme", status: "active", is_demo: false, org_kind: "production" as const, org_kind_set_at: null };
    const b = { id: "o2", name: "Globex", slug: "globex", status: "active", is_demo: false, org_kind: "production" as const, org_kind_set_at: null };
    vi.mocked(useAuth).mockReturnValue(partialMock<ReturnType<typeof useAuth>>({ orgs: [a, b], currentOrg: a, switchOrg: vi.fn() }));
    render(<OrgSwitcher />);
    expect(screen.getByLabelText("Switch organization")).toBeTruthy();
  });
});
