import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { renderWithProviders } from "@/test/renderWithProviders";
import i18n from "@/i18n";
import { HistoryPreviewBanner } from "./HistoryPreviewBanner";

const local = (h: number, m: number) => new Date(2026, 11, 16, h, m).toISOString();

function setup(over: { kind?: "session" | "checkpoint" | "named"; hasAfter?: boolean } = {}) {
  const onBack = vi.fn();
  const onRestore = vi.fn();
  renderWithProviders(
    <HistoryPreviewBanner
      version={{ kind: over.kind ?? "session", createdAt: local(18, 30), lastEditAt: local(18, 42), hasAfter: over.hasAfter ?? true }}
      onBack={onBack}
      onRestore={onRestore}
    />,
  );
  return { onBack, onRestore };
}

describe("HistoryPreviewBanner", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("en");
  });

  it("names the version's time, says it is read only and offers both actions", () => {
    const { onBack, onRestore } = setup();
    expect(screen.getByTestId("history-preview-banner")).toHaveTextContent("Viewing the 18:42 version. Read only.");
    fireEvent.click(screen.getByRole("button", { name: "Back to now" }));
    fireEvent.click(screen.getByRole("button", { name: "Restore this version" }));
    expect(onBack).toHaveBeenCalled();
    expect(onRestore).toHaveBeenCalled();
  });

  it("a checkpoint is named by the moment it was taken", () => {
    setup({ kind: "checkpoint" });
    expect(screen.getByTestId("history-preview-banner")).toHaveTextContent("Viewing the 18:30 version. Read only.");
  });

  it("an entry with nothing after it is the sheet as it is now, with no restore", () => {
    setup({ hasAfter: false });
    expect(screen.getByTestId("history-preview-banner")).toHaveTextContent("This is the sheet as it is now.");
    expect(screen.queryByRole("button", { name: "Restore this version" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Back to now" })).toBeInTheDocument();
  });
});
