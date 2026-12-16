import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { renderWithProviders } from "@/test/renderWithProviders";
import i18n from "@/i18n";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
import { toast } from "sonner";
vi.mock("@/hooks/useRunOfShow", () => ({ useRestoreRunOfShowVersion: vi.fn() }));
import { useRestoreRunOfShowVersion } from "@/hooks/useRunOfShow";
import { RestoreVersionDialog } from "./RestoreVersionDialog";

const mutate = vi.fn();
const local = (h: number, m: number) => new Date(2026, 11, 16, h, m).toISOString();
const VERSION = { id: "v-1", kind: "session" as const, createdAt: local(18, 30), lastEditAt: local(18, 42) };

function setup(pending = false) {
  vi.mocked(useRestoreRunOfShowVersion).mockReturnValue({ mutate, isPending: pending } as never);
  const onClose = vi.fn();
  const onDone = vi.fn();
  renderWithProviders(<RestoreVersionDialog version={VERSION} onClose={onClose} onDone={onDone} />);
  return { onClose, onDone };
}

describe("RestoreVersionDialog", () => {
  beforeEach(async () => {
    vi.resetAllMocks();
    await i18n.changeLanguage("en");
  });

  it("asks with the version's time and says the current state is kept as a checkpoint", () => {
    setup();
    expect(screen.getByRole("alertdialog")).toHaveTextContent("Restore the 18:42 version?");
    expect(screen.getByText(/What it looks like now is saved as a checkpoint first/)).toBeInTheDocument();
    expect(mutate).not.toHaveBeenCalled();
  });

  it("Restore restores this version, toasts and ends the preview", () => {
    mutate.mockImplementation((_args, opts) => opts.onSuccess());
    const { onDone } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Restore" }));
    expect(mutate).toHaveBeenCalledWith({ versionId: "v-1" }, expect.anything());
    expect(toast.success).toHaveBeenCalledWith("Version restored");
    expect(onDone).toHaveBeenCalled();
  });

  it("a version that is already current ends the preview (the hook toasts the reason)", () => {
    mutate.mockImplementation((_args, opts) => opts.onError({ message: "run_of_show_version_is_current" }));
    const { onDone, onClose } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Restore" }));
    expect(onDone).toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("any other failure only closes the dialog", () => {
    mutate.mockImplementation((_args, opts) => opts.onError({ message: "boom" }));
    const { onDone, onClose } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Restore" }));
    expect(onClose).toHaveBeenCalled();
    expect(onDone).not.toHaveBeenCalled();
  });

  it("Cancel closes without restoring", () => {
    const { onClose } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalled();
    expect(mutate).not.toHaveBeenCalled();
  });

  it("waits while a restore runs", () => {
    setup(true);
    expect(screen.getByRole("button", { name: "Restore" })).toBeDisabled();
  });
});
