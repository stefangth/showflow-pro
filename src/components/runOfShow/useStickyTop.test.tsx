import { describe, expect, it } from "vitest";
import { useRef, useState } from "react";
import { render, screen } from "@testing-library/react";
import { useStickyTop } from "./useStickyTop";

function Page({ withBand }: { withBand: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  const [band, setBand] = useState<HTMLDivElement | null>(null);
  useStickyTop(root, withBand ? band : null);
  return (
    <div ref={root} data-testid="page">
      <div
        ref={(el) => {
          if (el) Object.defineProperty(el, "offsetHeight", { value: 52, configurable: true });
          if (el !== band) setBand(el);
        }}
      />
    </div>
  );
}

describe("useStickyTop", () => {
  it("sets the band's height on the page, and clears it without a band", () => {
    const { rerender } = render(<Page withBand />);
    expect(screen.getByTestId("page").style.getPropertyValue("--ros-sticky-top")).toBe("52px");
    rerender(<Page withBand={false} />);
    expect(screen.getByTestId("page").style.getPropertyValue("--ros-sticky-top")).toBe("");
  });
});
