import { describe, expect, it, vi } from "vitest";
import { act, render, renderHook, waitFor } from "@testing-library/react";
import { toast as sonner } from "sonner";
import { toast as shadcnToast, useToast } from "@/hooks/use-toast";
import { Toaster } from "@/components/ui/sonner";
import { SampleRefusalGuard } from "@/features/sample/SampleRefusalGuard";
import { isSampleRefusalText } from "@/features/sample/sampleToastGuard";

describe("isSampleRefusalText", () => {
  it("spots a refusal in any text part", () => {
    expect(isSampleRefusalText("Could not save", "sample_read_only")).toBe(true);
    expect(isSampleRefusalText("sample_read_only: write refused")).toBe(true);
  });
  it("ignores other and non-string text", () => {
    expect(isSampleRefusalText("Could not save", undefined, 3)).toBe(false);
  });
});

describe("shadcn toast guard", () => {
  it("never shows a toast that carries a raw refusal", () => {
    const { result } = renderHook(() => useToast());
    act(() => { shadcnToast({ title: "Error", description: "sample_read_only", variant: "destructive" }); });
    expect(result.current.toasts).toHaveLength(0);
    act(() => { shadcnToast({ title: "Saved" }); });
    expect(result.current.toasts).toHaveLength(1);
  });
});

describe("sonner guard", () => {
  it("dismisses a raw refusal toast the moment it appears, and leaves others", async () => {
    const dismiss = vi.spyOn(sonner, "dismiss");
    render(<><Toaster /><SampleRefusalGuard /></>);
    await act(async () => { sonner.error("Could not save: sample_read_only"); });
    await waitFor(() => expect(dismiss).toHaveBeenCalled());
    dismiss.mockClear();
    await act(async () => { sonner.error("Plain failure"); });
    await new Promise((r) => setTimeout(r, 50));
    expect(dismiss).not.toHaveBeenCalled();
  });
});
