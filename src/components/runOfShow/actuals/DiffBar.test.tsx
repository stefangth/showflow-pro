import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";

import { TONES } from "@/components/ui/tones";
import { DiffBar } from "./DiffBar";

describe("DiffBar", () => {
  it("draws a late bar right of the centre line in the tone colour", () => {
    const { container } = render(<DiffBar earlyShare={0} lateShare={0.27} tone="waiting" />);
    expect(container.firstElementChild).toHaveAttribute("aria-hidden", "true");
    const late = container.querySelector('[data-bar="late"]') as HTMLElement;
    expect(late.style.width).toBe("27%");
    expect(late.className).toContain(TONES.waiting.dot);
    expect((container.querySelector('[data-bar="early"]') as HTMLElement).style.width).toBe("0%");
  });

  it("draws an early bar left of the centre line in grey", () => {
    const { container } = render(<DiffBar earlyShare={0.1} lateShare={0} tone="neutral" />);
    const early = container.querySelector('[data-bar="early"]') as HTMLElement;
    expect(early.style.width).toBe("10%");
    expect(early.className).toContain(TONES.neutral.dot);
    expect(container.querySelector('[data-bar="centre"]')).not.toBeNull();
  });
});
