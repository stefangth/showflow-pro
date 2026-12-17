import { describe, expect, it } from "vitest";
import { renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { AuthContext, type AuthContextType } from "@/features/auth/AuthContext";
import { useWorkspaceZone } from "./useWorkspaceZone";

const withOrg = (time_zone: string | null) =>
  function Wrapper({ children }: { children: ReactNode }) {
    const value = { currentOrg: { id: "o1", name: "Org", time_zone } } as unknown as AuthContextType;
    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
  };

describe("useWorkspaceZone", () => {
  it("is the workspace zone when there is an org", () => {
    const { result } = renderHook(() => useWorkspaceZone(), { wrapper: withOrg("Europe/London") });
    expect(result.current).toBe("Europe/London");
  });

  it("falls back to Berlin for an org with no zone", () => {
    const { result } = renderHook(() => useWorkspaceZone(), { wrapper: withOrg(null) });
    expect(result.current).toBe("Europe/Berlin");
  });

  it("falls back to Berlin, rather than throwing, without an AuthProvider", () => {
    const { result } = renderHook(() => useWorkspaceZone());
    expect(result.current).toBe("Europe/Berlin");
  });
});
